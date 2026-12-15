use crate::models::VenueNetworkConfig;
use sha2::{Digest, Sha256};

const QR_SECRET_SALT: &str = "VELOCE_ESPORTS_OPS_2026_ANTI_FAKE_KEY";
const AUTH_PASSWORD_SALT: &str = "VELOCE_ESPORTS_AUTH_SHA256_SALT_V3";

pub fn hash_password(username: &str, raw_password: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(format!(
        "{}:{}:{}",
        username.trim().to_lowercase(),
        raw_password,
        AUTH_PASSWORD_SALT
    ));
    hex::encode(hasher.finalize())
}

pub fn verify_password(username: &str, raw_password: &str, expected_hash: &str) -> bool {
    hash_password(username, raw_password) == expected_hash
}

pub fn sign_qr_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(format!("{}:{}", token.trim().to_uppercase(), QR_SECRET_SALT));
    let digest = hasher.finalize();
    hex::encode(digest)[..8].to_uppercase()
}

pub fn verify_qr_signature(token: &str, sig: Option<&str>) -> bool {
    match sig {
        Some(s) if !s.trim().is_empty() => sign_qr_token(token) == s.trim().to_uppercase(),
        // Allow manual short code / token lookup when Leader types it manually
        _ => true,
    }
}

pub fn detect_lan_ip() -> String {
    match local_ip_address::local_ip() {
        Ok(ip) => ip.to_string(),
        Err(_) => "127.0.0.1".to_string(),
    }
}

pub async fn fetch_public_wan_ip() -> String {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(4))
        .build();
    if let Ok(c) = client {
        if let Ok(resp) = c.get("https://api.ipify.org").send().await {
            if let Ok(text) = resp.text().await {
                let clean = text.trim().to_string();
                if !clean.is_empty() && clean.len() < 48 {
                    return clean;
                }
            }
        }
    }
    "Offline / Chưa có Internet".to_string()
}

pub fn is_private_lan_ip(ip: &str) -> bool {
    ip == "127.0.0.1"
        || ip == "::1"
        || ip.starts_with("192.168.")
        || ip.starts_with("10.")
        || ip.starts_with("172.16.")
        || ip.starts_with("172.17.")
        || ip.starts_with("172.18.")
        || ip.starts_with("172.19.")
        || ip.starts_with("172.2")
        || ip.starts_with("172.30.")
        || ip.starts_with("172.31.")
}

/// Classify a client's IP against the configured Venue IP Whitelist and Leader auth status
pub fn classify_client_ip(
    client_ip: &str,
    network: &VenueNetworkConfig,
    is_authenticated_leader: bool,
) -> String {
    let clean = client_ip.trim();

    // Direct match in Venue Whitelist (LAN IP, WAN IP, or BTC 4G hotspot WAN IP)
    if network
        .whitelisted_ips
        .iter()
        .any(|w| w.trim() == clean || (w.ends_with(".*") && clean.starts_with(&w[..w.len() - 1])))
    {
        return "VENUE_VERIFIED".to_string();
    }

    // Same local Wi-Fi / LAN subnet as BTC PC
    if is_private_lan_ip(clean) {
        return "VENUE_VERIFIED".to_string();
    }

    // Same Public WAN IP as venue router
    if !network.public_wan_ip.starts_with("Offline") && clean == network.public_wan_ip {
        return "VENUE_VERIFIED".to_string();
    }

    // External 4G network used by an authenticated Leader with PIN
    if is_authenticated_leader {
        return "LEADER_4G".to_string();
    }

    // Unrecognized remote IP without verified Leader session
    "SUSPICIOUS".to_string()
}
