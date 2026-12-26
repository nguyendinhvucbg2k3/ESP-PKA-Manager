use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RoleTier {
    Admin,    // Cấp 1: System Admin (Toàn quyền)
    Producer, // Cấp 2: Điều hành cao nhất
    Leader,   // Cấp 3: Trưởng/Phó ban
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub name: String,
    pub username: String,
    #[serde(default)]
    pub password_hash: String,
    pub title: String,
    pub tier: RoleTier,
    pub department: String, // ALL, COMPETITION, LOGISTICS, MEDIA
    pub assigned_groups: Vec<String>,
    pub active: bool,
}

/// Safe public view of Account (never exposes password_hash to frontend JSON)
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SafeAccount {
    pub id: String,
    pub name: String,
    pub username: String,
    pub title: String,
    pub tier: RoleTier,
    pub department: String,
    pub assigned_groups: Vec<String>,
    pub active: bool,
}

impl From<&Account> for SafeAccount {
    fn from(a: &Account) -> Self {
        Self {
            id: a.id.clone(),
            name: a.name.clone(),
            username: a.username.clone(),
            title: a.title.clone(),
            tier: a.tier.clone(),
            department: a.department.clone(),
            assigned_groups: a.assigned_groups.clone(),
            active: a.active,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryRequest {
    pub id: String,
    pub reporter_name: String,
    pub username_hint: String,
    pub contact: String,
    pub department: String,
    pub note: String,
    pub client_ip: String,
    pub timestamp: String,
    pub status: String, // OPEN | RESOLVED
    pub resolved_by: Option<String>,
    pub issued_temp_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: String,
    pub name: String,
    pub student_id: String,
    pub ign: String,
    pub uid: String, // OpenID (LQ) or Riot ID Name#TAG (VAL/TFT)
    pub role: String, // MAIN | SUB
    pub checked_in: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Team {
    pub id: String,
    pub code: String,
    pub name: String,
    pub short_tag: String,
    pub faculty: String,
    pub group: String,
    pub seed: u32,
    pub captain_name: String,
    pub captain_phone: String,
    pub qr_token: String,
    pub qr_sig: String,
    pub checked_in: bool,
    pub checked_in_at: Option<String>,
    pub checked_in_by: Option<String>,
    pub checked_in_ip: Option<String>,
    pub checked_in_ip_status: Option<String>,
    pub seat_id: Option<String>,
    pub deposit_paid: i64,
    pub deposit_required: i64,
    pub penalty_total: i64,
    pub deposit_status: String,
    pub wins: u32,
    pub losses: u32,
    pub points: u32,
    pub roster: Vec<Player>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Seat {
    pub id: String,
    pub code: String,
    pub hall: String,
    pub group_zone: String,
    pub team_id: Option<String>,
    pub status: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapScore {
    pub map_name: String,
    pub score_a: u32,
    pub score_b: u32,
    pub side_a: Option<String>, // "ATK" | "DEF" | "BLUE" | "RED"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchNode {
    pub id: String,
    pub code: String,
    pub group: String,
    pub bracket_side: String,
    pub round: u32,
    pub slot_index: u32,
    pub round_label: String,
    pub team_a_id: Option<String>,
    pub team_b_id: Option<String>,
    pub score_a: u32,
    pub score_b: u32,
    pub best_of: u32,
    pub status: String,
    pub seat_code: Option<String>,
    pub scheduled_time: String,
    pub winner_id: Option<String>,
    pub next_win_match_id: Option<String>,
    pub next_win_slot: Option<String>,
    pub next_lose_match_id: Option<String>,
    pub next_lose_slot: Option<String>,
    pub proof_image: Option<String>,
    pub updated_by: Option<String>,
    #[serde(default)]
    pub map_scores: Vec<MapScore>,
    #[serde(default)]
    pub picked_heroes_a: Vec<String>,
    #[serde(default)]
    pub picked_heroes_b: Vec<String>,
    #[serde(default)]
    pub version: u64,
    #[serde(default)]
    pub last_idempotency_key: Option<String>,
    #[serde(default)]
    pub outcome_type: Option<String>, // "NORMAL" | "WO" | "DQ"
}

/* ==================== VALORANT MAP VETO ==================== */
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VetoMap {
    pub name: String,
    pub status: String, // AVAILABLE | BANNED | PICKED | DECIDER
    pub acted_by: Option<String>, // Team A or Team B name
    pub side_pick: Option<String>, // ATTACK | DEFENSE
    pub order: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValorantVetoState {
    pub match_code: String,
    pub best_of: u32, // 1 | 3 | 5
    pub team_a_name: String,
    pub team_b_name: String,
    pub current_turn: String, // "A" | "B"
    pub step_count: u32,
    pub maps: Vec<VetoMap>,
}

/* ==================== TFT RIOT ESPORTS ENGINE ==================== */
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TftPlayer {
    pub id: String,
    pub name: String,
    pub student_id: String,
    pub riot_id: String,
    pub faculty: String,
    pub total_points: u32,
    pub top1_count: u32,
    pub top4_count: u32,
    pub placements: Vec<u32>,
    pub checkmate_eligible: bool,
    pub is_champion: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TftLobby {
    pub id: String,
    pub name: String,
    pub round: u32,
    pub player_ids: Vec<String>,
    pub submitted: bool,
    pub placements: HashMap<String, u32>, // player_id -> rank 1..=8
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TftState {
    pub current_round: u32,
    pub checkmate_enabled: bool,
    pub checkmate_threshold: u32,
    pub players: Vec<TftPlayer>,
    pub lobbies: Vec<TftLobby>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckInLog {
    pub id: String,
    pub timestamp: String,
    pub team_id: String,
    pub team_code: String,
    pub team_name: String,
    pub checked_in_by: String,
    pub client_ip: String,
    pub ip_status: String,
    pub user_agent: String,
    pub main_present: usize,
    pub sub_present: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Dispute {
    pub id: String,
    pub match_id: String,
    pub match_code: String,
    pub team_name: String,
    pub category: String,
    pub description: String,
    pub status: String,
    pub reported_by: String,
    pub reported_at: String,
    pub resolution: Option<String>,
    pub resolved_by: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PenaltyRule {
    pub id: String,
    pub code: String,
    pub title: String,
    pub amount: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DepositLog {
    pub id: String,
    pub team_id: String,
    pub team_code: String,
    pub team_name: String,
    pub log_type: String,
    pub amount: i64,
    pub reason: String,
    pub created_by: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpsTask {
    pub id: String,
    pub title: String,
    pub stage: String,
    pub department: String,
    pub assignee: String,
    pub status: String,
    pub due_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLog {
    pub id: String,
    pub timestamp: String,
    pub actor_name: String,
    pub actor_tier: RoleTier,
    pub action: String,
    pub target: String,
    pub detail: String,
    pub ip: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VenueNetworkConfig {
    pub port: u16,
    pub lan_ip: String,
    pub public_wan_ip: String,
    pub whitelisted_ips: Vec<String>,
    pub strict_venue_ip_mode: bool,
    pub tunnel_url: Option<String>,
    pub tunnel_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LedConfig {
    pub active_slide: String,
    pub auto_rotate: bool,
    pub rotate_seconds: u32,
    pub ticker_message: String,
    pub ticker_urgent: bool,
    pub active_obs_match_id: Option<String>,
    pub active_bracket_group: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveDrawState {
    pub is_drawing: bool,
    pub last_drawn_team: Option<String>,
    pub last_drawn_group: Option<String>,
    pub anti_same_faculty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TournamentConfig {
    pub id: String,
    pub club_name: String,
    pub name: String,
    pub discipline: String, // LIEN_QUAN | VALORANT | TFT | LOL | PUBG_MOBILE
    pub format: String,
    pub venue_name: String,
    pub date_range: String,
    pub max_teams: u32,
    pub main_players: u32,
    pub sub_players: u32,
    pub group_count: u32,
    pub teams_per_group: u32,
    pub default_bo: u32,
    pub deposit_per_team: i64,
    #[serde(default)]
    pub ruleset_config: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaStat {
    pub name: String,
    pub role: String,
    pub picks: u32,
    pub bans: u32,
    pub win_rate: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MvpCandidate {
    pub ign: String,
    pub team_tag: String,
    pub team_name: String,
    pub kda: String,
    pub mvp_count: u32,
    pub avg_score: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleFormConfig {
    pub webhook_url: String,
    pub faculties: Vec<String>,
    pub last_form_url: Option<String>,
    pub last_edit_url: Option<String>,
    pub last_sheet_csv_url: Option<String>,
    pub last_created_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomThemeConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_preset_id")]
    pub preset_id: String,
    #[serde(default = "default_accent_primary")]
    pub accent_primary: String,
    #[serde(default = "default_accent_secondary")]
    pub accent_secondary: String,
    #[serde(default = "default_bg_abyss")]
    pub bg_abyss: String,
    #[serde(default = "default_bg_card")]
    pub bg_card: String,
    #[serde(default = "default_logo_url")]
    pub logo_url: String,
    #[serde(default)]
    pub wallpaper_url: String,
    #[serde(default = "default_wallpaper_opacity")]
    pub wallpaper_opacity: u32,
    #[serde(default)]
    pub banner_tagline: String,
    #[serde(default)]
    pub obs_accent_color: String,
    #[serde(default = "default_obs_card_opacity")]
    pub obs_card_opacity: u32,
    #[serde(default = "default_led_bg_style")]
    pub led_bg_style: String,
    #[serde(default = "default_density")]
    pub density: String,
}

fn default_preset_id() -> String { "AUTO_DISCIPLINE".to_string() }
fn default_accent_primary() -> String { "#1E96FC".to_string() }
fn default_accent_secondary() -> String { "#38BDF8".to_string() }
fn default_bg_abyss() -> String { "#050B16".to_string() }
fn default_bg_card() -> String { "#0C1A33".to_string() }
fn default_logo_url() -> String { "/pec-logo.png".to_string() }
fn default_wallpaper_opacity() -> u32 { 18 }
fn default_obs_card_opacity() -> u32 { 92 }
fn default_led_bg_style() -> String { "AMBIENT".to_string() }
fn default_density() -> String { "STANDARD".to_string() }

impl Default for CustomThemeConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            preset_id: default_preset_id(),
            accent_primary: default_accent_primary(),
            accent_secondary: default_accent_secondary(),
            bg_abyss: default_bg_abyss(),
            bg_card: default_bg_card(),
            logo_url: default_logo_url(),
            wallpaper_url: String::new(),
            wallpaper_opacity: default_wallpaper_opacity(),
            banner_tagline: String::new(),
            obs_accent_color: String::new(),
            obs_card_opacity: default_obs_card_opacity(),
            led_bg_style: default_led_bg_style(),
            density: default_density(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppState {
    pub config: TournamentConfig,
    #[serde(default)]
    pub custom_theme: CustomThemeConfig,
    pub accounts: Vec<Account>,
    pub recovery_requests: Vec<RecoveryRequest>,
    pub teams: Vec<Team>,
    pub seats: Vec<Seat>,
    pub matches: Vec<MatchNode>,
    pub valorant_veto: ValorantVetoState,
    pub tft: TftState,
    pub google_form: GoogleFormConfig,
    pub checkin_logs: Vec<CheckInLog>,
    pub disputes: Vec<Dispute>,
    pub penalty_rules: Vec<PenaltyRule>,
    pub deposit_logs: Vec<DepositLog>,
    pub tasks: Vec<OpsTask>,
    pub meta_stats: Vec<MetaStat>,
    pub mvp_candidates: Vec<MvpCandidate>,
    pub network: VenueNetworkConfig,
    pub led: LedConfig,
    pub live_draw: LiveDrawState,
    pub audit_logs: Vec<AuditLog>,
    #[serde(default)]
    pub incident_logs: Vec<IncidentLog>,
    pub last_backup_at: Option<String>,
    /// Persisted login sessions (token -> account_id) saved in SQLite & Turso Cloud, never exposed in PublicAppState
    #[serde(default)]
    pub active_sessions: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncidentLog {
    pub id: String,
    pub match_id: String,
    pub match_code: String,
    pub incident_type: String, // TECH_PAUSE | TAC_TIMEOUT | CHRONOBREAK | REMAKE | PENALTY
    pub detail: String,
    pub actor_name: String,
    pub timestamp: String,
}

/// Safe public snapshot broadcast over HTTP/WS (strips password_hash from accounts!)
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicAppState {
    pub config: TournamentConfig,
    pub custom_theme: CustomThemeConfig,
    pub accounts: Vec<SafeAccount>,
    pub recovery_requests: Vec<RecoveryRequest>,
    pub teams: Vec<Team>,
    pub seats: Vec<Seat>,
    pub matches: Vec<MatchNode>,
    pub valorant_veto: ValorantVetoState,
    pub tft: TftState,
    pub google_form: GoogleFormConfig,
    pub checkin_logs: Vec<CheckInLog>,
    pub disputes: Vec<Dispute>,
    pub penalty_rules: Vec<PenaltyRule>,
    pub deposit_logs: Vec<DepositLog>,
    pub tasks: Vec<OpsTask>,
    pub meta_stats: Vec<MetaStat>,
    pub mvp_candidates: Vec<MvpCandidate>,
    pub network: VenueNetworkConfig,
    pub led: LedConfig,
    pub live_draw: LiveDrawState,
    pub audit_logs: Vec<AuditLog>,
    pub incident_logs: Vec<IncidentLog>,
    pub last_backup_at: Option<String>,
}

impl From<&AppState> for PublicAppState {
    fn from(s: &AppState) -> Self {
        Self {
            config: s.config.clone(),
            custom_theme: s.custom_theme.clone(),
            accounts: s.accounts.iter().map(SafeAccount::from).collect(),
            recovery_requests: s.recovery_requests.clone(),
            teams: s.teams.clone(),
            seats: s.seats.clone(),
            matches: s.matches.clone(),
            valorant_veto: s.valorant_veto.clone(),
            tft: s.tft.clone(),
            google_form: s.google_form.clone(),
            checkin_logs: s.checkin_logs.clone(),
            disputes: s.disputes.clone(),
            penalty_rules: s.penalty_rules.clone(),
            deposit_logs: s.deposit_logs.clone(),
            tasks: s.tasks.clone(),
            meta_stats: s.meta_stats.clone(),
            mvp_candidates: s.mvp_candidates.clone(),
            network: s.network.clone(),
            led: s.led.clone(),
            live_draw: s.live_draw.clone(),
            audit_logs: s.audit_logs.clone(),
            incident_logs: s.incident_logs.clone(),
            last_backup_at: s.last_backup_at.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportValidationReport {
    pub imported_count: usize,
    pub duplicate_student_ids: Vec<String>,
    pub duplicate_uids: Vec<String>,
    pub invalid_riot_ids: Vec<String>,
    pub warnings: Vec<String>,
}
