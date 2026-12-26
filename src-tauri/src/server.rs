use crate::db::{
    create_default_tft_state, create_default_valorant_veto, create_sqlite_backup,
    get_turso_status, is_turso_configured, record_checkin_sqlite, save_state, turso_save_state,
};
use crate::importer::{
    build_playoff_matches, fetch_google_sheet_csv, generate_next_swiss_round,
    parse_registration_csv, rebuild_matches_for_format, run_smart_random_draw,
};
use crate::models::*;
use crate::network::{
    classify_client_ip, detect_lan_ip, fetch_public_wan_ip, hash_password, sign_qr_token,
    verify_password, verify_qr_signature,
};
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        ConnectInfo, Extension, Path, Query, Request, State,
    },
    http::{HeaderMap, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post, put},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use rand::Rng;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use tokio::sync::broadcast;
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};

#[derive(Debug, Clone)]
pub struct AuthContext {
    pub account_id: String,
    pub username: String,
    pub name: String,
    pub tier: RoleTier,
    pub assigned_groups: Vec<String>,
}

pub struct SharedServerState {
    pub app: RwLock<AppState>,
    pub db_path: PathBuf,
    pub tx: broadcast::Sender<String>,
    pub tunnel_child: RwLock<Option<std::process::Child>>,
    pub sessions: RwLock<HashMap<String, String>>, // session_token -> account_id
    pub failed_logins: RwLock<HashMap<String, (u32, i64)>>, // key -> (count, unlock_epoch)
    pub rate_limits: RwLock<HashMap<String, Vec<i64>>>, // key -> recent request epoch seconds
}

impl SharedServerState {
    /// Sliding-window 60-second rate limiter (returns true if allowed, false if exceeded)
    pub fn check_rate_limit(&self, key: &str, default_max_per_min: usize) -> bool {
        let max_req = std::env::var("PEC_RATE_LIMIT_MAX")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .filter(|&v| v > 0)
            .unwrap_or(default_max_per_min);
        let now = chrono::Utc::now().timestamp();
        let cutoff = now - 60;
        if let Ok(mut map) = self.rate_limits.write() {
            let entry = map.entry(key.to_string()).or_default();
            entry.retain(|&ts| ts > cutoff);
            if entry.len() >= max_req {
                return false;
            }
            entry.push(now);
            // Opportunistic cleanup so map cannot grow unboundedly
            if map.len() > 2048 {
                map.retain(|_, v| v.iter().any(|&ts| ts > cutoff));
            }
        }
        true
    }
    pub fn persist_and_broadcast(&self) {
        if let Ok(guard) = self.app.read() {
            let public_state = PublicAppState::from(&*guard);
            if let Ok(payload) = serde_json::to_string(&public_state) {
                let _ = self.tx.send(payload);
            }
            let snapshot = guard.clone();
            let db_path = self.db_path.clone();
            let turso_json = if is_turso_configured() {
                serde_json::to_string(&snapshot).ok()
            } else {
                None
            };
            drop(guard);

            // Non-blocking SQLite disk write so API latency stays ~1-3ms
            tokio::task::spawn_blocking(move || {
                save_state(&db_path, &snapshot);
            });
            if let Some(full_json) = turso_json {
                tokio::spawn(async move {
                    turso_save_state(full_json).await;
                });
            }
        }
    }

    /// Persist to SQLite AND await Turso Cloud write before replying (used for accounts & manual backups)
    pub async fn persist_and_broadcast_await(&self) -> (String, usize) {
        let (full_json_opt, accounts_count) = {
            if let Ok(guard) = self.app.read() {
                save_state(&self.db_path, &guard);
                let public_state = PublicAppState::from(&*guard);
                if let Ok(payload) = serde_json::to_string(&public_state) {
                    let _ = self.tx.send(payload);
                }
                let fj = if is_turso_configured() {
                    serde_json::to_string(&*guard).ok()
                } else {
                    None
                };
                (fj, guard.accounts.len())
            } else {
                (None, 0)
            }
        };
        if let Some(full_json) = full_json_opt {
            turso_save_state(full_json).await;
        }
        (get_turso_status(), accounts_count)
    }
}

fn extract_real_ip(headers: &HeaderMap, addr: SocketAddr) -> String {
    if let Some(cf) = headers.get("cf-connecting-ip").and_then(|v| v.to_str().ok()) {
        return cf.trim().to_string();
    }
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next() {
            return first.trim().to_string();
        }
    }
    addr.ip().to_string()
}

fn push_audit(
    state: &mut AppState,
    actor: &str,
    tier: RoleTier,
    action: &str,
    target: &str,
    detail: &str,
    ip: Option<String>,
) {
    state.audit_logs.insert(
        0,
        AuditLog {
            id: format!("aud-{}", chrono::Utc::now().timestamp_millis()),
            timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
            actor_name: actor.to_string(),
            actor_tier: tier,
            action: action.to_string(),
            target: target.to_string(),
            detail: detail.to_string(),
            ip,
        },
    );
    state.audit_logs.truncate(120);
}

/* ==================== HANDLERS ==================== */

async fn get_state(State(shared): State<Arc<SharedServerState>>) -> Json<PublicAppState> {
    let guard = shared.app.read().unwrap();
    Json(PublicAppState::from(&*guard))
}

#[derive(Deserialize)]
struct LoginReq {
    username: String,
    password: String,
}

async fn login_handler(
    State(shared): State<Arc<SharedServerState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<LoginReq>,
) -> impl IntoResponse {
    let client_ip = extract_real_ip(&headers, addr);
    let lock_key = format!("{}:{}", client_ip, req.username.trim().to_lowercase());
    let now_epoch = chrono::Utc::now().timestamp();

    // Check 60s brute-force lockout
    if let Ok(fl) = shared.failed_logins.read() {
        if let Some((count, unlock_at)) = fl.get(&lock_key) {
            if *count >= 5 && now_epoch < *unlock_at {
                let remain = *unlock_at - now_epoch;
                return (
                    StatusCode::TOO_MANY_REQUESTS,
                    Json(json!({
                        "ok": false,
                        "message": format!("Nhập sai quá 5 lần. Vui lòng thử lại sau {} giây hoặc bấm 'Quên mật khẩu' để báo Admin.", remain)
                    })),
                );
            }
        }
    }

    let matched_account: Option<SafeAccount> = {
        let guard = shared.app.read().unwrap();
        guard
            .accounts
            .iter()
            .find(|a| {
                a.active
                    && a.username.eq_ignore_ascii_case(req.username.trim())
                    && verify_password(&a.username, &req.password, &a.password_hash)
            })
            .map(SafeAccount::from)
    };

    match matched_account {
        Some(acc) => {
            if let Ok(mut fl) = shared.failed_logins.write() {
                fl.remove(&lock_key);
            }
            let rand_num: u64 = rand::thread_rng().gen();
            let token = format!(
                "veo_{}_{:016x}",
                chrono::Utc::now().timestamp_millis(),
                rand_num
            );
            if let Ok(mut sess) = shared.sessions.write() {
                sess.insert(token.clone(), acc.id.clone());
            }
            {
                let mut guard = shared.app.write().unwrap();
                if guard.active_sessions.len() >= 60 {
                    if let Some(oldest_key) = guard.active_sessions.keys().next().cloned() {
                        guard.active_sessions.remove(&oldest_key);
                    }
                }
                guard.active_sessions.insert(token.clone(), acc.id.clone());
                push_audit(
                    &mut guard,
                    &acc.name,
                    acc.tier.clone(),
                    "ĐĂNG NHẬP HỆ THỐNG",
                    &acc.username,
                    &format!("Đăng nhập thành công từ IP {}", client_ip),
                    Some(client_ip),
                );
            }
            shared.persist_and_broadcast();
            (
                StatusCode::OK,
                Json(json!({ "ok": true, "token": token, "account": acc })),
            )
        }
        None => {
            if let Ok(mut fl) = shared.failed_logins.write() {
                let entry = fl.entry(lock_key).or_insert((0, 0));
                entry.0 += 1;
                if entry.0 >= 5 {
                    entry.1 = now_epoch + 60;
                }
            }
            (
                StatusCode::UNAUTHORIZED,
                Json(json!({
                    "ok": false,
                    "message": "Sai tên đăng nhập hoặc mật khẩu (hoặc tài khoản đã bị khóa)."
                })),
            )
        }
    }
}

#[derive(Deserialize)]
struct SessionQuery {
    token: Option<String>,
}

async fn session_me(
    State(shared): State<Arc<SharedServerState>>,
    headers: HeaderMap,
    Query(q): Query<SessionQuery>,
) -> impl IntoResponse {
    let token = headers
        .get("x-veloce-token")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string())
        .or(q.token);

    if let Some(tok) = token {
        let mut acc_id = shared.sessions.read().ok().and_then(|s| s.get(&tok).cloned());
        if acc_id.is_none() {
            if let Ok(guard) = shared.app.read() {
                acc_id = guard.active_sessions.get(&tok).cloned();
            }
            if let Some(ref id) = acc_id {
                if let Ok(mut sess) = shared.sessions.write() {
                    sess.insert(tok.clone(), id.clone());
                }
            }
        }
        if let Some(id) = acc_id {
            let guard = shared.app.read().unwrap();
            if let Some(acc) = guard.accounts.iter().find(|a| a.id == id && a.active) {
                return (
                    StatusCode::OK,
                    Json(json!({ "ok": true, "account": SafeAccount::from(acc) })),
                );
            }
        }
    }
    (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false })))
}

#[derive(Deserialize)]
struct LogoutReq {
    token: Option<String>,
}

async fn logout_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<LogoutReq>,
) -> Json<Value> {
    if let Some(tok) = req.token {
        if let Ok(mut sess) = shared.sessions.write() {
            sess.remove(&tok);
        }
        if let Ok(mut guard) = shared.app.write() {
            guard.active_sessions.remove(&tok);
        }
        shared.persist_and_broadcast();
    }
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ForgotReq {
    reporter_name: String,
    username_hint: String,
    contact: String,
    department: String,
    note: String,
}

async fn forgot_password_handler(
    State(shared): State<Arc<SharedServerState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<ForgotReq>,
) -> Json<Value> {
    let client_ip = extract_real_ip(&headers, addr);
    let item = RecoveryRequest {
        id: format!("rec-{}", chrono::Utc::now().timestamp_millis()),
        reporter_name: req.reporter_name.clone(),
        username_hint: req.username_hint.clone(),
        contact: req.contact,
        department: req.department,
        note: req.note,
        client_ip: client_ip.clone(),
        timestamp: chrono::Local::now().format("%H:%M:%S %d/%m").to_string(),
        status: "OPEN".to_string(),
        resolved_by: None,
        issued_temp_password: None,
    };
    {
        let mut guard = shared.app.write().unwrap();
        guard.recovery_requests.insert(0, item);
        push_audit(
            &mut guard,
            &req.reporter_name,
            RoleTier::Leader,
            "BÁO QUÊN MẬT KHẨU",
            &req.username_hint,
            &format!("Gửi yêu cầu khôi phục tài khoản tới Admin từ IP {}", client_ip),
            Some(client_ip),
        );
    }
    shared.persist_and_broadcast();
    Json(json!({
        "ok": true,
        "message": "Đã gửi báo cáo trực tiếp tới System Admin (PEC)! Vui lòng chờ Admin cấp lại mật khẩu tạm."
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResetRecoveryReq {
    account_id: Option<String>,
    admin_name: String,
}

async fn resolve_recovery_handler(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<ResetRecoveryReq>,
) -> Json<Value> {
    let temp_pin: u32 = rand::thread_rng().gen_range(100000..999999);
    let temp_pw = format!("VEO{}", temp_pin);
    let mut updated_username = String::new();

    {
        let mut guard = shared.app.write().unwrap();
        let hint = guard
            .recovery_requests
            .iter()
            .find(|r| r.id == id)
            .map(|r| r.username_hint.clone())
            .unwrap_or_default();

        if let Some(acc) = guard.accounts.iter_mut().find(|a| {
            req.account_id
                .as_deref()
                .map(|aid| a.id == aid)
                .unwrap_or_else(|| a.username.eq_ignore_ascii_case(&hint))
        }) {
            acc.password_hash = hash_password(&acc.username, &temp_pw);
            acc.active = true;
            updated_username = acc.username.clone();
        }

        if let Some(rec) = guard.recovery_requests.iter_mut().find(|r| r.id == id) {
            rec.status = "RESOLVED".to_string();
            rec.resolved_by = Some(req.admin_name.clone());
            rec.issued_temp_password = Some(temp_pw.clone());
        }

        push_audit(
            &mut guard,
            &req.admin_name,
            RoleTier::Admin,
            "CẤP LẠI MẬT KHẨU TẠM",
            &updated_username,
            "Admin đã đặt lại mật khẩu tạm thời cho tài khoản bị quên.",
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "tempPassword": temp_pw, "username": updated_username }))
}

/* ==================== NETWORK & VENUE IP ==================== */
async fn refresh_network(State(shared): State<Arc<SharedServerState>>) -> Json<VenueNetworkConfig> {
    let lan = detect_lan_ip();
    let wan = fetch_public_wan_ip().await;
    {
        let mut guard = shared.app.write().unwrap();
        guard.network.lan_ip = lan;
        guard.network.public_wan_ip = wan;
    }
    shared.persist_and_broadcast();
    let guard = shared.app.read().unwrap();
    Json(guard.network.clone())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WhitelistReq {
    ip: Option<String>,
    pin_current_venue: Option<bool>,
    strict_venue_ip_mode: Option<bool>,
    remove_ip: Option<String>,
}

async fn update_whitelist(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<WhitelistReq>,
) -> Json<VenueNetworkConfig> {
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(strict) = req.strict_venue_ip_mode {
            guard.network.strict_venue_ip_mode = strict;
        }
        if req.pin_current_venue.unwrap_or(false) {
            let lan = guard.network.lan_ip.clone();
            let wan = guard.network.public_wan_ip.clone();
            if !guard.network.whitelisted_ips.contains(&lan) {
                guard.network.whitelisted_ips.push(lan);
            }
            if !wan.starts_with("Offline")
                && !wan.starts_with("Đang")
                && !guard.network.whitelisted_ips.contains(&wan)
            {
                guard.network.whitelisted_ips.push(wan);
            }
        }
        if let Some(ip) = req.ip {
            let clean = ip.trim().to_string();
            if !clean.is_empty() && !guard.network.whitelisted_ips.contains(&clean) {
                guard.network.whitelisted_ips.push(clean);
            }
        }
        if let Some(rem) = req.remove_ip {
            guard.network.whitelisted_ips.retain(|x| x != &rem);
        }
        push_audit(
            &mut guard,
            "Admin",
            RoleTier::Admin,
            "CẬP NHẬT IP HỘI TRƯỜNG",
            "Venue IP Whitelist",
            "Cập nhật danh sách IP hợp lệ tại địa điểm thi đấu",
            None,
        );
    }
    shared.persist_and_broadcast();
    let guard = shared.app.read().unwrap();
    Json(guard.network.clone())
}

#[derive(Deserialize)]
struct TunnelReq {
    action: String, // "start" | "stop"
    manual_url: Option<String>,
}

async fn toggle_tunnel(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<TunnelReq>,
) -> Json<Value> {
    if req.action == "stop" {
        if let Ok(mut child_guard) = shared.tunnel_child.write() {
            if let Some(mut c) = child_guard.take() {
                let _ = c.kill();
            }
        }
        {
            let mut guard = shared.app.write().unwrap();
            guard.network.tunnel_running = false;
            guard.network.tunnel_url = None;
        }
        shared.persist_and_broadcast();
        return Json(json!({ "ok": true, "message": "Đã tắt cổng 4G HTTPS Tunnel." }));
    }

    if let Some(url) = req.manual_url.filter(|u| !u.trim().is_empty()) {
        {
            let mut guard = shared.app.write().unwrap();
            guard.network.tunnel_running = true;
            guard.network.tunnel_url = Some(url.trim().trim_end_matches('/').to_string());
        }
        shared.persist_and_broadcast();
        return Json(json!({ "ok": true, "message": "Đã gắn link HTTPS Tunnel thủ công." }));
    }

    // Try spawning `cloudflared tunnel --url http://127.0.0.1:8080`
    let spawn_res = std::process::Command::new("cloudflared")
        .args(["tunnel", "--url", "http://127.0.0.1:8080"])
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn();

    match spawn_res {
        Ok(mut child) => {
            let stderr = child.stderr.take();
            if let Ok(mut cg) = shared.tunnel_child.write() {
                *cg = Some(child);
            }
            let shared_clone = shared.clone();
            std::thread::spawn(move || {
                if let Some(err_stream) = stderr {
                    use std::io::{BufRead, BufReader};
                    let reader = BufReader::new(err_stream);
                    for line in reader.lines().flatten() {
                        if let Some(idx) = line.find("https://") {
                            let part = &line[idx..];
                            let url = part.split_whitespace().next().unwrap_or("").to_string();
                            if url.contains("trycloudflare.com") {
                                {
                                    let mut guard = shared_clone.app.write().unwrap();
                                    guard.network.tunnel_running = true;
                                    guard.network.tunnel_url = Some(url);
                                }
                                shared_clone.persist_and_broadcast();
                                break;
                            }
                        }
                    }
                }
            });
            Json(json!({
                "ok": true,
                "message": "Đang khởi động Cloudflare Quick Tunnel (0đ)... Link HTTPS sẽ hiện sau 3–5 giây."
            }))
        }
        Err(_) => Json(json!({
            "ok": false,
            "message": "Máy chưa cài `cloudflared`. Chạy `winget install Cloudflare.cloudflared` (10 giây) để bật cổng 4G HTTPS miễn phí, hoặc dán link Tunnel thủ công."
        })),
    }
}

/* ==================== 3-TIER ACCOUNTS (ADMIN) ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateAccountReq {
    name: String,
    username: String,
    pin: String,
    title: String,
    tier: RoleTier,
    department: String,
    assigned_groups: Vec<String>,
}

async fn create_account(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<CreateAccountReq>,
) -> Json<Value> {
    let pw_hash = hash_password(&req.username, &req.pin);
    let acc = Account {
        id: format!("acc-{}", chrono::Utc::now().timestamp_millis()),
        name: req.name,
        username: req.username,
        password_hash: pw_hash,
        title: req.title,
        tier: req.tier,
        department: req.department,
        assigned_groups: req.assigned_groups,
        active: true,
    };
    let safe = SafeAccount::from(&acc);
    {
        let mut guard = shared.app.write().unwrap();
        push_audit(
            &mut guard,
            "Admin",
            RoleTier::Admin,
            "TẠO TÀI KHOẢN 3 CẤP",
            &acc.name,
            &format!("Cấp {:?} · Ban {}", acc.tier, acc.department),
            None,
        );
        guard.accounts.push(acc);
    }
    let (turso_status, accounts_count) = shared.persist_and_broadcast_await().await;
    let synced_ok = turso_status.starts_with("SAVED_OK") || turso_status == "LOCAL_SQLITE_ONLY";
    Json(json!({
        "ok": true,
        "account": safe,
        "storage": if is_turso_configured() { "TURSO_CLOUD_AND_SQLITE" } else { "SQLITE_LOCAL" },
        "tursoStatus": turso_status,
        "accountsCount": accounts_count,
        "syncedOk": synced_ok,
        "message": if is_turso_configured() {
            if synced_ok {
                format!("Đã tạo tài khoản @{} và sao lưu vĩnh viễn lên Turso Cloud ({}) — Tổng {} tài khoản.", safe.username, turso_status, accounts_count)
            } else {
                format!("Đã tạo @{} trên RAM/SQLite nhưng đồng bộ Turso Cloud gặp lỗi: {}", safe.username, turso_status)
            }
        } else {
            format!("Đã tạo tài khoản @{} và lưu vào SQLite cục bộ — Tổng {} tài khoản.", safe.username, accounts_count)
        }
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateAccountReq {
    tier: Option<RoleTier>,
    department: Option<String>,
    pin: Option<String>,
    active: Option<bool>,
    title: Option<String>,
}

async fn update_account(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<UpdateAccountReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(a) = guard.accounts.iter_mut().find(|x| x.id == id) {
            if let Some(t) = req.tier { a.tier = t; }
            if let Some(d) = req.department { a.department = d; }
            if let Some(p) = req.pin.filter(|s| !s.trim().is_empty()) {
                a.password_hash = hash_password(&a.username, &p);
            }
            if let Some(act) = req.active { a.active = act; }
            if let Some(title) = req.title { a.title = title; }
        }
    }
    let (turso_status, accounts_count) = shared.persist_and_broadcast_await().await;
    let synced_ok = turso_status.starts_with("SAVED_OK") || turso_status == "LOCAL_SQLITE_ONLY";
    Json(json!({
        "ok": true,
        "storage": if is_turso_configured() { "TURSO_CLOUD_AND_SQLITE" } else { "SQLITE_LOCAL" },
        "tursoStatus": turso_status,
        "accountsCount": accounts_count,
        "syncedOk": synced_ok,
        "message": if is_turso_configured() {
            format!("Đã cập nhật tài khoản và đồng bộ Turso Cloud ({}) — Tổng {} tài khoản.", turso_status, accounts_count)
        } else {
            format!("Đã cập nhật tài khoản và lưu vào SQLite cục bộ — Tổng {} tài khoản.", accounts_count)
        }
    }))
}

async fn delete_account(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        if id != "acc-admin" {
            guard.accounts.retain(|x| x.id != id);
        }
    }
    let (turso_status, accounts_count) = shared.persist_and_broadcast_await().await;
    let synced_ok = turso_status.starts_with("SAVED_OK") || turso_status == "LOCAL_SQLITE_ONLY";
    Json(json!({
        "ok": true,
        "storage": if is_turso_configured() { "TURSO_CLOUD_AND_SQLITE" } else { "SQLITE_LOCAL" },
        "tursoStatus": turso_status,
        "accountsCount": accounts_count,
        "syncedOk": synced_ok,
        "message": if is_turso_configured() {
            format!("Đã xóa tài khoản và đồng bộ Turso Cloud ({}) — Còn {} tài khoản.", turso_status, accounts_count)
        } else {
            format!("Đã xóa tài khoản và lưu vào SQLite cục bộ — Còn {} tài khoản.", accounts_count)
        }
    }))
}

/* ==================== TOURNAMENT SETUP, ROSTER SYNC & CONFLICT RESOLUTION ==================== */
fn base_format_code(fmt: &str) -> String {
    match fmt.to_uppercase().as_str() {
        "RR_TO_SE" | "RR_TO_DE" | "ROUND_ROBIN" | "BOUNTY_RR" => "RR".to_string(),
        "GSL_TO_DE" | "TRIPLE_ELIM" | "GROUP_TO_DE" => "DE".to_string(),
        "SWISS_TO_DE" => "SWISS".to_string(),
        other => other.to_string(),
    }
}

fn rebuild_matches_for_current_config(guard: &mut AppState) {
    let valid_groups: Vec<String> = (0..guard.config.group_count.clamp(1, 8))
        .map(|i| ((b'A' + i as u8) as char).to_string())
        .collect();
    for (idx, t) in guard.teams.iter_mut().enumerate() {
        if !valid_groups.contains(&t.group) {
            t.group = valid_groups[idx % valid_groups.len()].clone();
        }
    }
    let base_fmt = base_format_code(&guard.config.format);
    guard.matches = rebuild_matches_for_format(
        &guard.teams,
        guard.config.group_count,
        guard.config.default_bo,
        &base_fmt,
    );
}

fn rebuild_tft_lobbies_in_place(guard: &mut AppState) {
    let round = guard.tft.current_round.max(1);
    let lobby_count = ((guard.tft.players.len() + 7) / 8).max(1);
    let mut buckets: Vec<Vec<String>> = vec![Vec::new(); lobby_count];
    for (idx, p) in guard.tft.players.iter().enumerate() {
        let row = idx / lobby_count;
        let col = if row % 2 == 0 {
            idx % lobby_count
        } else {
            lobby_count - 1 - (idx % lobby_count)
        };
        buckets[col].push(p.id.clone());
    }
    guard.tft.lobbies = buckets
        .into_iter()
        .enumerate()
        .map(|(i, pids)| {
            let letter = (b'A' + i as u8) as char;
            TftLobby {
                id: format!("tft-r{}-lobby-{}", round, letter.to_ascii_lowercase()),
                name: format!("Ván {} · Lobby {}", round, letter),
                round,
                player_ids: pids,
                submitted: false,
                placements: HashMap::new(),
            }
        })
        .collect();
}

fn make_placeholder_team(index: usize, group: String, deposit_req: i64, main_players: u32, discipline: &str) -> Team {
    let id = format!("team-slot-{}-{}", index, rand::thread_rng().gen_range(1000..9999));
    let code = format!("T{:02}", index);
    let qr_token = format!("PEC-QR-{}-{}", code, rand::thread_rng().gen_range(100000..999999));
    let qr_sig = sign_qr_token(&qr_token);
    let is_val = discipline.eq_ignore_ascii_case("VALORANT");
    let count = main_players.clamp(1, 5);
    let roster: Vec<Player> = (1..=count)
        .map(|p| Player {
            id: format!("{}-p{}", id, p),
            name: format!("Thành viên {} (Slot {})", p, index),
            student_id: format!("2301{:04}", index * 10 + p as usize),
            ign: format!("TBD{}_P{}", index, p),
            uid: if is_val {
                format!("TBD{}_P{}#VN1", index, p)
            } else {
                format!("AOV-{:02}-0{}", index, p)
            },
            role: "MAIN".to_string(),
            checked_in: false,
        })
        .collect();

    Team {
        id,
        code,
        name: format!("Đội tuyển TBD #{:02}", index),
        short_tag: format!("TBD{:02}", index),
        faculty: "Chưa phân khoa".to_string(),
        group,
        seed: index as u32,
        captain_name: format!("Đội trưởng TBD #{}", index),
        captain_phone: "0900000000".to_string(),
        qr_token,
        qr_sig,
        checked_in: false,
        checked_in_at: None,
        checked_in_by: None,
        checked_in_ip: None,
        checked_in_ip_status: None,
        seat_id: None,
        deposit_paid: 0,
        deposit_required: deposit_req,
        penalty_total: 0,
        deposit_status: "UNPAID".to_string(),
        wins: 0,
        losses: 0,
        points: 0,
        roster,
    }
}

fn sync_teams_to_target(guard: &mut AppState, target: usize) {
    let target = target.clamp(2, 64);
    let valid_groups: Vec<String> = (0..guard.config.group_count.clamp(1, 8))
        .map(|i| ((b'A' + i as u8) as char).to_string())
        .collect();

    if guard.teams.len() > target {
        // Keep checked-in teams first, then lowest seed
        guard.teams.sort_by(|a, b| {
            b.checked_in
                .cmp(&a.checked_in)
                .then(a.seed.cmp(&b.seed))
                .then(a.id.cmp(&b.id))
        });
        let removed_ids: std::collections::HashSet<String> = guard
            .teams
            .drain(target..)
            .map(|t| t.id)
            .collect();
        for s in &mut guard.seats {
            if let Some(ref tid) = s.team_id {
                if removed_ids.contains(tid) {
                    s.team_id = None;
                    s.status = "EMPTY".to_string();
                }
            }
        }
    } else if guard.teams.len() < target {
        let deposit_req = guard.config.deposit_per_team;
        let main_players = guard.config.main_players;
        let disc = guard.config.discipline.clone();
        while guard.teams.len() < target {
            let idx = guard.teams.len() + 1;
            let grp = valid_groups[(idx - 1) % valid_groups.len()].clone();
            guard.teams.push(make_placeholder_team(idx, grp, deposit_req, main_players, &disc));
        }
    }

    // Rebalance groups evenly and refresh seeds 1..=N
    for (idx, t) in guard.teams.iter_mut().enumerate() {
        t.seed = (idx + 1) as u32;
        t.group = valid_groups[idx % valid_groups.len()].clone();
    }
    guard.config.max_teams = guard.teams.len() as u32;
    guard.config.teams_per_group = ((guard.teams.len() as f64) / (valid_groups.len() as f64)).ceil().max(1.0) as u32;
}

fn sync_tft_players_to_target(guard: &mut AppState, target: usize) {
    let target = target.clamp(8, 64);
    if guard.tft.players.len() > target {
        guard.tft.players.sort_by(|a, b| {
            b.total_points
                .cmp(&a.total_points)
                .then(b.top1_count.cmp(&a.top1_count))
                .then(a.id.cmp(&b.id))
        });
        guard.tft.players.truncate(target);
    } else if guard.tft.players.len() < target {
        while guard.tft.players.len() < target {
            let idx = guard.tft.players.len() + 1;
            guard.tft.players.push(TftPlayer {
                id: format!("tft-slot-{}-{}", idx, rand::thread_rng().gen_range(1000..9999)),
                name: format!("Kỳ thủ TBD #{:02}", idx),
                student_id: format!("2401{:04}", idx),
                riot_id: format!("Tactician{:02}#VN2", idx),
                faculty: "Phenikaa TFT".to_string(),
                total_points: 0,
                top1_count: 0,
                top4_count: 0,
                placements: Vec::new(),
                checkmate_eligible: false,
                is_champion: false,
            });
        }
    }
    guard.config.max_teams = guard.tft.players.len() as u32;
    rebuild_tft_lobbies_in_place(guard);
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetupTournamentReq {
    #[serde(flatten)]
    config: TournamentConfig,
    /// Optional conflict resolution strategy: "SYNC_EXACT" | "ADOPT_ACTUAL" | "KEEP"
    sync_roster_mode: Option<String>,
}

async fn setup_tournament(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<SetupTournamentReq>,
) -> Json<Value> {
    let (synced_count, mode_used) = {
        let mut guard = shared.app.write().unwrap();
        let mut cfg = req.config;
        let sync_mode = req
            .sync_roster_mode
            .as_deref()
            .unwrap_or("KEEP")
            .to_uppercase();

        let is_tft = cfg.discipline.eq_ignore_ascii_case("TFT");
        if sync_mode == "ADOPT_ACTUAL" {
            let actual = if is_tft {
                guard.tft.players.len() as u32
            } else {
                guard.teams.len() as u32
            };
            if actual > 0 {
                cfg.max_teams = actual;
            }
        }

        guard.config = cfg.clone();

        // Sync deposit_required & PAID deposit amounts across all teams with tournament setup
        for t in &mut guard.teams {
            t.deposit_required = cfg.deposit_per_team;
            if t.deposit_status == "PAID" {
                t.deposit_paid = cfg.deposit_per_team;
            }
        }

        // Sync TFT checkmate settings & players/lobbies
        if let Some(ref rs) = cfg.ruleset_config {
            if let Some(en) = rs.get("tftCheckmateEnabled").and_then(|v| v.as_bool()) {
                guard.tft.checkmate_enabled = en;
            }
            if let Some(th) = rs.get("tftCheckmateThreshold").and_then(|v| v.as_u64()) {
                guard.tft.checkmate_threshold = th as u32;
            }
        }

        if is_tft {
            if sync_mode == "SYNC_EXACT" && cfg.max_teams >= 8 {
                sync_tft_players_to_target(&mut guard, cfg.max_teams as usize);
            } else {
                rebuild_tft_lobbies_in_place(&mut guard);
            }
            let cm_en = guard.tft.checkmate_enabled;
            let cm_th = guard.tft.checkmate_threshold;
            for p in &mut guard.tft.players {
                p.checkmate_eligible = cm_en && p.total_points >= cm_th;
            }
        } else {
            if sync_mode == "SYNC_EXACT" && cfg.max_teams >= 2 {
                sync_teams_to_target(&mut guard, cfg.max_teams as usize);
            } else {
                let g = guard.config.group_count.clamp(1, 8);
                guard.config.teams_per_group =
                    ((guard.teams.len() as f64) / (g as f64)).ceil().max(1.0) as u32;
            }
            if cfg.discipline.eq_ignore_ascii_case("VALORANT") && guard.valorant_veto.step_count == 0 {
                guard.valorant_veto.best_of = cfg.default_bo.clamp(1, 5);
            }
            rebuild_matches_for_current_config(&mut guard);
        }

        let final_count = if is_tft {
            guard.tft.players.len()
        } else {
            guard.teams.len()
        };

        let audit_target = guard.config.name.clone();
        let audit_detail = format!(
            "{} · {} {} · {} bảng · Thể thức {} (sync={})",
            guard.config.discipline,
            final_count,
            if is_tft { "kỳ thủ" } else { "đội" },
            guard.config.group_count,
            guard.config.format,
            sync_mode
        );
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Admin,
            "THIẾT LẬP GIẢI ĐẤU",
            &audit_target,
            &audit_detail,
            None,
        );
        (final_count, sync_mode)
    };
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "syncedCount": synced_count, "syncMode": mode_used }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportCsvReq {
    csv_text: Option<String>,
    google_sheet_url: Option<String>,
    replace_existing: Option<bool>,
}

async fn import_teams_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<ImportCsvReq>,
) -> Json<Value> {
    let csv_content = if let Some(url) = req.google_sheet_url.filter(|s| !s.trim().is_empty()) {
        match fetch_google_sheet_csv(&url).await {
            Ok(text) => text,
            Err(e) => return Json(json!({ "ok": false, "message": e })),
        }
    } else if let Some(text) = req.csv_text {
        text
    } else {
        return Json(json!({ "ok": false, "message": "Chưa cung cấp file CSV hoặc link Google Sheet." }));
    };

    let (deposit_req, main_players, discipline, existing_snapshot) = {
        let guard = shared.app.read().unwrap();
        let existing = if req.replace_existing.unwrap_or(false) {
            Vec::new()
        } else {
            guard.teams.clone()
        };
        (
            guard.config.deposit_per_team,
            guard.config.main_players,
            guard.config.discipline.clone(),
            existing,
        )
    };

    match parse_registration_csv(&csv_content, &existing_snapshot, deposit_req, main_players, &discipline) {
        Ok((new_teams, report)) => {
            {
                let mut guard = shared.app.write().unwrap();
                let gc = guard.config.group_count;
                let bo = guard.config.default_bo;
                let is_tft = guard.config.discipline == "TFT";

                if req.replace_existing.unwrap_or(false) {
                    guard.teams = new_teams.clone();
                } else {
                    guard.teams.extend(new_teams.clone());
                }

                // Cross-module sync: auto-assign imported teams into groups & seats if replacing, and sync TFT players!
                if is_tft {
                    let mut tft_players: Vec<TftPlayer> = if req.replace_existing.unwrap_or(false) {
                        Vec::new()
                    } else {
                        guard.tft.players.clone()
                    };
                    for t in &new_teams {
                        let p0 = t.roster.first();
                        tft_players.push(TftPlayer {
                            id: format!("tft-imp-{}", t.id),
                            name: p0.map(|p| p.name.clone()).unwrap_or_else(|| t.name.clone()),
                            student_id: String::new(),
                            riot_id: p0
                                .map(|p| if !p.uid.is_empty() { p.uid.clone() } else { p.ign.clone() })
                                .unwrap_or_else(|| t.short_tag.clone()),
                            faculty: t.faculty.clone(),
                            total_points: 0,
                            top1_count: 0,
                            top4_count: 0,
                            placements: Vec::new(),
                            checkmate_eligible: false,
                            is_champion: false,
                        });
                    }
                    guard.tft.players = tft_players;
                    // Rebuild 8-player lobbies for current round
                    let round = guard.tft.current_round;
                    let chunks: Vec<TftLobby> = guard
                        .tft
                        .players
                        .chunks(8)
                        .enumerate()
                        .map(|(idx, ch)| {
                            let letter = (b'A' + idx as u8) as char;
                            TftLobby {
                                id: format!("tft-r{}-lobby-{}", round, letter.to_ascii_lowercase()),
                                name: format!("Ván {} · Lobby {}", round, letter),
                                round,
                                player_ids: ch.iter().map(|p| p.id.clone()).collect(),
                                submitted: false,
                                placements: HashMap::new(),
                            }
                        })
                        .collect();
                    guard.tft.lobbies = chunks;
                } else {
                    let fmt = guard.config.format.clone();
                    guard.matches = rebuild_matches_for_format(&guard.teams, gc, bo, &fmt);
                }

                push_audit(
                    &mut guard,
                    "BTC",
                    RoleTier::Producer,
                    "IMPORT GOOGLE FORM / CSV",
                    &format!("{} đội mới", report.imported_count),
                    &format!(
                        "Đã đồng bộ Đội tuyển, Cọc, {} · Trùng UID: {}",
                        if is_tft { "TFT Lobby" } else { "Nhánh đấu" },
                        report.duplicate_uids.len()
                    ),
                    None,
                );
            }
            shared.persist_and_broadcast();
            Json(json!({ "ok": true, "report": report }))
        }
        Err(e) => Json(json!({ "ok": false, "message": e })),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SmartDrawReq {
    anti_same_faculty: bool,
    live_draw_effect: Option<bool>,
}

async fn smart_draw_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<SmartDrawReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let gc = guard.config.group_count;
        let bo = guard.config.default_bo;
        let (last_t, last_g) = run_smart_random_draw(&mut guard.teams, gc, req.anti_same_faculty);
        // Cross-module sync: rebuild Seating Map so seats always match the drawn groups & team codes!
        let mut new_seats = Vec::new();
        for t in &mut guard.teams {
            let hall = if t.group == "A" || t.group == "B" { "HT1" } else { "HT2" };
            let seat_id = format!("seat-{}-{}", hall.to_lowercase(), t.code.to_lowercase());
            t.seat_id = Some(seat_id.clone());
            new_seats.push(Seat {
                id: seat_id,
                code: t.code.clone(),
                hall: hall.to_string(),
                group_zone: t.group.clone(),
                team_id: Some(t.id.clone()),
                status: if t.checked_in { "READY".to_string() } else { "ASSIGNED".to_string() },
                note: None,
            });
        }
        guard.seats = new_seats;
        let fmt = guard.config.format.clone();
        guard.matches = rebuild_matches_for_format(&guard.teams, gc, bo, &fmt);
        guard.live_draw = LiveDrawState {
            is_drawing: req.live_draw_effect.unwrap_or(false),
            last_drawn_team: last_t,
            last_drawn_group: last_g,
            anti_same_faculty: req.anti_same_faculty,
        };
        let team_count = guard.teams.len();
        push_audit(
            &mut guard,
            "BTC",
            RoleTier::Producer,
            "BỐC THĂM CHIA BẢNG TỰ ĐỘNG",
            &format!("{} đội / {} bảng", team_count, gc),
            if req.anti_same_faculty {
                "Bật chống đụng cùng Khoa/Lớp Vòng 1 & cập nhật cây nhánh đấu"
            } else {
                "Chia bảng ngẫu nhiên & cập nhật cây nhánh đấu"
            },
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManualAssignGroupReq {
    team_id: String,
    group: String,
}

async fn manual_assign_group(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<ManualAssignGroupReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let next_seed = guard
            .teams
            .iter()
            .filter(|t| t.group == req.group && t.id != req.team_id)
            .count() as u32
            + 1;
        if let Some(team) = guard.teams.iter_mut().find(|t| t.id == req.team_id) {
            team.group = req.group.clone();
            team.seed = next_seed;
            team.code = format!("{}{}", req.group, next_seed);
        }
        let gc = guard.config.group_count;
        let bo = guard.config.default_bo;
        let fmt = guard.config.format.clone();
        guard.matches = rebuild_matches_for_format(&guard.teams, gc, bo, &fmt);
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

/* ==================== ULTRA-FAST 1-FORM QR CHECK-IN + VENUE IP CHECK ==================== */
#[derive(Deserialize)]
struct QrLookupQuery {
    token: String,
    sig: Option<String>,
    leader_name: Option<String>,
}

async fn qr_checkin_lookup(
    State(shared): State<Arc<SharedServerState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Query(q): Query<QrLookupQuery>,
) -> Json<Value> {
    let client_ip = extract_real_ip(&headers, addr);
    let guard = shared.app.read().unwrap();
    let clean = q.token.trim().to_uppercase();

    let team = guard.teams.iter().find(|t| {
        t.qr_token.to_uppercase() == clean
            || t.code.to_uppercase() == clean
            || t.short_tag.to_uppercase() == clean
    });

    let is_auth_leader = q
        .leader_name
        .as_deref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let ip_status = classify_client_ip(&client_ip, &guard.network, is_auth_leader);

    match team {
        Some(t) => {
            let sig_ok = verify_qr_signature(&t.qr_token, q.sig.as_deref());
            let seat_code = guard
                .seats
                .iter()
                .find(|s| s.team_id.as_deref() == Some(&t.id))
                .map(|s| format!("{} · Bàn {}", s.hall, s.code))
                .unwrap_or_else(|| format!("Bảng {} · {}", t.group, t.code));
            Json(json!({
                "ok": sig_ok,
                "sigValid": sig_ok,
                "team": t,
                "seatLabel": seat_code,
                "clientIp": client_ip,
                "ipStatus": ip_status,
                "strictBlocked": guard.network.strict_venue_ip_mode && ip_status == "SUSPICIOUS",
                "message": if sig_ok { "Tìm thấy hồ sơ đội tuyển" } else { "Cảnh báo: Chữ ký mã QR không hợp lệ!" }
            }))
        }
        None => Json(json!({
            "ok": false,
            "clientIp": client_ip,
            "ipStatus": ip_status,
            "message": format!("Không tìm thấy đội với mã '{}'", q.token)
        })),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct QrConfirmReq {
    team_id: String,
    present_player_ids: Vec<String>,
    checked_in_by: String,
    leader_authenticated: Option<bool>,
}

async fn qr_checkin_confirm(
    State(shared): State<Arc<SharedServerState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<QrConfirmReq>,
) -> Json<Value> {
    let client_ip = extract_real_ip(&headers, addr);
    let ua = headers
        .get("user-agent")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("Mobile Browser")
        .chars()
        .take(64)
        .collect::<String>();

    let now_hm = chrono::Local::now().format("%H:%M").to_string();
    let now_hms = chrono::Local::now().format("%H:%M:%S").to_string();
    let checkin_log_to_save: CheckInLog;

    {
        let mut guard = shared.app.write().unwrap();
        let ip_status = classify_client_ip(
            &client_ip,
            &guard.network,
            req.leader_authenticated.unwrap_or(true),
        );

        if guard.network.strict_venue_ip_mode && ip_status == "SUSPICIOUS" {
            return Json(json!({
                "ok": false,
                "ipStatus": ip_status,
                "clientIp": client_ip,
                "message": format!("Chặn Check-in: IP {} không nằm trong danh sách IP hội trường!", client_ip)
            }));
        }

        let mut main_present = 0usize;
        let mut sub_present = 0usize;
        let team_code: String;
        let team_name: String;

        if let Some(team) = guard.teams.iter_mut().find(|t| t.id == req.team_id) {
            team.checked_in = true;
            team.checked_in_at = Some(now_hm.clone());
            team.checked_in_by = Some(req.checked_in_by.clone());
            team.checked_in_ip = Some(client_ip.clone());
            team.checked_in_ip_status = Some(ip_status.clone());

            for p in &mut team.roster {
                let present = if req.present_player_ids.is_empty() {
                    p.role == "MAIN"
                } else {
                    req.present_player_ids.contains(&p.id)
                };
                p.checked_in = present;
                if present {
                    if p.role == "MAIN" { main_present += 1; } else { sub_present += 1; }
                }
            }
            team_code = team.code.clone();
            team_name = format!("[{}] {}", team.short_tag, team.name);
        } else {
            return Json(json!({ "ok": false, "message": "Không tìm thấy đội tuyển." }));
        }

        // Update seating map status to READY automatically
        for seat in &mut guard.seats {
            if seat.team_id.as_deref() == Some(&req.team_id) && seat.status != "PLAYING" {
                seat.status = "READY".to_string();
            }
        }

        let log = CheckInLog {
            id: format!("chk-{}", chrono::Utc::now().timestamp_millis()),
            timestamp: now_hms,
            team_id: req.team_id.clone(),
            team_code: team_code.clone(),
            team_name: team_name.clone(),
            checked_in_by: req.checked_in_by.clone(),
            client_ip: client_ip.clone(),
            ip_status: ip_status.clone(),
            user_agent: ua,
            main_present,
            sub_present,
        };
        guard.checkin_logs.insert(0, log.clone());
        checkin_log_to_save = log;

        push_audit(
            &mut guard,
            &req.checked_in_by,
            RoleTier::Leader,
            "CHECK-IN QR THÀNH CÔNG",
            &team_name,
            &format!(
                "Có mặt {main_present} chính + {sub_present} dự bị · IP: {client_ip} ({ip_status})"
            ),
            Some(client_ip.clone()),
        );
    }

    record_checkin_sqlite(&shared.db_path, &checkin_log_to_save);
    shared.persist_and_broadcast();

    Json(json!({
        "ok": true,
        "clientIp": client_ip,
        "message": "Check-in thành công!"
    }))
}

/* ==================== SEATING, BRACKET SCORES, DISPUTES, DEPOSITS, TASKS, LED ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SeatUpdateReq {
    team_id: Option<String>,
    clear_team: Option<bool>,
    status: Option<String>,
    note: Option<String>,
}

async fn update_seat(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<SeatUpdateReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(ref tid) = req.team_id {
            for s in &mut guard.seats {
                if s.team_id.as_deref() == Some(tid.as_str()) && s.id != id {
                    s.team_id = None;
                    s.status = "EMPTY".to_string();
                }
            }
        }
        if let Some(seat) = guard.seats.iter_mut().find(|s| s.id == id) {
            if req.clear_team.unwrap_or(false) {
                seat.team_id = None;
                seat.status = "EMPTY".to_string();
            } else if let Some(tid) = req.team_id {
                seat.team_id = Some(tid);
                if seat.status == "EMPTY" {
                    seat.status = "ASSIGNED".to_string();
                }
            }
            if let Some(st) = req.status {
                seat.status = st;
            }
            if let Some(n) = req.note {
                seat.note = if n.is_empty() { None } else { Some(n) };
            }
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MatchScoreReq {
    score_a: u32,
    score_b: u32,
    status: Option<String>,
    approve_now: Option<bool>,
    actor_name: Option<String>,
    map_scores: Option<Vec<MapScore>>,
    picked_heroes_a: Option<Vec<String>>,
    picked_heroes_b: Option<Vec<String>>,
    expected_version: Option<u64>,
    idempotency_key: Option<String>,
    outcome_type: Option<String>,       // "NORMAL" | "WO" | "DQ"
    override_winner_id: Option<String>, // required for WO / DQ
}

/// Validates BO1/BO3/BO5/BO7 series scores strictly on server (rejects impossible scores like 2-2 or 3-0 in BO3)
pub fn validate_match_score(
    best_of: u32,
    score_a: u32,
    score_b: u32,
    is_completed: bool,
    outcome_type: &str,
) -> Result<(), String> {
    let bo = best_of.max(1);
    let win_target = (bo / 2) + 1;
    if outcome_type == "WO" || outcome_type == "DQ" {
        return Ok(());
    }
    if score_a > win_target || score_b > win_target {
        return Err(format!(
            "Tỉ số không hợp lệ ({}-{}): thể thức BO{} chỉ tối đa {} ván thắng.",
            score_a, score_b, bo, win_target
        ));
    }
    if score_a.saturating_add(score_b) > bo {
        return Err(format!(
            "Tổng số ván ({}) vượt quá giới hạn thể thức BO{}.",
            score_a + score_b,
            bo
        ));
    }
    if is_completed {
        if score_a == score_b {
            return Err(format!(
                "Không thể chốt kết thúc với tỉ số hòa ({}-{}) trong thể thức BO{}.",
                score_a, score_b, bo
            ));
        }
        if score_a.max(score_b) != win_target {
            return Err(format!(
                "Để chốt trận BO{}, đội thắng phải đạt đúng {} ván (hiện tại {}-{}).",
                bo, win_target, score_a, score_b
            ));
        }
    }
    Ok(())
}

/// Recomputes every team's wins / losses / points deterministically from all COMPLETED matches.
/// Prevents duplicate point inflation from double-clicks, retries, or match rollbacks!
pub fn recompute_team_stats_from_matches(guard: &mut AppState) {
    let mut stats: HashMap<String, (u32, u32, u32)> = HashMap::new();
    for m in &guard.matches {
        if m.status != "COMPLETED" {
            continue;
        }
        let (Some(ta), Some(tb)) = (&m.team_a_id, &m.team_b_id) else {
            continue;
        };
        let winner = m.winner_id.as_deref().or_else(|| {
            if m.score_a > m.score_b {
                Some(ta.as_str())
            } else if m.score_b > m.score_a {
                Some(tb.as_str())
            } else {
                None
            }
        });
        if let Some(w) = winner {
            let l = if w == ta.as_str() { tb.as_str() } else { ta.as_str() };
            let w_entry = stats.entry(w.to_string()).or_insert((0, 0, 0));
            w_entry.0 += 1;
            w_entry.2 += 3;
            let l_entry = stats.entry(l.to_string()).or_insert((0, 0, 0));
            l_entry.1 += 1;
        }
    }
    for t in &mut guard.teams {
        let (w, l, pts) = stats.get(&t.id).copied().unwrap_or((0, 0, 0));
        t.wins = w;
        t.losses = l;
        t.points = pts;
    }
}

async fn update_match_score(
    State(shared): State<Arc<SharedServerState>>,
    Extension(auth): Extension<AuthContext>,
    Path(id): Path<String>,
    Json(req): Json<MatchScoreReq>,
) -> (StatusCode, Json<Value>) {
    if !shared.check_rate_limit(&format!("score:{}", auth.account_id), 120) {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(json!({
                "ok": false,
                "code": "RATE_LIMITED",
                "message": "Bạn đang gửi yêu cầu lưu điểm quá nhanh. Vui lòng đợi vài giây rồi thử lại."
            })),
        );
    }

    let new_version: u64;
    {
        let mut guard = shared.app.write().unwrap();
        let actor = req
            .actor_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| auth.name.clone());
        let outcome = req
            .outcome_type
            .as_deref()
            .unwrap_or("NORMAL")
            .trim()
            .to_uppercase();
        let is_wo_or_dq = outcome == "WO" || outcome == "DQ";
        let approve = req.approve_now.unwrap_or(false) || is_wo_or_dq;
        let is_completed = approve || req.status.as_deref() == Some("COMPLETED");

        let match_idx = match guard.matches.iter().position(|x| x.id == id) {
            Some(idx) => idx,
            None => {
                return (
                    StatusCode::NOT_FOUND,
                    Json(json!({ "ok": false, "message": "Không tìm thấy trận đấu cần cập nhật." })),
                );
            }
        };

        // 1. Server-side Leader Group IDOR Guard
        let match_group = guard.matches[match_idx].group.clone();
        if auth.tier == RoleTier::Leader {
            let allowed = auth.assigned_groups.iter().any(|g| {
                g.eq_ignore_ascii_case("ALL") || g.eq_ignore_ascii_case(&match_group)
            });
            if !allowed {
                return (
                    StatusCode::FORBIDDEN,
                    Json(json!({
                        "ok": false,
                        "code": "GROUP_IDOR_DENIED",
                        "message": format!(
                            "Trọng tài chỉ có quyền chấm điểm các bảng được phân công ({:?}), không thể sửa trận thuộc bảng {}.",
                            auth.assigned_groups, match_group
                        )
                    })),
                );
            }
        }

        // 2. Idempotency Guard (blocks duplicate points/writes on double-click or network retry)
        if let Some(ref key) = req.idempotency_key {
            if !key.trim().is_empty()
                && guard.matches[match_idx].last_idempotency_key.as_deref() == Some(key.as_str())
            {
                return (
                    StatusCode::OK,
                    Json(json!({
                        "ok": true,
                        "idempotent": true,
                        "version": guard.matches[match_idx].version
                    })),
                );
            }
        }

        // 3. Optimistic Locking (prevents silent overwrite when 2 referees edit the same match concurrently)
        if let Some(expected) = req.expected_version {
            let current = guard.matches[match_idx].version;
            if current != expected {
                return (
                    StatusCode::CONFLICT,
                    Json(json!({
                        "ok": false,
                        "code": "VERSION_CONFLICT",
                        "currentVersion": current,
                        "message": "Trận đấu vừa được trọng tài khác cập nhật! Hãy làm mới và kiểm tra lại tỉ số trước khi lưu."
                    })),
                );
            }
        }

        let best_of = guard.matches[match_idx].best_of.max(1);
        let win_target = (best_of / 2) + 1;
        let team_a_id = guard.matches[match_idx].team_a_id.clone();
        let team_b_id = guard.matches[match_idx].team_b_id.clone();

        // 4. Compute effective score & winner (validating BO rules OR applying W.O / DQ)
        let (eff_score_a, eff_score_b, new_winner, new_loser) = if is_wo_or_dq {
            let chosen = req.override_winner_id.clone().or_else(|| {
                if req.score_a >= req.score_b {
                    team_a_id.clone()
                } else {
                    team_b_id.clone()
                }
            });
            match (&chosen, &team_a_id, &team_b_id) {
                (Some(w), Some(ta), _) if w == ta => {
                    (win_target, 0, team_a_id.clone(), team_b_id.clone())
                }
                (Some(w), _, Some(tb)) if w == tb => {
                    (0, win_target, team_b_id.clone(), team_a_id.clone())
                }
                _ => {
                    return (
                        StatusCode::BAD_REQUEST,
                        Json(json!({
                            "ok": false,
                            "code": "INVALID_OUTCOME_WINNER",
                            "message": "Xử thắng W.O / DQ yêu cầu chọn đúng đội hợp lệ đang thi đấu trong trận."
                        })),
                    );
                }
            }
        } else {
            if let Err(err_msg) =
                validate_match_score(best_of, req.score_a, req.score_b, is_completed, &outcome)
            {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "ok": false, "code": "INVALID_SCORE", "message": err_msg })),
                );
            }
            if is_completed {
                let w = if req.score_a > req.score_b {
                    team_a_id.clone()
                } else {
                    team_b_id.clone()
                };
                let l = if w == team_a_id {
                    team_b_id.clone()
                } else {
                    team_a_id.clone()
                };
                (req.score_a, req.score_b, w, l)
            } else {
                (req.score_a, req.score_b, None, None)
            }
        };

        // 5. Safe Rollback Guard: block changing winner if downstream match already started or finished
        let prev_status = guard.matches[match_idx].status.clone();
        let prev_winner = guard.matches[match_idx].winner_id.clone();
        let next_win_id = guard.matches[match_idx].next_win_match_id.clone();
        let next_win_slot = guard.matches[match_idx].next_win_slot.clone();
        let next_lose_id = guard.matches[match_idx].next_lose_match_id.clone();
        let next_lose_slot = guard.matches[match_idx].next_lose_slot.clone();

        let is_rollback = prev_status == "COMPLETED" && prev_winner != new_winner;
        if is_rollback {
            for downstream_id in [next_win_id.as_deref(), next_lose_id.as_deref()]
                .into_iter()
                .flatten()
            {
                if let Some(dm) = guard.matches.iter().find(|x| x.id == downstream_id) {
                    if dm.status == "LIVE" || dm.status == "COMPLETED" {
                        return (
                            StatusCode::CONFLICT,
                            Json(json!({
                                "ok": false,
                                "code": "DOWNSTREAM_LOCKED",
                                "message": format!(
                                    "Không thể hoàn tác vì trận vòng sau ({}) đang {}! Hãy hoàn tác trận {} trước.",
                                    dm.code, dm.status, dm.code
                                )
                            })),
                        );
                    }
                }
            }
        }

        // Apply update atomically under write lock
        let match_code = {
            let m = &mut guard.matches[match_idx];
            if let Some(ms) = req.map_scores {
                m.map_scores = ms;
            }
            if let Some(ha) = req.picked_heroes_a {
                m.picked_heroes_a = ha;
            }
            if let Some(hb) = req.picked_heroes_b {
                m.picked_heroes_b = hb;
            }
            m.score_a = eff_score_a;
            m.score_b = eff_score_b;
            m.updated_by = Some(actor.clone());
            m.version = m.version.saturating_add(1);
            new_version = m.version;
            if let Some(key) = req.idempotency_key.filter(|k| !k.trim().is_empty()) {
                m.last_idempotency_key = Some(key);
            }
            m.outcome_type = Some(outcome.clone());

            if is_completed {
                m.status = "COMPLETED".to_string();
                m.winner_id = new_winner.clone();
            } else {
                m.status = req.status.unwrap_or_else(|| "LIVE".to_string());
                m.winner_id = None;
            }
            m.code.clone()
        };

        // Update or revoke downstream bracket slots cleanly
        if let (Some(nid), Some(slot)) = (next_win_id, next_win_slot) {
            if let Some(nm) = guard.matches.iter_mut().find(|x| x.id == nid) {
                if slot == "A" {
                    nm.team_a_id = new_winner.clone();
                } else {
                    nm.team_b_id = new_winner.clone();
                }
            }
        }
        if let (Some(nid), Some(slot)) = (next_lose_id, next_lose_slot) {
            if let Some(nm) = guard.matches.iter_mut().find(|x| x.id == nid) {
                if slot == "A" {
                    nm.team_a_id = new_loser.clone();
                } else {
                    nm.team_b_id = new_loser.clone();
                }
            }
        }

        // Deterministic recomputation guarantees zero duplicate stats on double-click or rollback
        recompute_team_stats_from_matches(&mut guard);

        let action_label = if outcome == "WO" {
            "XỬ THẮNG W.O (WALKOVER)"
        } else if outcome == "DQ" {
            "TRUẤT QUYỀN (DQ)"
        } else if is_rollback {
            "HOÀN TÁC & CẬP NHẬT TỈ SỐ (ROLLBACK)"
        } else if is_completed {
            "CHỐT TỈ SỐ & ĐẨY CÂY"
        } else {
            "CẬP NHẬT TỈ SỐ"
        };

        push_audit(
            &mut guard,
            &actor,
            auth.tier.clone(),
            action_label,
            &match_code,
            &format!("Tỉ số {} - {} (v{} · {})", eff_score_a, eff_score_b, new_version, outcome),
            None,
        );
    }
    shared.persist_and_broadcast();
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "version": new_version })),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PenaltyReq {
    team_id: String,
    rule_id: Option<String>,
    custom_amount: Option<i64>,
    custom_reason: Option<String>,
    actor_name: String,
}

async fn apply_penalty(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<PenaltyReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let (amount, reason) = if let Some(amt) = req.custom_amount.filter(|&a| a > 0) {
            let rsn = req
                .custom_reason
                .as_deref()
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or("Phạt thủ công theo quyết định BTC")
                .to_string();
            (amt, rsn)
        } else if let Some(ref rid) = req.rule_id {
            match guard.penalty_rules.iter().find(|r| &r.id == rid) {
                Some(r) => (r.amount, r.title.clone()),
                None => return Json(json!({ "ok": false, "message": "Không tìm thấy mức phạt mẫu." })),
            }
        } else {
            return Json(json!({ "ok": false, "message": "Vui lòng chọn mức phạt hoặc nhập số tiền phạt thủ công." }));
        };

        let mut log_info = None;
        if let Some(t) = guard.teams.iter_mut().find(|t| t.id == req.team_id) {
            t.penalty_total = (t.penalty_total + amount).min(t.deposit_paid.max(t.deposit_required));
            if t.deposit_status != "REFUNDED" {
                t.deposit_status = "PARTIAL_DEDUCTED".to_string();
            }
            log_info = Some((t.code.clone(), format!("[{}] {}", t.short_tag, t.name)));
        }
        if let Some((code, name)) = log_info {
            guard.deposit_logs.insert(
                0,
                DepositLog {
                    id: format!("dl-{}", chrono::Utc::now().timestamp_millis()),
                    team_id: req.team_id,
                    team_code: code,
                    team_name: name.clone(),
                    log_type: "PENALTY".to_string(),
                    amount: -amount,
                    reason: reason.clone(),
                    created_by: req.actor_name.clone(),
                    created_at: chrono::Local::now().format("%H:%M").to_string(),
                },
            );
            push_audit(
                &mut guard,
                &req.actor_name,
                RoleTier::Producer,
                "XỬ PHẠT TRỪ CỌC",
                &name,
                &format!("-{}đ · {}", amount, reason),
                None,
            );
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "message": "Đã áp dụng trừ cọc & đồng bộ toàn hệ thống!" }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ToggleDepositPaidReq {
    team_id: String,
    paid: bool,
    actor_name: String,
}

async fn toggle_deposit_paid(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<ToggleDepositPaidReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let req_amt = guard.config.deposit_per_team;
        let mut t_name = String::new();
        if let Some(t) = guard.teams.iter_mut().find(|t| t.id == req.team_id) {
            t.deposit_required = req_amt;
            if req.paid {
                t.deposit_paid = req_amt;
                t.deposit_status = if t.penalty_total > 0 {
                    "PARTIAL_DEDUCTED".to_string()
                } else {
                    "PAID".to_string()
                };
            } else {
                t.deposit_paid = 0;
                t.deposit_status = "UNPAID".to_string();
            }
            t_name = format!("[{}] {}", t.short_tag, t.name);
        }
        if !t_name.is_empty() {
            push_audit(
                &mut guard,
                &req.actor_name,
                RoleTier::Producer,
                if req.paid { "XÁC NHẬN ĐÃ THU CỌC" } else { "ĐÁNH DẤU CHƯA ĐÓNG CỌC" },
                &t_name,
                &format!("Mức cọc giải: {}đ", req_amt),
                None,
            );
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveExportLocalReq {
    kind: String, // "deposits" | "template"
}

async fn save_export_to_downloads(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<SaveExportLocalReq>,
) -> Json<Value> {
    let downloads_dir = std::env::var("USERPROFILE")
        .map(|p| PathBuf::from(p).join("Downloads"))
        .unwrap_or_else(|_| PathBuf::from("."));
    let _ = std::fs::create_dir_all(&downloads_dir);

    let (filename, content) = if req.kind == "template" {
        (
            "Mau_Google_Form_PEC.csv".to_string(),
            "\u{FEFF}Ten_Doi,Tag_Ngan,Khoa_Lop,Doi_Truong,SDT_Zalo,TV1_HoTen,TV1_IGN,TV1_UID,TV2_HoTen,TV2_IGN,TV2_UID,TV3_HoTen,TV3_IGN,TV3_UID,TV4_HoTen,TV4_IGN,TV4_UID,TV5_HoTen,TV5_IGN,TV5_UID,Da_Dong_Coc\n\"Đội Mẫu PEC\",\"PEC 1\",\"Khoa CNTT\",\"Nguyễn Văn A\",\"0988111222\",\"Nguyễn Văn A\",\"PEC_Top\",\"10001\",\"Trần B\",\"PEC_Jgl\",\"10002\",\"Lê C\",\"PEC_Mid\",\"10003\",\"Phạm D\",\"PEC_Ad\",\"10004\",\"Hoàng E\",\"PEC_Sp\",\"10005\",\"YES\"\n".to_string(),
        )
    } else {
        let guard = shared.app.read().unwrap();
        let mut csv = String::from("\u{FEFF}Ma,Doi_Tuyen,Khoa,Bang,Coc_Yeu_Cau,Coc_Da_Dong,Tien_Phat,Thuc_Hoan,Trang_Thai,IP_CheckIn\n");
        for t in &guard.teams {
            let net = (t.deposit_paid - t.penalty_total).max(0);
            csv.push_str(&format!(
                "{},\"{}\",\"{}\",{},{},{},{},{},{},{}\n",
                t.code,
                t.name,
                t.faculty,
                t.group,
                t.deposit_required,
                t.deposit_paid,
                t.penalty_total,
                net,
                t.deposit_status,
                t.checked_in_ip.as_deref().unwrap_or("")
            ));
        }
        ("Quyet_Toan_Coc_PEC.csv".to_string(), csv)
    };

    let full_path = downloads_dir.join(&filename);
    match std::fs::write(&full_path, content.as_bytes()) {
        Ok(_) => Json(json!({
            "ok": true,
            "path": full_path.to_string_lossy(),
            "message": format!("Đã lưu file thành công vào: {}", full_path.to_string_lossy())
        })),
        Err(e) => Json(json!({
            "ok": false,
            "message": format!("Không thể lưu file vào Downloads: {}", e)
        })),
    }
}

#[derive(Deserialize)]
struct OpenExternalReq {
    url: String,
}

async fn open_external_url(Json(req): Json<OpenExternalReq>) -> Json<Value> {
    let clean = req.url.trim();
    if !(clean.starts_with("http://") || clean.starts_with("https://")) {
        return Json(json!({
            "ok": false,
            "message": "Chỉ cho phép mở đường dẫn hợp lệ (http:// hoặc https://)."
        }));
    }
    // Open cleanly in Windows default web browser
    #[cfg(target_os = "windows")]
    let res = std::process::Command::new("cmd")
        .args(["/C", "start", "", clean])
        .spawn();
    #[cfg(not(target_os = "windows"))]
    let res = std::process::Command::new("xdg-open").arg(clean).spawn();

    match res {
        Ok(_) => Json(json!({ "ok": true, "message": "Đã mở bằng trình duyệt mặc định!" })),
        Err(e) => Json(json!({ "ok": false, "message": format!("Không mở được trình duyệt: {}", e) })),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RefundReq {
    team_id: String,
    actor_name: String,
}

async fn mark_refunded(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<RefundReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let mut info = None;
        if let Some(t) = guard.teams.iter_mut().find(|t| t.id == req.team_id) {
            let net = (t.deposit_paid - t.penalty_total).max(0);
            t.deposit_status = "REFUNDED".to_string();
            info = Some((t.code.clone(), format!("[{}] {}", t.short_tag, t.name), net));
        }
        if let Some((code, name, net)) = info {
            guard.deposit_logs.insert(
                0,
                DepositLog {
                    id: format!("dl-{}", chrono::Utc::now().timestamp_millis()),
                    team_id: req.team_id,
                    team_code: code,
                    team_name: name.clone(),
                    log_type: "REFUND".to_string(),
                    amount: net,
                    reason: "Hoàn cọc quyết toán cuối giải".to_string(),
                    created_by: req.actor_name.clone(),
                    created_at: chrono::Local::now().format("%H:%M").to_string(),
                },
            );
            push_audit(
                &mut guard,
                &req.actor_name,
                RoleTier::Admin,
                "QUYẾT TOÁN HOÀN CỌC",
                &name,
                &format!("Hoàn {}đ", net),
                None,
            );
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn export_deposits_csv(State(shared): State<Arc<SharedServerState>>) -> impl IntoResponse {
    let guard = shared.app.read().unwrap();
    let mut csv = String::from("\u{FEFF}Ma,Doi_Tuyen,Khoa_Lop,Bang,Coc_Da_Dong,Tien_Phat,Thuc_Hoan,Trang_Thai,IP_CheckIn\n");
    for t in &guard.teams {
        let net = (t.deposit_paid - t.penalty_total).max(0);
        csv.push_str(&format!(
            "{},\"{}\",\"{}\",{},{},{},{},{},{}\n",
            t.code,
            t.name,
            t.faculty,
            t.group,
            t.deposit_paid,
            t.penalty_total,
            net,
            t.deposit_status,
            t.checked_in_ip.as_deref().unwrap_or("")
        ));
    }
    (
        [
            ("Content-Type", "text/csv; charset=utf-8"),
            ("Content-Disposition", "attachment; filename=\"Quyet_Toan_Coc_PEC.csv\""),
        ],
        csv,
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DisputeCreateReq {
    match_id: String,
    team_name: String,
    category: String,
    description: String,
    reported_by: String,
}

async fn create_dispute(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<DisputeCreateReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let m_code = guard
            .matches
            .iter()
            .find(|m| m.id == req.match_id)
            .map(|m| m.code.clone())
            .unwrap_or_else(|| "N/A".to_string());
        guard.disputes.insert(
            0,
            Dispute {
                id: format!("disp-{}", chrono::Utc::now().timestamp_millis()),
                match_id: req.match_id,
                match_code: m_code,
                team_name: req.team_name,
                category: req.category,
                description: req.description,
                status: "OPEN".to_string(),
                reported_by: req.reported_by,
                reported_at: chrono::Local::now().format("%H:%M").to_string(),
                resolution: None,
                resolved_by: None,
            },
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DisputeResolveReq {
    resolution: String,
    resolved_by: String,
}

async fn resolve_dispute(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<DisputeResolveReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(d) = guard.disputes.iter_mut().find(|x| x.id == id) {
            d.status = "RESOLVED".to_string();
            d.resolution = Some(req.resolution);
            d.resolved_by = Some(req.resolved_by);
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn update_led(
    State(shared): State<Arc<SharedServerState>>,
    Json(led): Json<LedConfig>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        guard.led = led;
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn create_task(
    State(shared): State<Arc<SharedServerState>>,
    Json(mut task): Json<OpsTask>,
) -> Json<Value> {
    task.id = format!("t-{}", chrono::Utc::now().timestamp_millis());
    {
        let mut guard = shared.app.write().unwrap();
        guard.tasks.insert(0, task);
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
struct TaskStatusReq {
    status: String,
}

async fn update_task(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<TaskStatusReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(t) = guard.tasks.iter_mut().find(|x| x.id == id) {
            t.status = req.status;
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn delete_task(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        guard.tasks.retain(|x| x.id != id);
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn health_check() -> Json<Value> {
    Json(json!({
        "ok": true,
        "service": "pec-esports-ops",
        "storage": if is_turso_configured() { "TURSO_CLOUD_AND_SQLITE" } else { "SQLITE_LOCAL" },
        "tursoStatus": get_turso_status()
    }))
}

async fn export_backup_json(State(shared): State<Arc<SharedServerState>>) -> impl IntoResponse {
    let guard = shared.app.read().unwrap();
    let body = serde_json::to_string_pretty(&*guard).unwrap_or_else(|_| "{}".to_string());
    (
        [
            ("Content-Type", "application/json; charset=utf-8"),
            ("Content-Disposition", "attachment; filename=\"PEC_Esports_Backup.json\""),
        ],
        body,
    )
}

async fn import_backup_json(
    State(shared): State<Arc<SharedServerState>>,
    Json(imported): Json<AppState>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        *guard = imported;
        push_audit(
            &mut guard,
            "Admin",
            RoleTier::Admin,
            "KHÔI PHỤC BACKUP HYBRID",
            "pec_ops.db",
            "Nạp lại toàn bộ dữ liệu giải đấu từ file PEC_Esports_Backup.json.",
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "message": "Đã khôi phục toàn bộ dữ liệu giải đấu thành công!" }))
}

async fn manual_backup(State(shared): State<Arc<SharedServerState>>) -> Json<Value> {
    let stamp = create_sqlite_backup(&shared.db_path);
    if let Some(ref s) = stamp {
        let mut guard = shared.app.write().unwrap();
        guard.last_backup_at = Some(s.clone());
    }
    let (turso_status, accounts_count) = shared.persist_and_broadcast_await().await;
    let synced_ok = turso_status.starts_with("SAVED_OK") || turso_status == "LOCAL_SQLITE_ONLY";
    Json(json!({
        "ok": stamp.is_some() && synced_ok,
        "lastBackupAt": stamp,
        "storage": if is_turso_configured() { "TURSO_CLOUD_AND_SQLITE" } else { "SQLITE_LOCAL" },
        "tursoStatus": turso_status,
        "accountsCount": accounts_count,
        "syncedOk": synced_ok,
        "message": if is_turso_configured() {
            if synced_ok {
                format!("Sao lưu thành công lên Turso Cloud ({}) & SQLite — {} tài khoản đã được bảo vệ.", turso_status, accounts_count)
            } else {
                format!("Cảnh báo: Đồng bộ Turso Cloud thất bại ({}). Vui lòng kiểm tra kết nối!", turso_status)
            }
        } else {
            format!("Đã sao lưu SQLite cục bộ ({}) — {} tài khoản.", stamp.clone().unwrap_or_default(), accounts_count)
        }
    }))
}

/* ==================== DISCIPLINE SWITCHER (LIEN_QUAN / VALORANT / TFT) ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SwitchDisciplineReq {
    discipline: String,
    tournament_name: Option<String>,
}

async fn switch_discipline(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<SwitchDisciplineReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let d = req.discipline.to_uppercase();
        guard.config.discipline = d.clone();
        match d.as_str() {
            "VALORANT" => {
                guard.config.name = req
                    .tournament_name
                    .unwrap_or_else(|| "PEC VALORANT CUP".to_string());
                guard.config.main_players = 5;
                guard.config.sub_players = 2;
                guard.config.format = "DE".to_string();
                guard.config.default_bo = 3;
                guard.config.max_teams = guard.teams.len().max(2) as u32;
                if guard.valorant_veto.step_count == 0 {
                    guard.valorant_veto.best_of = 3;
                }
                guard.meta_stats = vec![
                    MetaStat { name: "Jett".into(), role: "Duelist".into(), picks: 16, bans: 0, win_rate: 58.2 },
                    MetaStat { name: "Omen".into(), role: "Controller".into(), picks: 18, bans: 0, win_rate: 61.5 },
                    MetaStat { name: "Sova".into(), role: "Initiator".into(), picks: 14, bans: 0, win_rate: 55.0 },
                    MetaStat { name: "Cypher".into(), role: "Sentinel".into(), picks: 13, bans: 0, win_rate: 59.4 },
                ];
                rebuild_matches_for_current_config(&mut guard);
            }
            "TFT" => {
                guard.config.name = req
                    .tournament_name
                    .unwrap_or_else(|| "PEC TFT OPEN".to_string());
                guard.config.main_players = 1;
                guard.config.sub_players = 0;
                guard.config.format = "TFT_CHECKMATE_20".to_string();
                guard.config.default_bo = 1;
                guard.config.max_teams = guard.tft.players.len().max(8) as u32;
                guard.meta_stats = vec![
                    MetaStat { name: "Học Viện".into(), role: "Tộc/Hệ".into(), picks: 21, bans: 0, win_rate: 64.0 },
                    MetaStat { name: "Chinh Phục".into(), role: "Tộc/Hệ".into(), picks: 18, bans: 0, win_rate: 58.5 },
                    MetaStat { name: "Phù Thủy".into(), role: "Tộc/Hệ".into(), picks: 15, bans: 0, win_rate: 52.0 },
                ];
                if guard.tft.lobbies.is_empty() {
                    rebuild_tft_lobbies_in_place(&mut guard);
                }
            }
            _ => {
                guard.config.name = req
                    .tournament_name
                    .unwrap_or_else(|| "LIÊN QUÂN SINH VIÊN".to_string());
                guard.config.main_players = 5;
                guard.config.sub_players = 2;
                guard.config.format = "DE".to_string();
                guard.config.default_bo = 3;
                guard.config.max_teams = guard.teams.len().max(2) as u32;
                rebuild_matches_for_current_config(&mut guard);
            }
        }
        let cfg_name = guard.config.name.clone();
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Admin,
            "CHUYỂN BỘ MÔN GIẢI ĐẤU",
            &d,
            &format!("Chuyển chế độ giải sang {} ({})", d, cfg_name),
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

/* ==================== VALORANT MAP VETO ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VetoInitReq {
    match_code: String,
    best_of: u32,
    team_a_name: String,
    team_b_name: String,
}

async fn valorant_veto_init(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<VetoInitReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        guard.valorant_veto = create_default_valorant_veto(
            &req.match_code,
            req.best_of,
            &req.team_a_name,
            &req.team_b_name,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VetoActionReq {
    map_name: String,
    action: String, // BAN | PICK | DECIDER | SET_SIDE
    side_pick: Option<String>, // ATTACK | DEFENSE
}

async fn valorant_veto_action(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<VetoActionReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let veto = &mut guard.valorant_veto;
        let actor = if veto.current_turn == "A" {
            veto.team_a_name.clone()
        } else {
            veto.team_b_name.clone()
        };

        if let Some(m) = veto.maps.iter_mut().find(|x| x.name == req.map_name) {
            if req.action == "SET_SIDE" {
                m.side_pick = req.side_pick;
            } else {
                veto.step_count += 1;
                m.order = Some(veto.step_count);
                m.acted_by = Some(actor);
                m.status = match req.action.as_str() {
                    "BAN" => "BANNED".to_string(),
                    "PICK" => "PICKED".to_string(),
                    _ => "DECIDER".to_string(),
                };
                if let Some(sp) = req.side_pick {
                    m.side_pick = Some(sp);
                }
                veto.current_turn = if veto.current_turn == "A" {
                    "B".to_string()
                } else {
                    "A".to_string()
                };
            }
        }

        // Auto-mark last remaining map as DECIDER if only 1 AVAILABLE map remains
        let avail_count = veto.maps.iter().filter(|m| m.status == "AVAILABLE").count();
        if avail_count == 1 {
            if let Some(last) = veto.maps.iter_mut().find(|m| m.status == "AVAILABLE") {
                veto.step_count += 1;
                last.status = "DECIDER".to_string();
                last.order = Some(veto.step_count);
                last.acted_by = Some("DECIDER".to_string());
            }
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

/* ==================== TFT RIOT ESPORTS SCORING, RESEED & CHECKMATE ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TftSubmitLobbyReq {
    lobby_id: String,
    placements: HashMap<String, u32>, // player_id -> rank 1..=8
}

async fn tft_submit_lobby(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<TftSubmitLobbyReq>,
) -> Json<Value> {
    // Validate unique ranks 1..=8
    let mut used = std::collections::HashSet::new();
    for (&_, &rank) in &req.placements {
        if !(1..=8).contains(&rank) || !used.insert(rank) {
            return Json(json!({
                "ok": false,
                "message": "Mỗi tuyển thủ trong Lobby phải có thứ hạng duy nhất từ 1 đến 8!"
            }));
        }
    }

    {
        let mut guard = shared.app.write().unwrap();
        let cm_enabled = guard.tft.checkmate_enabled;
        let cm_threshold = guard.tft.checkmate_threshold;

        if let Some(lobby) = guard.tft.lobbies.iter_mut().find(|l| l.id == req.lobby_id) {
            if lobby.submitted {
                return Json(json!({
                    "ok": false,
                    "message": "Lobby này đã chốt điểm rồi. Hãy bấm 'Xếp lại Lobby (Reseed)' cho ván tiếp theo."
                }));
            }
            lobby.submitted = true;
            lobby.placements = req.placements.clone();
        }

        for (pid, rank) in req.placements {
            let pts = 9u32.saturating_sub(rank); // 1st=8, 2nd=7, ..., 8th=1
            if let Some(p) = guard.tft.players.iter_mut().find(|x| x.id == pid) {
                let was_checkmate = cm_enabled && p.total_points >= cm_threshold;
                p.total_points += pts;
                p.placements.push(rank);
                if rank == 1 {
                    p.top1_count += 1;
                    if was_checkmate {
                        p.is_champion = true;
                    }
                }
                if rank <= 4 {
                    p.top4_count += 1;
                }
                if cm_enabled && p.total_points >= cm_threshold {
                    p.checkmate_eligible = true;
                }
            }
        }

        // Sort players by Champion -> Total Points -> Top 1 -> Top 4
        guard.tft.players.sort_by(|a, b| {
            b.is_champion
                .cmp(&a.is_champion)
                .then(b.total_points.cmp(&a.total_points))
                .then(b.top1_count.cmp(&a.top1_count))
                .then(b.top4_count.cmp(&a.top4_count))
        });

        push_audit(
            &mut guard,
            "BTC",
            RoleTier::Producer,
            "CHỐT ĐIỂM LOBBY TFT",
            &req.lobby_id,
            "Đã cộng điểm hạng 1→8 (8-7-6-5-4-3-2-1) và cập nhật BXH TFT.",
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "message": "Đã chốt điểm Lobby TFT thành công!" }))
}

async fn tft_reseed_lobbies(State(shared): State<Arc<SharedServerState>>) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        let next_round = guard.tft.current_round + 1;
        guard.tft.current_round = next_round;

        // Sort players by standings before Snake Draft reseeding
        guard.tft.players.sort_by(|a, b| {
            b.total_points
                .cmp(&a.total_points)
                .then(b.top1_count.cmp(&a.top1_count))
                .then(b.top4_count.cmp(&a.top4_count))
        });

        let lobby_count = ((guard.tft.players.len() + 7) / 8).max(1);
        let mut buckets: Vec<Vec<String>> = vec![Vec::new(); lobby_count];
        for (idx, p) in guard.tft.players.iter().enumerate() {
            let row = idx / lobby_count;
            let col = if row % 2 == 0 {
                idx % lobby_count
            } else {
                lobby_count - 1 - (idx % lobby_count)
            };
            buckets[col].push(p.id.clone());
        }

        guard.tft.lobbies = buckets
            .into_iter()
            .enumerate()
            .map(|(i, pids)| {
                let letter = (b'A' + i as u8) as char;
                TftLobby {
                    id: format!("tft-r{}-lobby-{}", next_round, letter.to_ascii_lowercase()),
                    name: format!("Ván {} · Lobby {}", next_round, letter),
                    round: next_round,
                    player_ids: pids,
                    submitted: false,
                    placements: HashMap::new(),
                }
            })
            .collect();

        push_audit(
            &mut guard,
            "BTC",
            RoleTier::Producer,
            "RESEED LOBBY TFT",
            &format!("Ván {}", next_round),
            "Tự động xếp lại Lobby 8 người theo Snake Draft từ tổng điểm hiện tại.",
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TftConfigReq {
    checkmate_enabled: Option<bool>,
    checkmate_threshold: Option<u32>,
    reset_all: Option<bool>,
}

async fn tft_config_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<TftConfigReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        if req.reset_all.unwrap_or(false) {
            guard.tft = create_default_tft_state();
        }
        if let Some(en) = req.checkmate_enabled {
            guard.tft.checkmate_enabled = en;
        }
        if let Some(th) = req.checkmate_threshold {
            guard.tft.checkmate_threshold = th;
        }
        let en = guard.tft.checkmate_enabled;
        let th = guard.tft.checkmate_threshold;
        for p in &mut guard.tft.players {
            p.checkmate_eligible = en && p.total_points >= th;
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

/* ==================== GOOGLE FORM FACTORY (APPS SCRIPT WEB APP) ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleFormConfigReq {
    webhook_url: String,
    faculties: Option<Vec<String>>,
}

async fn save_google_form_config(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<GoogleFormConfigReq>,
) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        guard.google_form.webhook_url = req.webhook_url.trim().to_string();
        if let Some(facs) = req.faculties {
            guard.google_form.faculties = facs;
        }
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "message": "Đã lưu cấu hình Google Form Factory!" }))
}

async fn create_google_form_via_factory(
    State(shared): State<Arc<SharedServerState>>,
) -> Json<Value> {
    let (webhook_url, payload) = {
        let guard = shared.app.read().unwrap();
        let url = guard.google_form.webhook_url.trim().to_string();
        let body = json!({
            "tournamentName": guard.config.name,
            "discipline": guard.config.discipline,
            "mainPlayers": guard.config.main_players,
            "subPlayers": guard.config.sub_players,
            "depositPerTeam": guard.config.deposit_per_team,
            "faculties": guard.google_form.faculties,
        });
        (url, body)
    };

    if webhook_url.is_empty() || !webhook_url.starts_with("https://script.google.com/") {
        return Json(json!({
            "ok": false,
            "message": "Chưa cấu hình Link Apps Script Web App hợp lệ (bắt đầu bằng https://script.google.com/...)."
        }));
    }

    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
    {
        Ok(c) => c,
        Err(e) => return Json(json!({ "ok": false, "message": format!("Lỗi HTTP client: {}", e) })),
    };

    let resp = match client.post(&webhook_url).json(&payload).send().await {
        Ok(r) => r,
        Err(e) => {
            return Json(json!({
                "ok": false,
                "message": format!("Không kết nối được tới Google Apps Script: {}", e)
            }))
        }
    };

    let text = resp.text().await.unwrap_or_default();
    let parsed: Result<Value, _> = serde_json::from_str(&text);
    match parsed {
        Ok(v) if v.get("ok").and_then(|x| x.as_bool()).unwrap_or(false) => {
            let form_url = v.get("formUrl").and_then(|x| x.as_str()).map(|s| s.to_string());
            let edit_url = v.get("editUrl").and_then(|x| x.as_str()).map(|s| s.to_string());
            let sheet_csv_url = v
                .get("sheetCsvUrl")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string());
            let stamp = chrono::Local::now().format("%H:%M %d/%m/%Y").to_string();

            {
                let mut guard = shared.app.write().unwrap();
                guard.google_form.last_form_url = form_url.clone();
                guard.google_form.last_edit_url = edit_url.clone();
                guard.google_form.last_sheet_csv_url = sheet_csv_url.clone();
                guard.google_form.last_created_at = Some(stamp.clone());
                let tname = guard.config.name.clone();
                push_audit(
                    &mut guard,
                    "BTC",
                    RoleTier::Admin,
                    "TẠO GOOGLE FORM TỰ ĐỘNG",
                    &tname,
                    "Tạo Google Form chuẩn + liên kết Google Sheet CSV tự động thành công.",
                    None,
                );
            }
            shared.persist_and_broadcast();
            Json(json!({
                "ok": true,
                "formUrl": form_url,
                "editUrl": edit_url,
                "sheetCsvUrl": sheet_csv_url,
                "message": "Đã tạo Google Form chuẩn & liên kết Google Sheet tự động thành công!"
            }))
        }
        _ => Json(json!({
            "ok": false,
            "message": "Google Apps Script trả về dữ liệu không hợp lệ. Hãy chắc chắn bạn đã Deploy Web App với quyền truy cập 'Anyone' (Bất kỳ ai)."
        })),
    }
}

/* ==================== WEBSOCKET REALTIME ==================== */
async fn ws_handler(
    ws: WebSocketUpgrade,
    State(shared): State<Arc<SharedServerState>>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_ws(socket, shared))
}

async fn handle_ws(socket: WebSocket, shared: Arc<SharedServerState>) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx = shared.tx.subscribe();

    // Send initial snapshot immediately (PublicAppState strips password hashes!)
    let initial_json = shared
        .app
        .read()
        .ok()
        .and_then(|guard| serde_json::to_string(&PublicAppState::from(&*guard)).ok());
    if let Some(json_str) = initial_json {
        let _ = sender.send(Message::Text(json_str.into())).await;
    }

    let send_task = tokio::spawn(async move {
        while let Ok(msg) = rx.recv().await {
            if sender.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(_)) = receiver.next().await {}
    send_task.abort();
}

async fn swiss_next_round_handler(State(shared): State<Arc<SharedServerState>>) -> Json<Value> {
    let added = {
        let mut guard = shared.app.write().unwrap();
        let bo = guard.config.default_bo;
        let w_target = guard
            .config
            .ruleset_config
            .as_ref()
            .and_then(|v| v.get("swissWinsToQualify"))
            .and_then(|v| v.as_u64())
            .unwrap_or(3) as u32;
        let l_target = guard
            .config
            .ruleset_config
            .as_ref()
            .and_then(|v| v.get("swissLossesToEliminate"))
            .and_then(|v| v.as_u64())
            .unwrap_or(3) as u32;
        let decider_bo = guard
            .config
            .ruleset_config
            .as_ref()
            .and_then(|v| v.get("swissDeciderBo"))
            .and_then(|v| v.as_u64())
            .unwrap_or(5) as u32;

        // Track current W-L per team to auto-elevate decider matches to BO5
        let mut wl: HashMap<String, (u32, u32)> = HashMap::new();
        for m in &guard.matches {
            if m.bracket_side == "SWISS" && m.status == "COMPLETED" {
                if let (Some(a), Some(b)) = (&m.team_a_id, &m.team_b_id) {
                    let a_won = m.winner_id.as_deref() == Some(a.as_str()) || m.score_a > m.score_b;
                    let ea = wl.entry(a.clone()).or_insert((0, 0));
                    if a_won { ea.0 += 1; } else { ea.1 += 1; }
                    let eb = wl.entry(b.clone()).or_insert((0, 0));
                    if a_won { eb.1 += 1; } else { eb.0 += 1; }
                }
            }
        }

        let mut new_matches = generate_next_swiss_round(&guard.teams, &guard.matches, bo);
        for m in &mut new_matches {
            let (wa, la) = m.team_a_id.as_ref().and_then(|id| wl.get(id)).copied().unwrap_or((0, 0));
            let (wb, lb) = m.team_b_id.as_ref().and_then(|id| wl.get(id)).copied().unwrap_or((0, 0));
            if wa >= w_target.saturating_sub(1)
                || la >= l_target.saturating_sub(1)
                || wb >= w_target.saturating_sub(1)
                || lb >= l_target.saturating_sub(1)
            {
                m.best_of = bo.max(decider_bo);
            }
        }

        let cnt = new_matches.len();
        if cnt > 0 {
            let next_r = new_matches[0].round;
            guard.matches.extend(new_matches);
            push_audit(
                &mut guard,
                "BTC",
                RoleTier::Producer,
                "SINH VÒNG SWISS TIẾP THEO",
                &format!("Vòng {}", next_r),
                &format!("Ghép {} cặp đấu cùng hiệu số không lặp đối thủ (tự nâng BO{} trận quyết định).", cnt, decider_bo),
                None,
            );
        }
        cnt
    };
    shared.persist_and_broadcast();
    Json(json!({
        "ok": added > 0,
        "added": added,
        "message": if added > 0 {
            format!("Đã sinh {} cặp đấu cho vòng Swiss tiếp theo!", added)
        } else {
            "Tất cả đội đã phân định kết quả hoặc chưa đủ đội ghép cặp."
                .to_string()
        }
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateIncidentReq {
    match_id: String,
    match_code: String,
    incident_type: String,
    detail: String,
    actor_name: Option<String>,
}

async fn create_incident_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<CreateIncidentReq>,
) -> Json<Value> {
    let ts = chrono::Local::now().format("%H:%M:%S %d/%m").to_string();
    let id = format!("inc-{}", rand::thread_rng().gen_range(100000..999999));
    let actor = req.actor_name.unwrap_or_else(|| "Trọng tài".to_string());
    {
        let mut guard = shared.app.write().unwrap();
        let entry = IncidentLog {
            id: id.clone(),
            match_id: req.match_id.clone(),
            match_code: req.match_code.clone(),
            incident_type: req.incident_type.clone(),
            detail: req.detail.clone(),
            actor_name: actor.clone(),
            timestamp: ts.clone(),
        };
        guard.incident_logs.insert(0, entry);
        push_audit(
            &mut guard,
            &actor,
            RoleTier::Leader,
            &format!("SỰ CỐ TRẬN ({})", req.incident_type),
            &req.match_code,
            &req.detail,
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "id": id, "timestamp": ts }))
}

/* ==================== TEAM CRUD (LIEN_QUAN / VALORANT) & TFT PLAYER CRUD ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlayerInput {
    id: Option<String>,
    name: String,
    student_id: Option<String>,
    ign: Option<String>,
    uid: Option<String>,
    role: Option<String>,
    checked_in: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TeamUpsertReq {
    name: String,
    short_tag: String,
    faculty: Option<String>,
    group: Option<String>,
    seed: Option<u32>,
    captain_name: Option<String>,
    captain_phone: Option<String>,
    deposit_status: Option<String>,
    checked_in: Option<bool>,
    roster: Option<Vec<PlayerInput>>,
    rebuild_bracket: Option<bool>,
    sync_max_teams: Option<bool>,
}

async fn create_team_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<TeamUpsertReq>,
) -> Json<Value> {
    let name = req.name.trim().to_string();
    let short_tag = req.short_tag.trim().to_uppercase();
    if name.is_empty() || short_tag.is_empty() {
        return Json(json!({ "ok": false, "message": "Tên đội và Tag ngắn không được để trống." }));
    }

    let created_id = {
        let mut guard = shared.app.write().unwrap();
        let idx = guard.teams.len() + 1;
        let id = format!("team-{}", rand::thread_rng().gen_range(100000..999999));
        let code = format!("T{:02}", idx);
        let qr_token = format!("PEC-QR-{}-{}", code, rand::thread_rng().gen_range(100000..999999));
        let qr_sig = sign_qr_token(&qr_token);
        let valid_groups: Vec<String> = (0..guard.config.group_count.clamp(1, 8))
            .map(|i| ((b'A' + i as u8) as char).to_string())
            .collect();
        let group = req
            .group
            .filter(|g| valid_groups.contains(g))
            .unwrap_or_else(|| valid_groups[(idx - 1) % valid_groups.len()].clone());
        let seed = req.seed.unwrap_or(idx as u32);
        let deposit_req = guard.config.deposit_per_team;
        let dep_status = req.deposit_status.unwrap_or_else(|| "UNPAID".to_string());
        let deposit_paid = if dep_status == "PAID" { deposit_req } else { 0 };
        let roster: Vec<Player> = match req.roster {
            Some(list) if !list.is_empty() => list
                .into_iter()
                .enumerate()
                .map(|(i, p)| Player {
                    id: p.id.unwrap_or_else(|| format!("{}-p{}", id, i + 1)),
                    name: p.name,
                    student_id: p.student_id.unwrap_or_default(),
                    ign: p.ign.unwrap_or_default(),
                    uid: p.uid.unwrap_or_default(),
                    role: p.role.unwrap_or_else(|| if i < 5 { "MAIN".to_string() } else { "SUB".to_string() }),
                    checked_in: p.checked_in.unwrap_or(false),
                })
                .collect(),
            _ => (1..=guard.config.main_players.clamp(1, 5))
                .map(|i| Player {
                    id: format!("{}-p{}", id, i),
                    name: format!("Thành viên {}", i),
                    student_id: String::new(),
                    ign: format!("{}_P{}", short_tag, i),
                    uid: String::new(),
                    role: "MAIN".to_string(),
                    checked_in: false,
                })
                .collect(),
        };

        let team = Team {
            id: id.clone(),
            code,
            name: name.clone(),
            short_tag: short_tag.clone(),
            faculty: req.faculty.unwrap_or_else(|| "Chưa phân khoa".to_string()),
            group,
            seed,
            captain_name: req.captain_name.unwrap_or_else(|| "Đội trưởng".to_string()),
            captain_phone: req.captain_phone.unwrap_or_default(),
            qr_token,
            qr_sig,
            checked_in: req.checked_in.unwrap_or(false),
            checked_in_at: None,
            checked_in_by: None,
            checked_in_ip: None,
            checked_in_ip_status: None,
            seat_id: None,
            deposit_paid,
            deposit_required: deposit_req,
            penalty_total: 0,
            deposit_status: dep_status,
            wins: 0,
            losses: 0,
            points: 0,
            roster,
        };
        guard.teams.push(team);
        if req.sync_max_teams.unwrap_or(true) {
            guard.config.max_teams = guard.teams.len() as u32;
        }
        if req.rebuild_bracket.unwrap_or(true) && !guard.config.discipline.eq_ignore_ascii_case("TFT") {
            rebuild_matches_for_current_config(&mut guard);
        }
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "THÊM ĐỘI TUYỂN",
            &short_tag,
            &format!("Đã thêm đội [{}] {}", short_tag, name),
            None,
        );
        id
    };

    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "id": created_id }))
}

async fn update_team_handler(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<TeamUpsertReq>,
) -> Json<Value> {
    let mut found = false;
    {
        let mut guard = shared.app.write().unwrap();
        let dep_req = guard.config.deposit_per_team;
        let team_name = req.name.trim().to_string();
        let short_tag = req.short_tag.trim().to_uppercase();
        if let Some(t) = guard.teams.iter_mut().find(|x| x.id == id) {
            found = true;
            if !team_name.is_empty() {
                t.name = team_name.clone();
            }
            if !short_tag.is_empty() {
                t.short_tag = short_tag.clone();
            }
            if let Some(fac) = req.faculty {
                t.faculty = fac;
            }
            if let Some(grp) = req.group {
                t.group = grp;
            }
            if let Some(seed) = req.seed {
                t.seed = seed;
            }
            if let Some(cap) = req.captain_name {
                t.captain_name = cap;
            }
            if let Some(phone) = req.captain_phone {
                t.captain_phone = phone;
            }
            if let Some(ci) = req.checked_in {
                t.checked_in = ci;
            }
            if let Some(ds) = req.deposit_status {
                t.deposit_status = ds.clone();
                if ds == "PAID" && t.deposit_paid < dep_req {
                    t.deposit_paid = dep_req;
                } else if ds == "UNPAID" {
                    t.deposit_paid = 0;
                }
            }
            if let Some(list) = req.roster {
                t.roster = list
                    .into_iter()
                    .enumerate()
                    .map(|(i, p)| Player {
                        id: p.id.unwrap_or_else(|| format!("{}-p{}", id, i + 1)),
                        name: p.name,
                        student_id: p.student_id.unwrap_or_default(),
                        ign: p.ign.unwrap_or_default(),
                        uid: p.uid.unwrap_or_default(),
                        role: p.role.unwrap_or_else(|| if i < 5 { "MAIN".to_string() } else { "SUB".to_string() }),
                        checked_in: p.checked_in.unwrap_or(false),
                    })
                    .collect();
            }
        }
        if found {
            if req.rebuild_bracket.unwrap_or(false) && !guard.config.discipline.eq_ignore_ascii_case("TFT") {
                rebuild_matches_for_current_config(&mut guard);
            }
            push_audit(
                &mut guard,
                "Admin/Producer",
                RoleTier::Producer,
                "CẬP NHẬT ĐỘI TUYỂN",
                &short_tag,
                &format!("Đã chỉnh sửa đội [{}] {}", short_tag, team_name),
                None,
            );
        }
    }
    if !found {
        return Json(json!({ "ok": false, "message": "Không tìm thấy đội tuyển." }));
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn delete_team_handler(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
) -> Json<Value> {
    let mut removed_name = String::new();
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(pos) = guard.teams.iter().position(|t| t.id == id) {
            let t = guard.teams.remove(pos);
            removed_name = format!("[{}] {}", t.short_tag, t.name);
            for s in &mut guard.seats {
                if s.team_id.as_deref() == Some(id.as_str()) {
                    s.team_id = None;
                    s.status = "EMPTY".to_string();
                }
            }
            guard.config.max_teams = guard.teams.len().max(2) as u32;
            if !guard.config.discipline.eq_ignore_ascii_case("TFT") {
                rebuild_matches_for_current_config(&mut guard);
            }
            push_audit(
                &mut guard,
                "Admin/Producer",
                RoleTier::Producer,
                "XÓA ĐỘI TUYỂN",
                &removed_name,
                "Đã xóa đội tuyển, giải phóng ghế ngồi và cập nhật nhánh đấu",
                None,
            );
        }
    }
    if removed_name.is_empty() {
        return Json(json!({ "ok": false, "message": "Không tìm thấy đội tuyển cần xóa." }));
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncCountReq {
    target_count: Option<u32>,
    mode: String, // "SYNC_EXACT" | "ADOPT_ACTUAL"
}

async fn sync_teams_count_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<SyncCountReq>,
) -> Json<Value> {
    let final_count = {
        let mut guard = shared.app.write().unwrap();
        let mode = req.mode.to_uppercase();
        if mode == "ADOPT_ACTUAL" {
            let n = guard.teams.len().max(2) as u32;
            guard.config.max_teams = n;
            let g = guard.config.group_count.clamp(1, 8);
            guard.config.teams_per_group = ((n as f64) / (g as f64)).ceil().max(1.0) as u32;
        } else {
            let target = req.target_count.unwrap_or(guard.config.max_teams) as usize;
            sync_teams_to_target(&mut guard, target);
        }
        rebuild_matches_for_current_config(&mut guard);
        let n = guard.teams.len();
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "ĐỒNG BỘ SỐ ĐỘI",
            &format!("{} đội", n),
            &format!("Chế độ {} -> khớp Thiết lập & Vận hành ({} đội)", mode, n),
            None,
        );
        n
    };
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "teamCount": final_count }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TftPlayerUpsertReq {
    name: String,
    riot_id: String,
    student_id: Option<String>,
    faculty: Option<String>,
}

async fn create_tft_player_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<TftPlayerUpsertReq>,
) -> Json<Value> {
    let name = req.name.trim().to_string();
    let riot_id = req.riot_id.trim().to_string();
    if name.is_empty() || riot_id.is_empty() {
        return Json(json!({ "ok": false, "message": "Tên tuyển thủ và Riot ID không được để trống." }));
    }
    let id = format!("tft-p-{}", rand::thread_rng().gen_range(100000..999999));
    {
        let mut guard = shared.app.write().unwrap();
        guard.tft.players.push(TftPlayer {
            id: id.clone(),
            name: name.clone(),
            student_id: req.student_id.unwrap_or_default(),
            riot_id: riot_id.clone(),
            faculty: req.faculty.unwrap_or_else(|| "Phenikaa TFT".to_string()),
            total_points: 0,
            top1_count: 0,
            top4_count: 0,
            placements: Vec::new(),
            checkmate_eligible: false,
            is_champion: false,
        });
        if guard.config.discipline.eq_ignore_ascii_case("TFT") {
            guard.config.max_teams = guard.tft.players.len() as u32;
        }
        rebuild_tft_lobbies_in_place(&mut guard);
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "THÊM KỲ THỦ TFT",
            &riot_id,
            &format!("Đã thêm kỳ thủ {} ({})", name, riot_id),
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "id": id }))
}

async fn update_tft_player_handler(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
    Json(req): Json<TftPlayerUpsertReq>,
) -> Json<Value> {
    let mut found = false;
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(p) = guard.tft.players.iter_mut().find(|x| x.id == id) {
            found = true;
            if !req.name.trim().is_empty() {
                p.name = req.name.trim().to_string();
            }
            if !req.riot_id.trim().is_empty() {
                p.riot_id = req.riot_id.trim().to_string();
            }
            if let Some(sid) = req.student_id {
                p.student_id = sid;
            }
            if let Some(fac) = req.faculty {
                p.faculty = fac;
            }
        }
    }
    if !found {
        return Json(json!({ "ok": false, "message": "Không tìm thấy kỳ thủ TFT." }));
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn delete_tft_player_handler(
    State(shared): State<Arc<SharedServerState>>,
    Path(id): Path<String>,
) -> Json<Value> {
    let mut removed = false;
    {
        let mut guard = shared.app.write().unwrap();
        if let Some(pos) = guard.tft.players.iter().position(|p| p.id == id) {
            let p = guard.tft.players.remove(pos);
            removed = true;
            if guard.config.discipline.eq_ignore_ascii_case("TFT") {
                guard.config.max_teams = guard.tft.players.len().max(8) as u32;
            }
            rebuild_tft_lobbies_in_place(&mut guard);
            push_audit(
                &mut guard,
                "Admin/Producer",
                RoleTier::Producer,
                "XÓA KỲ THỦ TFT",
                &p.riot_id,
                &format!("Đã xóa kỳ thủ {} và chia lại Lobby TFT", p.name),
                None,
            );
        }
    }
    if !removed {
        return Json(json!({ "ok": false, "message": "Không tìm thấy kỳ thủ TFT cần xóa." }));
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

async fn sync_tft_players_count_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<SyncCountReq>,
) -> Json<Value> {
    let final_count = {
        let mut guard = shared.app.write().unwrap();
        let mode = req.mode.to_uppercase();
        if mode == "ADOPT_ACTUAL" {
            guard.config.max_teams = guard.tft.players.len().max(8) as u32;
            rebuild_tft_lobbies_in_place(&mut guard);
        } else {
            let target = req.target_count.unwrap_or(guard.config.max_teams) as usize;
            sync_tft_players_to_target(&mut guard, target);
        }
        let n = guard.tft.players.len();
        let lobby_n = guard.tft.lobbies.len();
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "ĐỒNG BỘ KỲ THỦ TFT",
            &format!("{} kỳ thủ", n),
            &format!("Chế độ {} -> đồng bộ {} kỳ thủ & chia lại {} Lobby", mode, n, lobby_n),
            None,
        );
        n
    };
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "playerCount": final_count }))
}

/* ==================== STAGE 2 TRANSITION: GROUP STAGE -> PLAYOFFS & TFT TOP 8 FINALS ==================== */
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdvancePlayoffsReq {
    team_ids: Vec<String>,
    playoff_format: Option<String>, // "DE" | "SE" | "PAGE_DE"
    default_bo: Option<u32>,
    final_bo: Option<u32>,
}

async fn advance_playoffs_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<AdvancePlayoffsReq>,
) -> Json<Value> {
    if req.team_ids.len() < 2 {
        return Json(json!({
            "ok": false,
            "message": "Cần ít nhất 2 đội đủ điều kiện để khởi tạo nhánh Playoffs."
        }));
    }

    let (po_count, po_fmt) = {
        let mut guard = shared.app.write().unwrap();
        let fmt = req
            .playoff_format
            .unwrap_or_else(|| "DE".to_string())
            .to_uppercase();
        let bo = req.default_bo.unwrap_or(guard.config.default_bo.max(3));
        let final_bo = req.final_bo.unwrap_or(if guard.config.discipline.eq_ignore_ascii_case("LIEN_QUAN") { 7 } else { 5 });

        // Preserve 100% of Stage 1 matches; replace only PLAYOFFS matches
        guard.matches.retain(|m| m.group != "PLAYOFFS");
        let po_matches = build_playoff_matches(&req.team_ids, &fmt, bo, final_bo);
        let added = po_matches.len();
        guard.matches.extend(po_matches);

        // Focus LED / OBS bracket view on PLAYOFFS automatically
        guard.led.active_bracket_group = "PLAYOFFS".to_string();

        let disc = guard.config.discipline.clone();
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "CHUYỂN SANG PLAYOFFS",
            &format!("{} ({} đội)", fmt, req.team_ids.len()),
            &format!(
                "Chốt Vòng bảng {} -> khởi tạo {} trận Playoffs ({}, BO{} / CK BO{}), giữ nguyên lịch sử Vòng bảng",
                disc, added, fmt, bo, final_bo
            ),
            None,
        );
        (added, fmt)
    };

    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "playoffMatches": po_count, "playoffFormat": po_fmt }))
}

async fn update_theme_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(mut req): Json<CustomThemeConfig>,
) -> Json<Value> {
    // Clamp numeric values & sanitize URLs safely
    req.wallpaper_opacity = req.wallpaper_opacity.min(75);
    req.obs_card_opacity = req.obs_card_opacity.clamp(35, 100);
    if req.logo_url.trim().is_empty() {
        req.logo_url = "/pec-logo.png".to_string();
    }
    if req.logo_url.len() > 450_000 || req.wallpaper_url.len() > 650_000 {
        return Json(json!({
            "ok": false,
            "message": "Ảnh Logo hoặc Wallpaper quá lớn (vượt giới hạn nén). Hãy chọn ảnh nhỏ hơn."
        }));
    }

    let preset = req.preset_id.clone();
    let enabled = req.enabled;
    {
        let mut guard = shared.app.write().unwrap();
        guard.custom_theme = req.clone();
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "CẬP NHẬT GIAO DIỆN CUSTOM",
            &preset,
            &format!(
                "Chế độ Custom: {} · Accent {} · LED {}",
                if enabled { "BẬT" } else { "TỰ ĐỘNG THEO GAME" },
                req.accent_primary,
                req.led_bg_style
            ),
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "customTheme": req }))
}

async fn reset_theme_handler(State(shared): State<Arc<SharedServerState>>) -> Json<Value> {
    let def = CustomThemeConfig::default();
    {
        let mut guard = shared.app.write().unwrap();
        guard.custom_theme = def.clone();
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "ĐẶT LẠI GIAO DIỆN MẶC ĐỊNH",
            "AUTO_DISCIPLINE",
            "Đã khôi phục giao diện & thương hiệu về mặc định PEC",
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "customTheme": def }))
}

async fn reset_playoffs_handler(State(shared): State<Arc<SharedServerState>>) -> Json<Value> {
    {
        let mut guard = shared.app.write().unwrap();
        guard.matches.retain(|m| m.group != "PLAYOFFS");
        if guard.led.active_bracket_group == "PLAYOFFS" {
            guard.led.active_bracket_group = "A".to_string();
        }
        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "ĐẶT LẠI PLAYOFFS",
            "PLAYOFFS",
            "Đã xóa nhánh Playoffs hiện tại (giữ nguyên toàn bộ kết quả Vòng bảng)",
            None,
        );
    }
    shared.persist_and_broadcast();
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TftAdvanceFinalsReq {
    player_ids: Vec<String>,
    reset_points: Option<bool>,
    checkmate_threshold: Option<u32>,
}

async fn tft_advance_finals_handler(
    State(shared): State<Arc<SharedServerState>>,
    Json(req): Json<TftAdvanceFinalsReq>,
) -> Json<Value> {
    if req.player_ids.is_empty() {
        return Json(json!({ "ok": false, "message": "Chưa chọn danh sách kỳ thủ vào Chung kết." }));
    }
    let final_count = {
        let mut guard = shared.app.write().unwrap();
        let reset_pts = req.reset_points.unwrap_or(true);
        let threshold = req.checkmate_threshold.unwrap_or(20).clamp(10, 40);

        let mut finalists: Vec<TftPlayer> = Vec::new();
        for pid in req.player_ids.iter().take(8) {
            if let Some(mut p) = guard.tft.players.iter().find(|x| &x.id == pid).cloned() {
                if reset_pts {
                    p.total_points = 0;
                    p.top1_count = 0;
                    p.top4_count = 0;
                    p.placements.clear();
                    p.checkmate_eligible = false;
                    p.is_champion = false;
                } else {
                    p.checkmate_eligible = p.total_points >= threshold;
                }
                finalists.push(p);
            }
        }
        if finalists.is_empty() {
            return Json(json!({ "ok": false, "message": "Không tìm thấy kỳ thủ hợp lệ." }));
        }

        let ids: Vec<String> = finalists.iter().map(|p| p.id.clone()).collect();
        let n = finalists.len();
        guard.tft.players = finalists;
        guard.tft.checkmate_enabled = true;
        guard.tft.checkmate_threshold = threshold;
        guard.tft.current_round = if reset_pts { 1 } else { guard.tft.current_round + 1 };
        let r = guard.tft.current_round;
        guard.tft.lobbies = vec![TftLobby {
            id: format!("tft-finals-r{}-a", r),
            name: format!("CHUNG KẾT TOP {} · Ván {}", n, r),
            round: r,
            player_ids: ids,
            submitted: false,
            placements: HashMap::new(),
        }];
        guard.config.format = "TFT_CHECKMATE_20".to_string();
        guard.config.max_teams = n as u32;

        push_audit(
            &mut guard,
            "Admin/Producer",
            RoleTier::Producer,
            "CHUYỂN CHUNG KẾT TFT",
            &format!("Top {} · Checkmate {}đ", n, threshold),
            &format!(
                "Chốt Top {} vào Lobby Chung kết Checkmate {}đ (reset_points={})",
                n, threshold, reset_pts
            ),
            None,
        );
        n
    };

    shared.persist_and_broadcast();
    Json(json!({ "ok": true, "finalistCount": final_count }))
}

/// P0 Security Middleware: Enforces Bearer Session Token & RBAC tier on all protected API routes.
async fn require_auth_middleware(
    State(shared): State<Arc<SharedServerState>>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path().to_string();
    let bearer = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer ").or_else(|| s.strip_prefix("bearer ")))
        .map(|s| s.trim().to_string());

    let query_token = req.uri().query().and_then(|q| {
        q.split('&').find_map(|pair| {
            let mut it = pair.splitn(2, '=');
            if it.next() == Some("token") {
                it.next().map(|v| v.to_string())
            } else {
                None
            }
        })
    });

    let token = match bearer.or(query_token) {
        Some(t) if !t.is_empty() => t,
        _ => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(json!({
                    "ok": false,
                    "message": "Chưa đăng nhập hoặc thiếu Bearer Token xác thực."
                })),
            )
                .into_response();
        }
    };

    let account_id = {
        let sessions = shared.sessions.read().unwrap();
        sessions.get(&token).cloned()
    };

    let auth_ctx = match account_id {
        Some(aid) => {
            let guard = shared.app.read().unwrap();
            guard
                .accounts
                .iter()
                .find(|a| a.id == aid && a.active)
                .map(|a| AuthContext {
                    account_id: a.id.clone(),
                    username: a.username.clone(),
                    name: a.name.clone(),
                    tier: a.tier.clone(),
                    assigned_groups: a.assigned_groups.clone(),
                })
        }
        None => None,
    };

    let auth_ctx = match auth_ctx {
        Some(ctx) => ctx,
        None => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(json!({
                    "ok": false,
                    "message": "Phiên đăng nhập đã hết hạn hoặc tài khoản bị khóa."
                })),
            )
                .into_response();
        }
    };
    let tier = auth_ctx.tier.clone();

    // Admin-only routes
    let admin_only = path.starts_with("/api/accounts")
        || path.starts_with("/api/network/")
        || path.starts_with("/api/backup")
        || path.starts_with("/api/auth/recovery/");
    if admin_only && tier != RoleTier::Admin {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({
                "ok": false,
                "message": "Chỉ System Admin (Cấp 1) mới có quyền thực hiện thao tác này."
            })),
        )
            .into_response();
    }

    // Admin or Producer routes
    let producer_or_admin = path.starts_with("/api/tournament/")
        || path.starts_with("/api/theme")
        || path.starts_with("/api/teams")
        || path.starts_with("/api/tft/players")
        || path.starts_with("/api/tft/advance-finals")
        || path.starts_with("/api/bracket/advance-playoffs")
        || path.starts_with("/api/bracket/playoffs")
        || path.starts_with("/api/import")
        || path.starts_with("/api/draw/")
        || path.starts_with("/api/deposits/")
        || path.starts_with("/api/google-form/");
    if producer_or_admin && tier == RoleTier::Leader {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({
                "ok": false,
                "message": "Cần quyền Producer (Cấp 2) hoặc System Admin (Cấp 1)."
            })),
        )
            .into_response();
    }

    let mut req = req;
    req.extensions_mut().insert(auth_ctx);
    next.run(req).await
}

async fn public_rate_limit_middleware(
    State(shared): State<Arc<SharedServerState>>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path();
    let is_limited = path == "/api/checkin/confirm" || path == "/api/auth/forgot";
    if is_limited {
        let ip = req
            .headers()
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .unwrap_or("local")
            .trim()
            .to_string();
        if !shared.check_rate_limit(&format!("pub:{}:{}", path, ip), 60) {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({
                    "ok": false,
                    "code": "RATE_LIMITED",
                    "message": "Quá nhiều yêu cầu trong 1 phút. Vui lòng chờ giây lát để chống spam."
                })),
            )
                .into_response();
        }
    }
    next.run(req).await
}

pub fn build_router(shared: Arc<SharedServerState>, dist_dir: Option<PathBuf>) -> Router {
    let public_api = Router::new()
        .route("/api/health", get(health_check))
        .route("/api/state", get(get_state))
        .route("/api/auth/login", post(login_handler))
        .route("/api/auth/me", get(session_me))
        .route("/api/auth/logout", post(logout_handler))
        .route("/api/auth/forgot", post(forgot_password_handler))
        .route("/api/checkin/lookup", get(qr_checkin_lookup))
        .route("/api/checkin/confirm", post(qr_checkin_confirm))
        .route("/ws", get(ws_handler))
        .layer(middleware::from_fn_with_state(
            shared.clone(),
            public_rate_limit_middleware,
        ));

    let protected_api = Router::new()
        .route("/api/auth/recovery/{id}/reset", post(resolve_recovery_handler))
        .route("/api/network/refresh", post(refresh_network))
        .route("/api/network/whitelist", post(update_whitelist))
        .route("/api/network/tunnel", post(toggle_tunnel))
        .route("/api/accounts", post(create_account))
        .route("/api/accounts/{id}", put(update_account).delete(delete_account))
        .route("/api/tournament/setup", post(setup_tournament))
        .route("/api/tournament/switch-discipline", post(switch_discipline))
        .route("/api/theme", post(update_theme_handler))
        .route("/api/theme/reset", post(reset_theme_handler))
        .route("/api/teams", post(create_team_handler))
        .route("/api/teams/sync-count", post(sync_teams_count_handler))
        .route("/api/teams/{id}", put(update_team_handler).delete(delete_team_handler))
        .route("/api/tft/players", post(create_tft_player_handler))
        .route("/api/tft/players/sync-count", post(sync_tft_players_count_handler))
        .route("/api/tft/players/{id}", put(update_tft_player_handler).delete(delete_tft_player_handler))
        .route("/api/tft/advance-finals", post(tft_advance_finals_handler))
        .route("/api/google-form/config", post(save_google_form_config))
        .route("/api/google-form/create", post(create_google_form_via_factory))
        .route("/api/import", post(import_teams_handler))
        .route("/api/draw/smart", post(smart_draw_handler))
        .route("/api/draw/assign", post(manual_assign_group))
        .route("/api/valorant/veto/init", post(valorant_veto_init))
        .route("/api/valorant/veto/action", post(valorant_veto_action))
        .route("/api/tft/submit-lobby", post(tft_submit_lobby))
        .route("/api/tft/reseed", post(tft_reseed_lobbies))
        .route("/api/tft/config", post(tft_config_handler))
        .route("/api/seats/{id}", post(update_seat))
        .route("/api/matches/{id}/score", post(update_match_score))
        .route("/api/bracket/swiss-next", post(swiss_next_round_handler))
        .route("/api/bracket/advance-playoffs", post(advance_playoffs_handler))
        .route("/api/bracket/playoffs", axum::routing::delete(reset_playoffs_handler))
        .route("/api/incidents", post(create_incident_handler))
        .route("/api/deposits/penalty", post(apply_penalty))
        .route("/api/deposits/toggle-paid", post(toggle_deposit_paid))
        .route("/api/deposits/refund", post(mark_refunded))
        .route("/api/export/deposits.csv", get(export_deposits_csv))
        .route("/api/export/save-local", post(save_export_to_downloads))
        .route("/api/system/open-external", post(open_external_url))
        .route("/api/disputes", post(create_dispute))
        .route("/api/disputes/{id}/resolve", post(resolve_dispute))
        .route("/api/led", post(update_led))
        .route("/api/tasks", post(create_task))
        .route("/api/tasks/{id}", put(update_task).delete(delete_task))
        .route("/api/backup", post(manual_backup))
        .route("/api/backup/export-json", get(export_backup_json))
        .route("/api/backup/import-json", post(import_backup_json))
        .layer(middleware::from_fn_with_state(
            shared.clone(),
            require_auth_middleware,
        ));

    let api = public_api
        .merge(protected_api)
        .with_state(shared)
        .layer(CorsLayer::permissive());

    if let Some(dir) = dist_dir {
        if dir.exists() {
            let index_file = dir.join("index.html");
            return api
                .route_service("/checkin", ServeFile::new(index_file.clone()))
                .route_service("/led", ServeFile::new(index_file.clone()))
                .route_service("/live-draw", ServeFile::new(index_file.clone()))
                .route_service("/obs/bracket", ServeFile::new(index_file.clone()))
                .route_service("/obs/standings", ServeFile::new(index_file.clone()))
                .route_service("/obs/scoreboard", ServeFile::new(index_file.clone()))
                .route_service("/obs/next", ServeFile::new(index_file.clone()))
                .route_service("/obs/veto", ServeFile::new(index_file.clone()))
                .route_service("/obs/tft", ServeFile::new(index_file.clone()))
                .fallback_service(
                    ServeDir::new(dir).fallback(ServeFile::new(index_file)),
                );
        }
    }
    api
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_bo_score_validation_rejects_impossible_scores() {
        // BO3 valid
        assert!(validate_match_score(3, 2, 0, true, "NORMAL").is_ok());
        assert!(validate_match_score(3, 2, 1, true, "NORMAL").is_ok());
        assert!(validate_match_score(3, 1, 1, false, "NORMAL").is_ok());
        // BO3 invalid
        assert!(validate_match_score(3, 2, 2, true, "NORMAL").is_err());
        assert!(validate_match_score(3, 3, 0, true, "NORMAL").is_err());
        assert!(validate_match_score(3, 1, 0, true, "NORMAL").is_err());
        // BO5 valid / invalid
        assert!(validate_match_score(5, 3, 2, true, "NORMAL").is_ok());
        assert!(validate_match_score(5, 4, 0, true, "NORMAL").is_err());
        assert!(validate_match_score(5, 3, 3, true, "NORMAL").is_err());
        // W.O / DQ always allowed
        assert!(validate_match_score(3, 0, 0, true, "WO").is_ok());
        assert!(validate_match_score(5, 0, 0, true, "DQ").is_ok());
    }
}
