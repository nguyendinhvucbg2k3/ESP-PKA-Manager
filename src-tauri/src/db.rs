use crate::importer::rebuild_brackets_from_teams;
use crate::models::*;
use crate::network::{detect_lan_ip, hash_password, sign_qr_token};
use rusqlite::{params, Connection};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};

static TURSO_STATUS: OnceLock<RwLock<String>> = OnceLock::new();

fn set_turso_status(msg: impl Into<String>) {
    let lock = TURSO_STATUS.get_or_init(|| RwLock::new("NOT_CONFIGURED".to_string()));
    if let Ok(mut w) = lock.write() {
        *w = msg.into();
    }
}

pub fn get_turso_status() -> String {
    if !is_turso_configured() {
        return "LOCAL_SQLITE_ONLY".to_string();
    }
    TURSO_STATUS
        .get_or_init(|| RwLock::new("CONFIGURED_IDLE".to_string()))
        .read()
        .map(|r| r.clone())
        .unwrap_or_else(|_| "UNKNOWN".to_string())
}

pub fn db_path() -> PathBuf {
    if let Ok(custom_dir) = std::env::var("PEC_DATA_DIR") {
        let dir = PathBuf::from(custom_dir);
        let _ = std::fs::create_dir_all(&dir);
        return dir.join("pec_ops.db");
    }
    let base = std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("."));
    let dir = base.join("pec-esports-desktop-data");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("pec_ops.db")
}

/// Optional Turso (libSQL Cloud Free 9GB) HTTP persistence so Render/Koyeb free containers never lose state
pub fn is_turso_configured() -> bool {
    std::env::var("TURSO_DATABASE_URL").map(|s| !s.trim().is_empty()).unwrap_or(false)
        && std::env::var("TURSO_AUTH_TOKEN").map(|s| !s.trim().is_empty()).unwrap_or(false)
}

fn turso_http_url() -> Option<String> {
    let raw = std::env::var("TURSO_DATABASE_URL").ok()?;
    let clean = raw
        .trim()
        .trim_matches('"')
        .trim_matches('\'')
        .trim_end_matches('/');
    if clean.is_empty() {
        return None;
    }
    let https = if let Some(rest) = clean.strip_prefix("libsql://") {
        format!("https://{}", rest)
    } else if let Some(rest) = clean.strip_prefix("turso://") {
        format!("https://{}", rest)
    } else if clean.starts_with("http://") || clean.starts_with("https://") {
        clean.to_string()
    } else {
        format!("https://{}", clean)
    };
    Some(format!("{}/v2/pipeline", https))
}

fn turso_auth_token() -> Option<String> {
    let raw = std::env::var("TURSO_AUTH_TOKEN").ok()?;
    let clean = raw.trim().trim_matches('"').trim_matches('\'').to_string();
    if clean.is_empty() {
        None
    } else {
        Some(clean)
    }
}

pub async fn turso_load_state() -> Option<AppState> {
    let url = turso_http_url()?;
    let token = turso_auth_token()?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .ok()?;
    let body = serde_json::json!({
        "requests": [
            { "type": "execute", "stmt": { "sql": "CREATE TABLE IF NOT EXISTS pec_cloud_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)" } },
            { "type": "execute", "stmt": { "sql": "SELECT payload FROM pec_cloud_state WHERE id = 1" } },
            { "type": "close" }
        ]
    });
    let resp = match client.post(&url).bearer_auth(&token).json(&body).send().await {
        Ok(r) => r,
        Err(e) => {
            let msg = format!("LOAD_NET_ERR: {}", e);
            eprintln!(">> [PEC Turso] {}", msg);
            set_turso_status(msg);
            return None;
        }
    };
    let status = resp.status();
    if !status.is_success() {
        let msg = format!("LOAD_HTTP_ERR: {}", status);
        eprintln!(">> [PEC Turso] {}", msg);
        set_turso_status(msg);
        return None;
    }
    let val: serde_json::Value = match resp.json().await {
        Ok(v) => v,
        Err(e) => {
            let msg = format!("LOAD_JSON_ERR: {}", e);
            eprintln!(">> [PEC Turso] {}", msg);
            set_turso_status(msg);
            return None;
        }
    };
    if let Some(err) = val["results"][1]["error"]["message"].as_str() {
        let msg = format!("LOAD_SQL_ERR: {}", err);
        eprintln!(">> [PEC Turso] {}", msg);
        set_turso_status(msg);
        return None;
    }
    let Some(payload) = val["results"][1]["response"]["result"]["rows"][0][0]["value"].as_str() else {
        set_turso_status("CONNECTED_EMPTY_TABLE");
        return None;
    };
    match serde_json::from_str::<AppState>(payload) {
        Ok(st) => {
            set_turso_status(format!("LOADED_OK ({})", chrono::Local::now().format("%H:%M:%S")));
            Some(st)
        }
        Err(e) => {
            let msg = format!("LOAD_DESER_ERR: {}", e);
            eprintln!(">> [PEC Turso] {}", msg);
            set_turso_status(msg);
            None
        }
    }
}

pub async fn turso_save_state(json_str: String) {
    let Some(url) = turso_http_url() else { return };
    let Some(token) = turso_auth_token() else { return };
    let Ok(client) = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
    else {
        return;
    };
    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let body = serde_json::json!({
        "requests": [
            { "type": "execute", "stmt": { "sql": "CREATE TABLE IF NOT EXISTS pec_cloud_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)" } },
            {
                "type": "execute",
                "stmt": {
                    "sql": "INSERT OR REPLACE INTO pec_cloud_state (id, payload, updated_at) VALUES (1, ?, ?)",
                    "args": [
                        { "type": "text", "value": json_str },
                        { "type": "text", "value": now }
                    ]
                }
            },
            { "type": "close" }
        ]
    });
    match client.post(&url).bearer_auth(&token).json(&body).send().await {
        Ok(resp) => {
            let status = resp.status();
            if !status.is_success() {
                let msg = format!("SAVE_HTTP_ERR: {}", status);
                eprintln!(">> [PEC Turso] {}", msg);
                set_turso_status(msg);
                return;
            }
            if let Ok(val) = resp.json::<serde_json::Value>().await {
                if let Some(err) = val["results"][1]["error"]["message"].as_str() {
                    let msg = format!("SAVE_SQL_ERR: {}", err);
                    eprintln!(">> [PEC Turso] {}", msg);
                    set_turso_status(msg);
                    return;
                }
                set_turso_status(format!("SAVED_OK ({})", chrono::Local::now().format("%H:%M:%S")));
            }
        }
        Err(e) => {
            let msg = format!("SAVE_NET_ERR: {}", e);
            eprintln!(">> [PEC Turso] {}", msg);
            set_turso_status(msg);
        }
    }
}

pub fn init_and_load_state(path: &Path) -> AppState {
    let conn = Connection::open(path).expect("Không mở được file SQLite pec_ops.db");
    let _ = conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS app_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS checkin_audit (
            id TEXT PRIMARY KEY,
            timestamp TEXT NOT NULL,
            team_code TEXT NOT NULL,
            client_ip TEXT NOT NULL,
            ip_status TEXT NOT NULL,
            checked_in_by TEXT NOT NULL
        );
        ",
    );

    let existing: Result<String, _> =
        conn.query_row("SELECT payload FROM app_state WHERE id = 1", [], |row| {
            row.get(0)
        });

    if let Ok(json_str) = existing {
        if let Ok(mut state) = serde_json::from_str::<AppState>(&json_str) {
            // Ensure V3 root admin_veloce exists if upgrading from older DB
            if state.accounts.iter().any(|a| a.username == "admin_veloce") {
                state.network.lan_ip = detect_lan_ip();
                return state;
            }
        }
    }

    let seed = create_seed_state();
    save_state(path, &seed);
    seed
}

pub fn save_state(path: &Path, state: &AppState) {
    if let Ok(conn) = Connection::open(path) {
        if let Ok(json_str) = serde_json::to_string(state) {
            let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
            let _ = conn.execute(
                "INSERT INTO app_state (id, payload, updated_at) VALUES (1, ?1, ?2)
                 ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at",
                params![json_str, now],
            );
        }
    }
}

pub fn record_checkin_sqlite(path: &Path, log: &CheckInLog) {
    if let Ok(conn) = Connection::open(path) {
        let _ = conn.execute(
            "INSERT OR REPLACE INTO checkin_audit (id, timestamp, team_code, client_ip, ip_status, checked_in_by)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                log.id,
                log.timestamp,
                log.team_code,
                log.client_ip,
                log.ip_status,
                log.checked_in_by
            ],
        );
    }
}

pub fn create_sqlite_backup(path: &Path) -> Option<String> {
    let backup_dir = path.parent()?.join("backups");
    std::fs::create_dir_all(&backup_dir).ok()?;
    let stamp = chrono::Local::now().format("%Y%m%d_%H%M%S").to_string();
    let dest = backup_dir.join(format!("pec_ops_{}.db", stamp));
    std::fs::copy(path, &dest).ok()?;
    Some(chrono::Local::now().format("%H:%M:%S %d/%m").to_string())
}

pub fn create_seed_state() -> AppState {
    let lan_ip = detect_lan_ip();
    let root_pw = std::env::var("PEC_ROOT_PASSWORD")
        .unwrap_or_else(|_| "PEC_ADMIN_2026".to_string());

    let accounts = vec![
        Account {
            id: "acc-admin".to_string(),
            name: "Thạc Nguyễn Đình Vũ".to_string(),
            username: "admin_veloce".to_string(),
            password_hash: hash_password("admin_veloce", &root_pw),
            title: "System Admin · Trưởng BTC Phenikaa Esports Club".to_string(),
            tier: RoleTier::Admin,
            department: "ALL".to_string(),
            assigned_groups: vec!["A".into(), "B".into(), "C".into(), "D".into()],
            active: true,
        },
        Account {
            id: "acc-producer".to_string(),
            name: "Trần Hoàng Nam".to_string(),
            username: "producer".to_string(),
            password_hash: hash_password("producer", "2222"),
            title: "Producer · Chủ nhiệm CLB".to_string(),
            tier: RoleTier::Producer,
            department: "ALL".to_string(),
            assigned_groups: vec!["A".into(), "B".into(), "C".into(), "D".into()],
            active: true,
        },
        Account {
            id: "acc-leader-comp".to_string(),
            name: "Lê Quốc Bảo".to_string(),
            username: "leader1".to_string(),
            password_hash: hash_password("leader1", "1111"),
            title: "Leader Ban Chuyên môn · Trọng tài".to_string(),
            tier: RoleTier::Leader,
            department: "COMPETITION".to_string(),
            assigned_groups: vec!["A".into(), "B".into()],
            active: true,
        },
        Account {
            id: "acc-leader-log".to_string(),
            name: "Phạm Thảo Vy".to_string(),
            username: "leader2".to_string(),
            password_hash: hash_password("leader2", "3333"),
            title: "Leader Ban Hậu cần & Check-in".to_string(),
            tier: RoleTier::Leader,
            department: "LOGISTICS".to_string(),
            assigned_groups: vec!["A".into(), "B".into(), "C".into(), "D".into()],
            active: true,
        },
    ];

    let seed_teams: Vec<(&str, &str, &str, &str)> = vec![
        // Group A (8)
        ("CBGV 1", "Cán bộ Giảng viên 1", "Khoa CNTT", "A"),
        ("EET 4", "Công nghệ Điện - Điện tử 4", "Khoa Điện - Điện tử", "A"),
        ("DD 4", "Điều dưỡng 4", "Khoa Điều dưỡng", "A"),
        ("TLH 6", "Tâm lý học 6", "Khoa Tâm lý học", "A"),
        ("TCNH 2", "Tài chính Ngân hàng 2", "Khoa TCNH", "A"),
        ("DL 1", "Du lịch & Lữ hành 1", "Khoa Du lịch", "A"),
        ("CNTT 1", "Công nghệ Thông tin 1", "Khoa CNTT", "A"),
        ("QTKD 3", "Quản trị Kinh doanh 3", "Khoa QTKD", "A"),
        // Group B (8)
        ("PEC 1", "PEC Rising", "Phenikaa Esports Club", "B"),
        ("CNTT 2", "IT Warriors K18", "Khoa CNTT", "B"),
        ("MKT 1", "Digital Storm", "Khoa Marketing", "B"),
        ("QTKD 1", "Business Titans", "Khoa QTKD", "B"),
        ("OTO 3", "Công nghệ Ô tô 3", "Khoa Ô tô", "B"),
        ("LUAT 2", "Luật Kinh tế 2", "Khoa Luật", "B"),
        ("AI 1", "Trí tuệ Nhân tạo 1", "Khoa CNTT", "B"),
        ("TKDH 2", "Thiết kế Đồ họa 2", "Khoa Mỹ thuật", "B"),
        // Group C (8)
        ("CNTT 7", "Cyber Wolves", "Khoa CNTT", "C"),
        ("KTPM 2", "Code Breakers", "Khoa CNTT", "C"),
        ("MKT 4", "Brand Hunters", "Khoa Marketing", "C"),
        ("LOG 3", "Supply Force", "Khoa Logistics", "C"),
        ("OTO 1", "Turbo Drift", "Khoa Ô tô", "C"),
        ("YK 3", "Medics Squad", "Khoa Y", "C"),
        ("DUOC 1", "Alchemists", "Khoa Dược", "C"),
        ("NNA 4", "English Knights", "Khoa Ngoại ngữ", "C"),
        // Group D (8)
        ("PEC 2", "PEC Academy", "Phenikaa Esports Club", "D"),
        ("CNTT 9", "Zero Latency", "Khoa CNTT", "D"),
        ("AI 2", "Neural Strike", "Khoa CNTT", "D"),
        ("TMDT 3", "Flash Cart", "Khoa TMĐT", "D"),
        ("TKDH 1", "Vector Kings", "Khoa Mỹ thuật", "D"),
        ("TCNH 1", "Gold Bull", "Khoa TCNH", "D"),
        ("TLH 2", "Mind Games", "Khoa Tâm lý học", "D"),
        ("DL 2", "Nomad Crew", "Khoa Du lịch", "D"),
    ];

    let captains = [
        "Nguyễn Đức Huy",
        "Trần Minh Khôi",
        "Lê Gia Bảo",
        "Phạm Quang Vinh",
        "Vũ Hoàng Long",
        "Đặng Tiến Đạt",
        "Bùi Anh Tuấn",
        "Đỗ Quốc Khánh",
    ];

    let mut group_idx = std::collections::HashMap::<String, u32>::new();
    let mut teams = Vec::new();
    let mut seats = Vec::new();

    for (i, (tag, name, faculty, grp)) in seed_teams.iter().enumerate() {
        let entry = group_idx.entry(grp.to_string()).or_insert(0);
        *entry += 1;
        let seed = *entry;
        let code = format!("{}{}", grp, seed);
        let qr_token = format!("PEC-LQ-{}-{:03X}", code, 300 + i * 19);
        let qr_sig = sign_qr_token(&qr_token);
        let checked_in = i < 20;
        let penalty_total = if i == 3 { 50000 } else if i == 10 { 100000 } else { 0 };
        let hall = if *grp == "A" || *grp == "B" { "HT1" } else { "HT2" };
        let seat_id = format!("seat-{}-{}", hall.to_lowercase(), code.to_lowercase());
        let team_id = format!("team-{}", code.to_lowercase());
        let clean_tag = tag.replace(' ', "");

        let roster = vec![
            Player { id: format!("p-{}-1", code), name: captains[i % 8].into(), student_id: format!("SV26{:03}1", i + 1), ign: format!("{}_Top", clean_tag), uid: format!("8801{:04}1", i + 1), role: "MAIN".into(), checked_in },
            Player { id: format!("p-{}-2", code), name: "Nguyễn Văn An".into(), student_id: format!("SV26{:03}2", i + 1), ign: format!("{}_Jgl", clean_tag), uid: format!("8801{:04}2", i + 1), role: "MAIN".into(), checked_in },
            Player { id: format!("p-{}-3", code), name: "Trần Tuấn Anh".into(), student_id: format!("SV26{:03}3", i + 1), ign: format!("{}_Mid", clean_tag), uid: format!("8801{:04}3", i + 1), role: "MAIN".into(), checked_in },
            Player { id: format!("p-{}-4", code), name: "Lê Hữu Phước".into(), student_id: format!("SV26{:03}4", i + 1), ign: format!("{}_Ad", clean_tag), uid: format!("8801{:04}4", i + 1), role: "MAIN".into(), checked_in },
            Player { id: format!("p-{}-5", code), name: "Phạm Minh Đức".into(), student_id: format!("SV26{:03}5", i + 1), ign: format!("{}_Sp", clean_tag), uid: format!("8801{:04}5", i + 1), role: "MAIN".into(), checked_in },
            Player { id: format!("p-{}-6", code), name: "Đoàn Gia Hưng".into(), student_id: format!("SV26{:03}6", i + 1), ign: format!("{}_Sub1", clean_tag), uid: format!("8801{:04}6", i + 1), role: "SUB".into(), checked_in: false },
            Player { id: format!("p-{}-7", code), name: "Võ Quốc Việt".into(), student_id: format!("SV26{:03}7", i + 1), ign: format!("{}_Sub2", clean_tag), uid: format!("8801{:04}7", i + 1), role: "SUB".into(), checked_in: false },
        ];

        seats.push(Seat {
            id: seat_id.clone(),
            code: code.clone(),
            hall: hall.to_string(),
            group_zone: grp.to_string(),
            team_id: Some(team_id.clone()),
            status: if *grp == "A" && seed <= 2 {
                "PLAYING".to_string()
            } else if *grp == "A" && seed == 5 {
                "ISSUE".to_string()
            } else if checked_in {
                "READY".to_string()
            } else {
                "ASSIGNED".to_string()
            },
            note: if *grp == "A" && seed == 5 {
                Some("Đội báo ping Wi-Fi cao, đang kiểm tra".to_string())
            } else {
                None
            },
        });

        teams.push(Team {
            id: team_id,
            code,
            name: name.to_string(),
            short_tag: tag.to_string(),
            faculty: faculty.to_string(),
            group: grp.to_string(),
            seed,
            captain_name: captains[i % 8].to_string(),
            captain_phone: format!("0981{:06}", 102000 + i * 313),
            qr_token,
            qr_sig,
            checked_in,
            checked_in_at: if checked_in {
                Some(format!("08:{:02}", 10 + (i % 40)))
            } else {
                None
            },
            checked_in_by: if checked_in {
                Some("Phạm Thảo Vy (LEADER)".to_string())
            } else {
                None
            },
            checked_in_ip: if checked_in { Some(lan_ip.clone()) } else { None },
            checked_in_ip_status: if checked_in {
                Some("VENUE_VERIFIED".to_string())
            } else {
                None
            },
            seat_id: Some(seat_id),
            deposit_paid: 200000,
            deposit_required: 200000,
            penalty_total,
            deposit_status: if penalty_total > 0 {
                "PARTIAL_DEDUCTED".to_string()
            } else {
                "PAID".to_string()
            },
            wins: if i % 4 == 0 { 1 } else { 0 },
            losses: if i % 5 == 0 { 1 } else { 0 },
            points: if i % 4 == 0 { 3 } else { 0 },
            roster,
        });
    }

    let mut matches = rebuild_brackets_from_teams(&teams, 4, 3);
    if let Some(m) = matches.iter_mut().find(|m| m.code == "A-UB1-01") {
        m.status = "LIVE".to_string();
        m.score_a = 1;
        m.score_b = 1;
    }
    if let Some(m) = matches.iter_mut().find(|m| m.code == "A-UB1-02") {
        m.status = "PENDING_APPROVAL".to_string();
        m.score_a = 2;
        m.score_b = 0;
        m.updated_by = Some("Lê Quốc Bảo (LEADER)".to_string());
    }

    AppState {
        config: TournamentConfig {
            id: "t-pec-main".to_string(),
            club_name: "PHENIKAA ESPORTS CLUB (PEC)".to_string(),
            name: "LIÊN QUÂN SINH VIÊN".to_string(),
            discipline: "LIEN_QUAN".to_string(),
            format: "DE".to_string(),
            venue_name: "Hội trường HT1 & HT2".to_string(),
            date_range: "07:30 – 18:30".to_string(),
            max_teams: 32,
            main_players: 5,
            sub_players: 2,
            group_count: 4,
            teams_per_group: 8,
            default_bo: 3,
            deposit_per_team: 200000,
            ruleset_config: None,
        },
        accounts,
        recovery_requests: Vec::new(),
        teams,
        seats,
        matches,
        valorant_veto: create_default_valorant_veto("A-UB1-01", 3, "[CBGV 1] Cán bộ Giảng viên 1", "[EET 4] Điện - Điện tử 4"),
        tft: create_default_tft_state(),
        google_form: GoogleFormConfig {
            webhook_url: String::new(),
            faculties: vec![
                "Khoa CNTT".into(),
                "Khoa QTKD".into(),
                "Khoa Marketing".into(),
                "Khoa TCNH".into(),
                "Khoa Điện - Điện tử".into(),
                "Khoa Điều dưỡng".into(),
                "Khoa Dược".into(),
                "Khoa Du lịch".into(),
                "Khoa Luật".into(),
                "Khoa Ngoại ngữ".into(),
                "Phenikaa Esports Club".into(),
                "Khác / Tự do".into(),
            ],
            last_form_url: None,
            last_edit_url: None,
            last_sheet_csv_url: None,
            last_created_at: None,
        },
        checkin_logs: vec![CheckInLog {
            id: "chk-seed-1".to_string(),
            timestamp: "08:12:04".to_string(),
            team_id: "team-a1".to_string(),
            team_code: "A1".to_string(),
            team_name: "[CBGV 1] Cán bộ Giảng viên 1".to_string(),
            checked_in_by: "Phạm Thảo Vy (LEADER)".to_string(),
            client_ip: lan_ip.clone(),
            ip_status: "VENUE_VERIFIED".to_string(),
            user_agent: "iPhone Safari · Wi-Fi HT1".to_string(),
            main_present: 5,
            sub_present: 1,
        }],
        disputes: vec![Dispute {
            id: "disp-1".to_string(),
            match_id: "m-a-u1-1".to_string(),
            match_code: "A-UB1-01".to_string(),
            team_name: "[CBGV 1] Cán bộ Giảng viên 1".to_string(),
            category: "TECHNICAL".to_string(),
            description: "Báo ping tăng đột biến phút 05:10, đề nghị Pause 2 phút kiểm tra mạng.".to_string(),
            status: "OPEN".to_string(),
            reported_by: "Lê Quốc Bảo (LEADER)".to_string(),
            reported_at: "09:14".to_string(),
            resolution: None,
            resolved_by: None,
        }],
        penalty_rules: vec![
            PenaltyRule { id: "pr-1".into(), code: "LATE_15".into(), title: "Check-in / vào phòng trễ quá 15 phút".into(), amount: 50000 },
            PenaltyRule { id: "pr-2".into(), code: "WRONG_ROSTER".into(), title: "Thi đấu sai đội hình 5+2 đã đăng ký".into(), amount: 100000 },
            PenaltyRule { id: "pr-3".into(), code: "TOXIC".into(), title: "Hành vi phi thể thao / Chat all thiếu chuẩn mực".into(), amount: 100000 },
            PenaltyRule { id: "pr-4".into(), code: "NO_SHOW".into(), title: "Tự ý bỏ giải / Không có mặt thi đấu".into(), amount: 200000 },
        ],
        deposit_logs: vec![DepositLog {
            id: "dl-1".into(),
            team_id: "team-a4".into(),
            team_code: "A4".into(),
            team_name: "[TLH 6] Tâm lý học 6".into(),
            log_type: "PENALTY".into(),
            amount: -50000,
            reason: "Check-in trễ quá 15 phút".into(),
            created_by: "Trần Hoàng Nam (PRODUCER)".into(),
            created_at: "08:50".into(),
        }],
        tasks: vec![
            OpsTask { id: "t-1".into(), title: "Kéo danh sách đội từ Google Form & kiểm tra trùng UID / Riot ID".into(), stage: "PRE_EVENT".into(), department: "COMPETITION".into(), assignee: "Lê Quốc Bảo".into(), status: "DONE".into(), due_label: "Trước giải 2 ngày".into() },
            OpsTask { id: "t-2".into(), title: "Ghim IP mạng hội trường HT1/HT2 & test quét QR bằng 4G".into(), stage: "CHECKIN_DAY".into(), department: "LOGISTICS".into(), assignee: "Nguyễn Minh Quân".into(), status: "IN_PROGRESS".into(), due_label: "07:15 sáng ngày giải".into() },
            OpsTask { id: "t-3".into(), title: "Bật OBS Browser Source /obs/bracket & /obs/scoreboard".into(), stage: "LIVE_OPS".into(), department: "MEDIA".into(), assignee: "Trần Hoàng Nam".into(), status: "TODO".into(), due_label: "08:30 sáng ngày giải".into() },
            OpsTask { id: "t-4".into(), title: "Xuất CSV Quyết toán Hoàn cọc sau trận Chung kết".into(), stage: "POST_EVENT".into(), department: "ALL".into(), assignee: "Nguyễn Minh Quân".into(), status: "TODO".into(), due_label: "18:00 sau Chung kết".into() },
        ],
        meta_stats: vec![
            MetaStat { name: "Aoi".into(), role: "Rừng".into(), picks: 18, bans: 24, win_rate: 61.1 },
            MetaStat { name: "Stuart".into(), role: "Xạ thủ".into(), picks: 22, bans: 14, win_rate: 59.0 },
            MetaStat { name: "Liliana".into(), role: "Đường giữa".into(), picks: 25, bans: 11, win_rate: 56.0 },
            MetaStat { name: "Helen".into(), role: "Trợ thủ".into(), picks: 12, bans: 28, win_rate: 66.7 },
        ],
        mvp_candidates: vec![
            MvpCandidate { ign: "PEC1_Jgl".into(), team_tag: "PEC 1".into(), team_name: "PEC Rising".into(), kda: "9.4 / 1.2 / 7.8".into(), mvp_count: 3, avg_score: 13.8 },
            MvpCandidate { ign: "CBGV1_Mid".into(), team_tag: "CBGV 1".into(), team_name: "Cán bộ Giảng viên 1".into(), kda: "7.8 / 1.5 / 9.2".into(), mvp_count: 2, avg_score: 12.9 },
            MvpCandidate { ign: "TCNH2_Ad".into(), team_tag: "TCNH 2".into(), team_name: "Tài chính Ngân hàng 2".into(), kda: "8.2 / 2.0 / 6.1".into(), mvp_count: 2, avg_score: 12.4 },
        ],
        network: VenueNetworkConfig {
            port: 8080,
            lan_ip: lan_ip.clone(),
            public_wan_ip: "Đang kiểm tra...".to_string(),
            whitelisted_ips: vec!["127.0.0.1".to_string(), lan_ip],
            strict_venue_ip_mode: false,
            tunnel_url: None,
            tunnel_running: false,
        },
        led: LedConfig {
            active_slide: "BRACKET".to_string(),
            auto_rotate: true,
            rotate_seconds: 15,
            ticker_message: "PHENIKAA ESPORTS CLUB (PEC): Mời các đội Bảng A & B ổn định vị trí tại Hội trường HT1 — Vòng 1 Nhánh Thắng đang diễn ra trực tiếp!".to_string(),
            ticker_urgent: false,
            active_obs_match_id: Some("m-a-u1-1".to_string()),
            active_bracket_group: "A".to_string(),
        },
        live_draw: LiveDrawState {
            is_drawing: false,
            last_drawn_team: None,
            last_drawn_group: None,
            anti_same_faculty: true,
        },
        audit_logs: vec![AuditLog {
            id: "aud-seed-1".into(),
            timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
            actor_name: "Hệ thống Rust SQLite".into(),
            actor_tier: RoleTier::Admin,
            action: "KHỞI TẠO CSDL".into(),
            target: "pec_ops.db".into(),
            detail: "Khởi động SQLite nhúng & máy chủ Axum LAN/4G thành công.".into(),
            ip: Some("127.0.0.1".into()),
        }],
        incident_logs: Vec::new(),
        custom_theme: CustomThemeConfig::default(),
        last_backup_at: None,
        active_sessions: HashMap::new(),
    }
}

pub fn create_default_valorant_veto(
    match_code: &str,
    best_of: u32,
    team_a: &str,
    team_b: &str,
) -> ValorantVetoState {
    let map_names = ["Ascent", "Bind", "Haven", "Lotus", "Sunset", "Pearl", "Abyss"];
    ValorantVetoState {
        match_code: match_code.to_string(),
        best_of,
        team_a_name: team_a.to_string(),
        team_b_name: team_b.to_string(),
        current_turn: "A".to_string(),
        step_count: 0,
        maps: map_names
            .iter()
            .map(|m| VetoMap {
                name: (*m).to_string(),
                status: "AVAILABLE".to_string(),
                acted_by: None,
                side_pick: None,
                order: None,
            })
            .collect(),
    }
}

pub fn create_default_tft_state() -> TftState {
    let seed_players = [
        ("Nguyễn Minh Khôi", "SV26001", "KhoiTFT#VN2", "Khoa CNTT"),
        ("Trần Gia Bảo", "SV26002", "BaoRoll#VN2", "Khoa QTKD"),
        ("Lê Quang Vinh", "SV26003", "VinhChibi#VN2", "Khoa Marketing"),
        ("Phạm Tuấn Anh", "SV26004", "TuanEco#VN2", "Khoa TCNH"),
        ("Vũ Hoàng Long", "SV26005", "LongFast9#VN2", "Phenikaa Esports Club"),
        ("Đặng Tiến Đạt", "SV26006", "DatReroll#VN2", "Khoa CNTT"),
        ("Bùi Nhật Minh", "SV26007", "MinhTop1#VN2", "Khoa Du lịch"),
        ("Đỗ Quốc Khánh", "SV26008", "KhanhFlex#VN2", "Khoa Luật"),
        ("Hoàng Hải Đăng", "SV26009", "DangTFT#VN2", "Khoa Điện"),
        ("Ngô Thành Trung", "SV26010", "Trung8#VN2", "Khoa Ô tô"),
        ("Đoàn Gia Hưng", "SV26011", "HungAug#VN2", "Khoa Mỹ thuật"),
        ("Võ Quốc Việt", "SV26012", "VietSpats#VN2", "Khoa Dược"),
        ("Lý Minh Đức", "SV26013", "DucTFT#VN2", "Khoa Ngoại ngữ"),
        ("Tạ Phương Nam", "SV26014", "NamMeta#VN2", "Khoa CNTT"),
        ("Chu Anh Khoa", "SV26015", "KhoaCheck#VN2", "Khoa TMĐT"),
        ("Trịnh Bảo Ngọc", "SV26016", "NgocTFT#VN2", "Phenikaa Esports Club"),
    ];

    let players: Vec<TftPlayer> = seed_players
        .iter()
        .enumerate()
        .map(|(i, (name, mssv, riot_id, fac))| TftPlayer {
            id: format!("tft-p-{}", i + 1),
            name: (*name).to_string(),
            student_id: (*mssv).to_string(),
            riot_id: (*riot_id).to_string(),
            faculty: (*fac).to_string(),
            total_points: 0,
            top1_count: 0,
            top4_count: 0,
            placements: Vec::new(),
            checkmate_eligible: false,
            is_champion: false,
        })
        .collect();

    let lobby_a = TftLobby {
        id: "tft-lobby-a".to_string(),
        name: "Lobby A · Bàn TFT 1–8".to_string(),
        round: 1,
        player_ids: players[0..8].iter().map(|p| p.id.clone()).collect(),
        submitted: false,
        placements: HashMap::new(),
    };
    let lobby_b = TftLobby {
        id: "tft-lobby-b".to_string(),
        name: "Lobby B · Bàn TFT 9–16".to_string(),
        round: 1,
        player_ids: players[8..16].iter().map(|p| p.id.clone()).collect(),
        submitted: false,
        placements: HashMap::new(),
    };

    TftState {
        current_round: 1,
        checkmate_enabled: false,
        checkmate_threshold: 20,
        players,
        lobbies: vec![lobby_a, lobby_b],
    }
}
