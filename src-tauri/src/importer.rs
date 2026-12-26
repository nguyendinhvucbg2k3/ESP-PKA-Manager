use crate::models::{ImportValidationReport, MatchNode, Player, Team};
use crate::network::sign_qr_token;
use rand::seq::SliceRandom;
use std::collections::{HashMap, HashSet};

/// Converts a standard Google Sheets share URL into its direct CSV export URL
pub fn normalize_google_sheet_url(raw_url: &str) -> String {
    let trimmed = raw_url.trim();
    if trimmed.contains("export?format=csv") || trimmed.contains("output=csv") {
        return trimmed.to_string();
    }
    if let Some(idx) = trimmed.find("/d/") {
        let rest = &trimmed[idx + 3..];
        let sheet_id = rest.split('/').next().unwrap_or("");
        if !sheet_id.is_empty() {
            return format!(
                "https://docs.google.com/spreadsheets/d/{}/export?format=csv",
                sheet_id
            );
        }
    }
    trimmed.to_string()
}

pub async fn fetch_google_sheet_csv(raw_url: &str) -> Result<String, String> {
    let csv_url = normalize_google_sheet_url(raw_url);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("Lỗi HTTP client: {}", e))?;

    let resp = client
        .get(&csv_url)
        .send()
        .await
        .map_err(|e| format!("Không tải được Google Sheet ({}): {}", csv_url, e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Google Sheet trả về mã lỗi {}. Hãy bật chia sẻ 'Bất kỳ ai có đường liên kết đều có thể xem'.",
            resp.status()
        ));
    }
    resp.text()
        .await
        .map_err(|e| format!("Lỗi đọc nội dung CSV: {}", e))
}

/// Parses standardized Google Form CSV into Teams + runs Rust Anti-Fraud duplicate MSSV/UID + Riot ID checks.
/// Smart Header Reader: supports BOTH Google Form multi-column headers (TV1_HoTen, TV1_MSSV...) AND compact CSV!
pub fn parse_registration_csv(
    csv_text: &str,
    existing_teams: &[Team],
    deposit_required: i64,
    main_players: u32,
    discipline: &str,
) -> Result<(Vec<Team>, ImportValidationReport), String> {
    let mut reader = csv::ReaderBuilder::new()
        .flexible(true)
        .trim(csv::Trim::All)
        .from_reader(csv_text.as_bytes());

    let headers: Vec<String> = reader
        .headers()
        .map_err(|e| format!("Không đọc được dòng tiêu đề CSV: {}", e))?
        .iter()
        .map(|h| h.trim().trim_start_matches('\u{feff}').to_lowercase())
        .collect();

    let find_col = |keys: &[&str]| -> Option<usize> {
        headers
            .iter()
            .position(|h| keys.iter().any(|k| h.contains(k)))
    };

    let col_team = find_col(&["ten_doi", "tên đội", "team_name"]).or_else(|| find_col(&["hoten", "họ tên"]));
    let col_tag = find_col(&["tag_ngan", "tag ngắn", "short_tag"]);
    let col_faculty = find_col(&["khoa_lop", "khoa", "đơn vị", "faculty"]);
    let col_captain = find_col(&["doi_truong", "đội trưởng", "captain"]);
    let col_phone = find_col(&["sdt_zalo", "sdt", "sđt", "zalo", "phone"]);
    let col_compact_roster = find_col(&["danh_sach_thanh_vien", "roster"]);
    let col_deposit = find_col(&["da_dong_coc", "cọc", "deposit"]);
    let is_multi_col = headers.iter().any(|h| h.contains("tv1_") || h.contains("tv1 "));

    let require_riot_id = discipline == "VALORANT" || discipline == "TFT";
    let mut seen_mssv: HashMap<String, String> = HashMap::new();
    let mut seen_uid: HashMap<String, String> = HashMap::new();
    for t in existing_teams {
        for p in &t.roster {
            if !p.student_id.is_empty() {
                seen_mssv.insert(p.student_id.to_uppercase(), t.short_tag.clone());
            }
            if !p.uid.is_empty() {
                seen_uid.insert(p.uid.to_uppercase(), t.short_tag.clone());
            }
        }
    }

    let mut duplicate_student_ids = Vec::new();
    let mut duplicate_uids = Vec::new();
    let mut invalid_riot_ids = Vec::new();
    let mut warnings = Vec::new();
    let mut imported_teams = Vec::new();

    for (idx, result) in reader.records().enumerate() {
        let rec = match result {
            Ok(r) => r,
            Err(e) => {
                warnings.push(format!("Dòng {}: lỗi định dạng ({})", idx + 2, e));
                continue;
            }
        };

        let get_c = |col: Option<usize>, fallback: usize| -> String {
            col.and_then(|c| rec.get(c))
                .or_else(|| rec.get(fallback))
                .unwrap_or("")
                .trim()
                .to_string()
        };

        let team_name = get_c(col_team, 0);
        if team_name.is_empty() {
            continue;
        }
        let short_tag = {
            let raw = get_c(col_tag, 1);
            if raw.is_empty() {
                format!("T{:02}", existing_teams.len() + idx + 1)
            } else {
                raw.to_uppercase()
            }
        };
        let faculty = get_c(col_faculty, 2);
        let captain_name = {
            let c = get_c(col_captain, 3);
            if c.is_empty() { team_name.clone() } else { c }
        };
        let captain_phone = {
            let p = get_c(col_phone, 4);
            if p.is_empty() { "0900000000".to_string() } else { p }
        };
        let deposit_raw = col_deposit
            .and_then(|c| rec.get(c))
            .or_else(|| if is_multi_col { None } else { rec.get(6) })
            .unwrap_or("YES")
            .to_uppercase();
        let paid = deposit_raw.contains("YES")
            || deposit_raw.contains("DA")
            || deposit_raw.contains("HTTP")
            || deposit_raw.parse::<i64>().unwrap_or(0) >= deposit_required;

        let mut raw_players: Vec<(String, String, String, String, &str)> = Vec::new();

        if is_multi_col {
            // Read separate Google Form columns: TV1..TV5 (MAIN) and DB1..DB2 (SUB) — no MSSV required
            for n in 1..=5 {
                let p_name = find_col(&[&format!("tv{}_hoten", n), &format!("tv{} - họ tên", n)])
                    .and_then(|c| rec.get(c))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let p_ign = find_col(&[&format!("tv{}_ign", n), &format!("tv{} - ign", n)])
                    .and_then(|c| rec.get(c))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let p_uid = find_col(&[&format!("tv{}_uid", n), &format!("tv{}_riot", n), &format!("tv{} - riot", n)])
                    .and_then(|c| rec.get(c))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if !p_name.is_empty() || !p_ign.is_empty() || !p_uid.is_empty() {
                    let ign_final = if p_ign.is_empty() { p_uid.clone() } else { p_ign };
                    raw_players.push((p_name, String::new(), ign_final, p_uid, "MAIN"));
                }
            }
            for n in 1..=2 {
                let p_name = find_col(&[&format!("db{}_hoten", n), &format!("db{} - họ tên", n)])
                    .and_then(|c| rec.get(c))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let p_ign = find_col(&[&format!("db{}_ign", n), &format!("db{} - ign", n)])
                    .and_then(|c| rec.get(c))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let p_uid = find_col(&[&format!("db{}_uid", n), &format!("db{}_riot", n)])
                    .and_then(|c| rec.get(c))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if !p_name.is_empty() || !p_ign.is_empty() || !p_uid.is_empty() {
                    let ign_final = if p_ign.is_empty() { p_uid.clone() } else { p_ign };
                    raw_players.push((p_name, String::new(), ign_final, p_uid, "SUB"));
                }
            }
        } else {
            let roster_raw = col_compact_roster
                .and_then(|c| rec.get(c))
                .or_else(|| rec.get(5))
                .unwrap_or("");
            for (p_idx, chunk) in roster_raw.split(';').enumerate() {
                let clean_chunk = chunk.trim();
                if clean_chunk.is_empty() {
                    continue;
                }
                let parts: Vec<&str> = clean_chunk.split('|').map(|x| x.trim()).collect();
                // Compact format: "HoTen|IGN|UID" (or legacy 4-part)
                let p_name = parts.first().copied().unwrap_or("Thành viên").to_string();
                let (p_ign, p_uid) = if parts.len() >= 4 {
                    (parts[2].to_string(), parts[3].to_string())
                } else {
                    (
                        parts.get(1).copied().filter(|s| !s.is_empty()).unwrap_or(&p_name).to_string(),
                        parts.get(2).copied().unwrap_or("").to_string(),
                    )
                };
                let role = if (p_idx as u32) < main_players { "MAIN" } else { "SUB" };
                raw_players.push((p_name, String::new(), p_ign, p_uid, role));
            }
        }

        let mut roster = Vec::new();
        for (p_idx, (p_name, p_mssv, p_ign, p_uid, role)) in raw_players.into_iter().enumerate() {
            if !p_mssv.is_empty() {
                let key = p_mssv.to_uppercase();
                if let Some(other_team) = seen_mssv.get(&key) {
                    duplicate_student_ids.push(format!(
                        "MSSV {} bị trùng giữa [{}] và [{}]",
                        p_mssv, other_team, short_tag
                    ));
                } else {
                    seen_mssv.insert(key, short_tag.clone());
                }
            }

            if !p_uid.is_empty() {
                if require_riot_id && (!p_uid.contains('#') || p_uid.ends_with('#') || p_uid.starts_with('#')) {
                    invalid_riot_ids.push(format!(
                        "[{}] {} có Riot ID '{}' sai định dạng (cần Name#TAG)",
                        short_tag, p_name, p_uid
                    ));
                }
                let key = p_uid.to_uppercase();
                if let Some(other_team) = seen_uid.get(&key) {
                    duplicate_uids.push(format!(
                        "UID/Riot ID {} bị trùng giữa [{}] và [{}]",
                        p_uid, other_team, short_tag
                    ));
                } else {
                    seen_uid.insert(key, short_tag.clone());
                }
            } else if require_riot_id {
                invalid_riot_ids.push(format!(
                    "[{}] {} bị thiếu Riot ID (Name#TAG)",
                    short_tag, p_name
                ));
            }

            roster.push(Player {
                id: format!("p-imp-{}-{}", idx, p_idx + 1),
                name: p_name,
                student_id: p_mssv,
                ign: p_ign,
                uid: p_uid,
                role: role.to_string(),
                checked_in: false,
            });
        }

        if (roster.len() as u32) < main_players {
            warnings.push(format!(
                "Đội [{}] chỉ có {}/{} tuyển thủ chính.",
                short_tag,
                roster.len(),
                main_players
            ));
        }

        let seq = existing_teams.len() + imported_teams.len() + 1;
        let code = format!("NEW{:02}", seq);
        let qr_token = format!("PEC-{}-{:03X}", short_tag.replace(' ', ""), 200 + seq * 17);
        let qr_sig = sign_qr_token(&qr_token);

        imported_teams.push(Team {
            id: format!("team-imp-{}-{}", chrono::Utc::now().timestamp_millis(), idx),
            code,
            name: team_name,
            short_tag,
            faculty,
            group: "UNASSIGNED".to_string(),
            seed: seq as u32,
            captain_name,
            captain_phone,
            qr_token,
            qr_sig,
            checked_in: false,
            checked_in_at: None,
            checked_in_by: None,
            checked_in_ip: None,
            checked_in_ip_status: None,
            seat_id: None,
            deposit_paid: if paid { deposit_required } else { 0 },
            deposit_required,
            penalty_total: 0,
            deposit_status: if paid { "PAID".to_string() } else { "UNPAID".to_string() },
            wins: 0,
            losses: 0,
            points: 0,
            roster,
        });
    }

    let report = ImportValidationReport {
        imported_count: imported_teams.len(),
        duplicate_student_ids,
        duplicate_uids,
        invalid_riot_ids,
        warnings,
    };

    Ok((imported_teams, report))
}

/// Smart Random Draw: assigns teams evenly into groups while minimizing same-faculty collisions
pub fn run_smart_random_draw(
    teams: &mut [Team],
    group_count: u32,
    anti_same_faculty: bool,
) -> (Option<String>, Option<String>) {
    let group_names: Vec<String> = (0..group_count.clamp(1, 8))
        .map(|i| ((b'A' + i as u8) as char).to_string())
        .collect();

    let mut rng = rand::thread_rng();
    let mut indices: Vec<usize> = (0..teams.len()).collect();
    indices.shuffle(&mut rng);

    let mut group_faculties: HashMap<String, HashSet<String>> = HashMap::new();
    let mut group_counts: HashMap<String, u32> = HashMap::new();
    for g in &group_names {
        group_faculties.insert(g.clone(), HashSet::new());
        group_counts.insert(g.clone(), 0);
    }

    let mut last_team = None;
    let mut last_group = None;

    for idx in indices {
        let fac = teams[idx].faculty.trim().to_lowercase();
        let chosen_group = group_names
            .iter()
            .min_by_key(|g| {
                let count = *group_counts.get(*g).unwrap_or(&0);
                let has_same_fac = if anti_same_faculty
                    && !fac.is_empty()
                    && group_faculties
                        .get(*g)
                        .map(|s| s.contains(&fac))
                        .unwrap_or(false)
                {
                    100
                } else {
                    0
                };
                count + has_same_fac
            })
            .cloned()
            .unwrap_or_else(|| "A".to_string());

        let seed = *group_counts.get(&chosen_group).unwrap_or(&0) + 1;
        group_counts.insert(chosen_group.clone(), seed);
        if !fac.is_empty() {
            if let Some(set) = group_faculties.get_mut(&chosen_group) {
                set.insert(fac);
            }
        }

        teams[idx].group = chosen_group.clone();
        teams[idx].seed = seed;
        teams[idx].code = format!("{}{}", chosen_group, seed);

        last_team = Some(format!("[{}] {}", teams[idx].short_tag, teams[idx].name));
        last_group = Some(chosen_group);
    }

    (last_team, last_group)
}

/// Wrapper kept for backward compatibility (defaults to Double Elimination)
pub fn rebuild_brackets_from_teams(teams: &[Team], group_count: u32, default_bo: u32) -> Vec<MatchNode> {
    rebuild_matches_for_format(teams, group_count, default_bo, "DE")
}

/// Format-aware tournament schedule / bracket builder:
/// - "DE": Double Elimination (Upper + Lower + Grand Final)
/// - "SE": Single Elimination (Knockout tree per group + Grand Final)
/// - "RR": Round Robin (Circle-method group stage matches)
/// - "SWISS": Swiss System Round 1 pairings (0-0), expandable via generate_next_swiss_round()
pub fn rebuild_matches_for_format(
    teams: &[Team],
    group_count: u32,
    default_bo: u32,
    format: &str,
) -> Vec<MatchNode> {
    let fmt = format.trim().to_uppercase();
    match fmt.as_str() {
        "RR" | "ROUND_ROBIN" => build_round_robin_matches(teams, group_count, default_bo),
        "SWISS" => build_swiss_round1_matches(teams, default_bo),
        "SE" | "SINGLE_ELIM" => build_single_elim_matches(teams, group_count, default_bo),
        _ => build_double_elim_matches(teams, group_count, default_bo),
    }
}

fn build_round_robin_matches(teams: &[Team], group_count: u32, default_bo: u32) -> Vec<MatchNode> {
    let mut matches = Vec::new();
    let group_names: Vec<String> = (0..group_count.clamp(1, 8))
        .map(|i| ((b'A' + i as u8) as char).to_string())
        .collect();

    for g in &group_names {
        let mut gt: Vec<Option<String>> = teams
            .iter()
            .filter(|t| &t.group == g)
            .map(|t| Some(t.id.clone()))
            .collect();
        if gt.len() < 2 {
            continue;
        }
        if gt.len() % 2 == 1 {
            gt.push(None); // BYE slot
        }
        let n = gt.len();
        let rounds = n - 1;
        let gl = g.to_lowercase();
        let mut rotating = gt;

        for r in 0..rounds {
            let mut slot = 0u32;
            for i in 0..(n / 2) {
                let a = rotating[i].clone();
                let b = rotating[n - 1 - i].clone();
                if a.is_some() && b.is_some() {
                    slot += 1;
                    let hr = 9 + (r / 2);
                    let min = (r % 2) * 30 + (slot as usize * 5) % 25;
                    matches.push(MatchNode {
                        id: format!("m-{}-rr{}-{}", gl, r + 1, slot),
                        code: format!("{}-RR{}-{:02}", g, r + 1, slot),
                        group: g.clone(),
                        bracket_side: "ROUND_ROBIN".to_string(),
                        round: (r + 1) as u32,
                        slot_index: slot - 1,
                        round_label: format!("Vòng {} · Bảng {}", r + 1, g),
                        team_a_id: a,
                        team_b_id: b,
                        score_a: 0,
                        score_b: 0,
                        best_of: default_bo,
                        status: "SCHEDULED".to_string(),
                        seat_code: Some(format!("Bàn {}{}", g, slot)),
                        scheduled_time: format!("{:02}:{:02}", hr, min),
                        winner_id: None,
                        next_win_match_id: None,
                        next_win_slot: None,
                        next_lose_match_id: None,
                        next_lose_slot: None,
                        proof_image: None,
                        updated_by: None,
                        map_scores: Vec::new(),
                        picked_heroes_a: Vec::new(),
                        picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
                    });
                }
            }
            // Rotate all except index 0
            if n > 2 {
                let last = rotating.pop().unwrap();
                rotating.insert(1, last);
            }
        }
    }
    matches
}

fn build_swiss_round1_matches(teams: &[Team], default_bo: u32) -> Vec<MatchNode> {
    let mut active: Vec<&Team> = teams.iter().collect();
    active.sort_by_key(|t| (t.group.clone(), t.seed));
    let mut matches = Vec::new();
    let pair_count = active.len() / 2;
    for i in 0..pair_count {
        let a = &active[i * 2];
        let b = &active[i * 2 + 1];
        matches.push(MatchNode {
            id: format!("m-sw-r1-{}", i + 1),
            code: format!("SW1-{:02}", i + 1),
            group: "SWISS".to_string(),
            bracket_side: "SWISS".to_string(),
            round: 1,
            slot_index: i as u32,
            round_label: "Vòng 1 · Swiss (0-0)".to_string(),
            team_a_id: Some(a.id.clone()),
            team_b_id: Some(b.id.clone()),
            score_a: 0,
            score_b: 0,
            best_of: default_bo,
            status: "SCHEDULED".to_string(),
            seat_code: Some(format!("Bàn S{}", i + 1)),
            scheduled_time: format!("09:{:02}", (i * 5) % 55),
            winner_id: None,
            next_win_match_id: None,
            next_win_slot: None,
            next_lose_match_id: None,
            next_lose_slot: None,
            proof_image: None,
            updated_by: None,
            map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
        });
    }
    matches
}

pub fn generate_next_swiss_round(
    teams: &[Team],
    existing_matches: &[MatchNode],
    default_bo: u32,
) -> Vec<MatchNode> {
    let max_round = existing_matches
        .iter()
        .filter(|m| m.bracket_side == "SWISS")
        .map(|m| m.round)
        .max()
        .unwrap_or(0);
    let next_round = max_round + 1;

    // Tally wins & losses from completed Swiss matches + track played pairs
    let mut wins: HashMap<String, u32> = HashMap::new();
    let mut losses: HashMap<String, u32> = HashMap::new();
    let mut played: HashSet<(String, String)> = HashSet::new();

    for m in existing_matches.iter().filter(|m| m.bracket_side == "SWISS") {
        if let (Some(a), Some(b)) = (&m.team_a_id, &m.team_b_id) {
            played.insert((a.clone(), b.clone()));
            played.insert((b.clone(), a.clone()));
            if m.status == "COMPLETED" {
                if let Some(ref w) = m.winner_id {
                    *wins.entry(w.clone()).or_insert(0) += 1;
                    let loser = if w == a { b } else { a };
                    *losses.entry(loser.clone()).or_insert(0) += 1;
                }
            }
        }
    }

    // Active teams (not yet 3-0 or 0-3 eliminated in standard 3-win Swiss)
    let mut pool: Vec<&Team> = teams
        .iter()
        .filter(|t| {
            let w = *wins.get(&t.id).unwrap_or(&0);
            let l = *losses.get(&t.id).unwrap_or(&0);
            w < 3 && l < 3
        })
        .collect();

    // Sort by (wins desc, losses asc, seed asc) so same-record teams pair together
    pool.sort_by(|a, b| {
        let wa = *wins.get(&a.id).unwrap_or(&0);
        let wb = *wins.get(&b.id).unwrap_or(&0);
        let la = *losses.get(&a.id).unwrap_or(&0);
        let lb = *losses.get(&b.id).unwrap_or(&0);
        wb.cmp(&wa).then_with(|| la.cmp(&lb)).then_with(|| a.seed.cmp(&b.seed))
    });

    let mut used = HashSet::new();
    let mut new_matches = Vec::new();
    let mut slot = 0u32;

    for i in 0..pool.len() {
        let a = pool[i];
        if used.contains(&a.id) {
            continue;
        }
        // Prefer opponent not played yet
        let mut chosen: Option<&Team> = None;
        for j in (i + 1)..pool.len() {
            let b = pool[j];
            if !used.contains(&b.id) && !played.contains(&(a.id.clone(), b.id.clone())) {
                chosen = Some(b);
                break;
            }
        }
        // Fallback to first available opponent if rematch unavoidable
        if chosen.is_none() {
            for j in (i + 1)..pool.len() {
                let b = pool[j];
                if !used.contains(&b.id) {
                    chosen = Some(b);
                    break;
                }
            }
        }
        if let Some(b) = chosen {
            used.insert(a.id.clone());
            used.insert(b.id.clone());
            slot += 1;
            let wa = *wins.get(&a.id).unwrap_or(&0);
            let la = *losses.get(&a.id).unwrap_or(&0);
            new_matches.push(MatchNode {
                id: format!("m-sw-r{}-{}", next_round, slot),
                code: format!("SW{}-{:02}", next_round, slot),
                group: "SWISS".to_string(),
                bracket_side: "SWISS".to_string(),
                round: next_round,
                slot_index: slot - 1,
                round_label: format!("Vòng {} · Nhánh ({}-{})", next_round, wa, la),
                team_a_id: Some(a.id.clone()),
                team_b_id: Some(b.id.clone()),
                score_a: 0,
                score_b: 0,
                best_of: if wa == 2 || la == 2 { 3 } else { default_bo },
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("Bàn S{}", slot)),
                scheduled_time: format!("{:02}:{:02}", 9 + next_round, (slot * 5) % 55),
                winner_id: None,
                next_win_match_id: None,
                next_win_slot: None,
                next_lose_match_id: None,
                next_lose_slot: None,
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }
    }
    new_matches
}

fn build_single_elim_matches(teams: &[Team], group_count: u32, default_bo: u32) -> Vec<MatchNode> {
    let mut matches = Vec::new();
    let group_names: Vec<String> = (0..group_count.clamp(1, 8))
        .map(|i| ((b'A' + i as u8) as char).to_string())
        .collect();

    for g in &group_names {
        let mut gt: Vec<&Team> = teams.iter().filter(|t| &t.group == g).collect();
        gt.sort_by_key(|t| t.seed);
        let gl = g.to_lowercase();

        // R1 (Tứ kết bảng — 4 trận)
        for i in 0..4usize {
            let m_idx = i + 1;
            matches.push(MatchNode {
                id: format!("m-{}-u1-{}", gl, m_idx),
                code: format!("{}-QF-0{}", g, m_idx),
                group: g.clone(),
                bracket_side: "UPPER".to_string(),
                round: 1,
                slot_index: i as u32,
                round_label: "Vòng 1 · Loại trực tiếp".to_string(),
                team_a_id: gt.get(i * 2).map(|t| t.id.clone()),
                team_b_id: gt.get(i * 2 + 1).map(|t| t.id.clone()),
                score_a: 0,
                score_b: 0,
                best_of: default_bo,
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("{}{} – {}{}", g, i * 2 + 1, g, i * 2 + 2)),
                scheduled_time: format!("09:{:02}", m_idx * 10),
                winner_id: None,
                next_win_match_id: Some(format!("m-{}-u2-{}", gl, (i / 2) + 1)),
                next_win_slot: Some(if i % 2 == 0 { "A" } else { "B" }.to_string()),
                next_lose_match_id: None,
                next_lose_slot: None,
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }

        // R2 (Bán kết bảng — 2 trận)
        for i in 0..2usize {
            let m_idx = i + 1;
            matches.push(MatchNode {
                id: format!("m-{}-u2-{}", gl, m_idx),
                code: format!("{}-SF-0{}", g, m_idx),
                group: g.clone(),
                bracket_side: "UPPER".to_string(),
                round: 2,
                slot_index: i as u32,
                round_label: "Bán kết Bảng".to_string(),
                team_a_id: None,
                team_b_id: None,
                score_a: 0,
                score_b: 0,
                best_of: default_bo.max(3),
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("{}{} – {}{}", g, i * 2 + 1, g, i * 2 + 2)),
                scheduled_time: "10:30".to_string(),
                winner_id: None,
                next_win_match_id: Some(format!("m-{}-u3-1", gl)),
                next_win_slot: Some(if i == 0 { "A" } else { "B" }.to_string()),
                next_lose_match_id: None,
                next_lose_slot: None,
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }

        // R3 (Chung kết bảng — 1 trận)
        matches.push(MatchNode {
            id: format!("m-{}-u3-1", gl),
            code: format!("{}-FIN-01", g),
            group: g.clone(),
            bracket_side: "UPPER".to_string(),
            round: 3,
            slot_index: 0,
            round_label: "Chung kết Bảng".to_string(),
            team_a_id: None,
            team_b_id: None,
            score_a: 0,
            score_b: 0,
            best_of: 3,
            status: "SCHEDULED".to_string(),
            seat_code: Some(format!("STAGE {}", g)),
            scheduled_time: "11:45".to_string(),
            winner_id: None,
            next_win_match_id: Some("m-grand-final".to_string()),
            next_win_slot: Some(if g == "A" || g == "B" { "A" } else { "B" }.to_string()),
            next_lose_match_id: None,
            next_lose_slot: None,
            proof_image: None,
            updated_by: None,
            map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
        });
    }

    matches.push(MatchNode {
        id: "m-grand-final".to_string(),
        code: "GF-01".to_string(),
        group: "PLAYOFFS".to_string(),
        bracket_side: "GRAND_FINAL".to_string(),
        round: 4,
        slot_index: 0,
        round_label: "Chung kết Tổng (BO5)".to_string(),
        team_a_id: None,
        team_b_id: None,
        score_a: 0,
        score_b: 0,
        best_of: 5,
        status: "SCHEDULED".to_string(),
        seat_code: Some("MAIN STAGE".to_string()),
        scheduled_time: "16:30".to_string(),
        winner_id: None,
        next_win_match_id: None,
        next_win_slot: None,
        next_lose_match_id: None,
        next_lose_slot: None,
        proof_image: None,
        updated_by: None,
        map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
    });
    matches
}

fn build_double_elim_matches(teams: &[Team], group_count: u32, default_bo: u32) -> Vec<MatchNode> {
    let mut matches = Vec::new();
    let group_names: Vec<String> = (0..group_count.clamp(1, 8))
        .map(|i| ((b'A' + i as u8) as char).to_string())
        .collect();

    for g in &group_names {
        let mut gt: Vec<&Team> = teams.iter().filter(|t| &t.group == g).collect();
        gt.sort_by_key(|t| t.seed);
        let gl = g.to_lowercase();

        // Upper R1 (4 matches)
        for i in 0..4usize {
            let m_idx = i + 1;
            let t_a = gt.get(i * 2).map(|t| t.id.clone());
            let t_b = gt.get(i * 2 + 1).map(|t| t.id.clone());
            matches.push(MatchNode {
                id: format!("m-{}-u1-{}", gl, m_idx),
                code: format!("{}-UB1-0{}", g, m_idx),
                group: g.clone(),
                bracket_side: "UPPER".to_string(),
                round: 1,
                slot_index: i as u32,
                round_label: "Vòng 1 · Nhánh Thắng".to_string(),
                team_a_id: t_a,
                team_b_id: t_b,
                score_a: 0,
                score_b: 0,
                best_of: default_bo,
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("{}{} – {}{}", g, i * 2 + 1, g, i * 2 + 2)),
                scheduled_time: format!("09:{:02}", m_idx * 10),
                winner_id: None,
                next_win_match_id: Some(format!("m-{}-u2-{}", gl, (i / 2) + 1)),
                next_win_slot: Some(if i % 2 == 0 { "A" } else { "B" }.to_string()),
                next_lose_match_id: Some(format!("m-{}-l1-{}", gl, (i / 2) + 1)),
                next_lose_slot: Some(if i % 2 == 0 { "A" } else { "B" }.to_string()),
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }

        // Upper R2 (2 matches)
        for i in 0..2usize {
            let m_idx = i + 1;
            matches.push(MatchNode {
                id: format!("m-{}-u2-{}", gl, m_idx),
                code: format!("{}-UB2-0{}", g, m_idx),
                group: g.clone(),
                bracket_side: "UPPER".to_string(),
                round: 2,
                slot_index: i as u32,
                round_label: "Bán kết Nhánh Thắng".to_string(),
                team_a_id: None,
                team_b_id: None,
                score_a: 0,
                score_b: 0,
                best_of: default_bo,
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("{}{} – {}{}", g, i * 2 + 1, g, i * 2 + 2)),
                scheduled_time: "10:30".to_string(),
                winner_id: None,
                next_win_match_id: Some(format!("m-{}-u3-1", gl)),
                next_win_slot: Some(if i == 0 { "A" } else { "B" }.to_string()),
                next_lose_match_id: Some(format!("m-{}-l2-{}", gl, m_idx)),
                next_lose_slot: Some("A".to_string()),
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }

        // Upper Final (1 match)
        matches.push(MatchNode {
            id: format!("m-{}-u3-1", gl),
            code: format!("{}-UBF-01", g),
            group: g.clone(),
            bracket_side: "UPPER".to_string(),
            round: 3,
            slot_index: 0,
            round_label: "Chung kết Nhánh Thắng".to_string(),
            team_a_id: None,
            team_b_id: None,
            score_a: 0,
            score_b: 0,
            best_of: 3,
            status: "SCHEDULED".to_string(),
            seat_code: Some(format!("STAGE {}", g)),
            scheduled_time: "11:45".to_string(),
            winner_id: None,
            next_win_match_id: Some("m-grand-final".to_string()),
            next_win_slot: Some(if g == "A" || g == "B" { "A" } else { "B" }.to_string()),
            next_lose_match_id: Some(format!("m-{}-l3-1", gl)),
            next_lose_slot: Some("A".to_string()),
            proof_image: None,
            updated_by: None,
            map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
        });

        // Lower R1 (2 matches)
        for i in 0..2usize {
            let m_idx = i + 1;
            matches.push(MatchNode {
                id: format!("m-{}-l1-{}", gl, m_idx),
                code: format!("{}-LB1-0{}", g, m_idx),
                group: g.clone(),
                bracket_side: "LOWER".to_string(),
                round: 1,
                slot_index: i as u32,
                round_label: "Vòng 1 · Nhánh Thua".to_string(),
                team_a_id: None,
                team_b_id: None,
                score_a: 0,
                score_b: 0,
                best_of: 1,
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("{}{} – {}{}", g, 7 + i * 2, g, 8 + i * 2)),
                scheduled_time: "10:45".to_string(),
                winner_id: None,
                next_win_match_id: Some(format!("m-{}-l2-{}", gl, m_idx)),
                next_win_slot: Some("B".to_string()),
                next_lose_match_id: None,
                next_lose_slot: None,
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }

        // Lower R2 (2 matches)
        for i in 0..2usize {
            let m_idx = i + 1;
            matches.push(MatchNode {
                id: format!("m-{}-l2-{}", gl, m_idx),
                code: format!("{}-LB2-0{}", g, m_idx),
                group: g.clone(),
                bracket_side: "LOWER".to_string(),
                round: 2,
                slot_index: i as u32,
                round_label: "Vòng 2 · Nhánh Thua".to_string(),
                team_a_id: None,
                team_b_id: None,
                score_a: 0,
                score_b: 0,
                best_of: 1,
                status: "SCHEDULED".to_string(),
                seat_code: Some(format!("{}{} – {}{}", g, 11 + i, g, 12 + i)),
                scheduled_time: "11:30".to_string(),
                winner_id: None,
                next_win_match_id: Some(format!("m-{}-l3-1", gl)),
                next_win_slot: Some(if i == 0 { "A" } else { "B" }.to_string()),
                next_lose_match_id: None,
                next_lose_slot: None,
                proof_image: None,
                updated_by: None,
                map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
            });
        }

        // Lower Final (1 match)
        matches.push(MatchNode {
            id: format!("m-{}-l3-1", gl),
            code: format!("{}-LBF-01", g),
            group: g.clone(),
            bracket_side: "LOWER".to_string(),
            round: 3,
            slot_index: 0,
            round_label: "Chung kết Nhánh Thua".to_string(),
            team_a_id: None,
            team_b_id: None,
            score_a: 0,
            score_b: 0,
            best_of: 3,
            status: "SCHEDULED".to_string(),
            seat_code: Some(format!("{}1 – {}2", g, g)),
            scheduled_time: "13:30".to_string(),
            winner_id: None,
            next_win_match_id: None,
            next_win_slot: None,
            next_lose_match_id: None,
            next_lose_slot: None,
            proof_image: None,
            updated_by: None,
            map_scores: Vec::new(),
            picked_heroes_a: Vec::new(),
            picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
        });
    }

    matches.push(MatchNode {
        id: "m-grand-final".to_string(),
        code: "GF-01".to_string(),
        group: "PLAYOFFS".to_string(),
        bracket_side: "GRAND_FINAL".to_string(),
        round: 4,
        slot_index: 0,
        round_label: "Chung kết Tổng (BO5)".to_string(),
        team_a_id: None,
        team_b_id: None,
        score_a: 0,
        score_b: 0,
        best_of: 5,
        status: "SCHEDULED".to_string(),
        seat_code: Some("MAIN STAGE".to_string()),
        scheduled_time: "16:30".to_string(),
        winner_id: None,
        next_win_match_id: None,
        next_win_slot: None,
        next_lose_match_id: None,
        next_lose_slot: None,
        proof_image: None,
        updated_by: None,
        map_scores: Vec::new(),
        picked_heroes_a: Vec::new(),
        picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
    });

    matches
}

fn make_playoff_node(
    id: &str,
    code: &str,
    bracket_side: &str,
    round: u32,
    slot_index: u32,
    round_label: &str,
    team_a_id: Option<String>,
    team_b_id: Option<String>,
    best_of: u32,
    next_win: Option<(&str, &str)>,
    next_lose: Option<(&str, &str)>,
) -> MatchNode {
    MatchNode {
        id: id.to_string(),
        code: code.to_string(),
        group: "PLAYOFFS".to_string(),
        bracket_side: bracket_side.to_string(),
        round,
        slot_index,
        round_label: round_label.to_string(),
        team_a_id,
        team_b_id,
        score_a: 0,
        score_b: 0,
        best_of,
        status: "SCHEDULED".to_string(),
        seat_code: Some("MAIN STAGE".to_string()),
        scheduled_time: "PLAYOFFS".to_string(),
        winner_id: None,
        next_win_match_id: next_win.map(|(m, _)| m.to_string()),
        next_win_slot: next_win.map(|(_, s)| s.to_string()),
        next_lose_match_id: next_lose.map(|(m, _)| m.to_string()),
        next_lose_slot: next_lose.map(|(_, s)| s.to_string()),
        proof_image: None,
        updated_by: None,
        map_scores: Vec::new(),
        picked_heroes_a: Vec::new(),
        picked_heroes_b: Vec::new(),
        version: 0,
        last_idempotency_key: None,
        outcome_type: None,
    }
}

/// Builds a complete Stage 2 Playoff bracket (`group = "PLAYOFFS"`) from pre-seeded team IDs.
/// Supports:
/// - 4 teams: "SE" (2 SF -> GF), "DE" (2 UB SF -> UB Final + LB R1 -> LB Final -> GF),
///            "PAGE_DE" (AoV ĐTDV style: #1 vs #2 UB Final, #3 vs #4 LB R1 -> LB Final -> GF)
/// - 8 teams: "SE" (4 QF -> 2 SF -> GF), "DE" (4 UB QF -> 2 UB SF -> UB Final + 2 LB R1 -> 2 LB R2 -> LB Final -> GF)
pub fn build_playoff_matches(
    seeded_team_ids: &[String],
    playoff_format: &str,
    default_bo: u32,
    final_bo: u32,
) -> Vec<MatchNode> {
    let bo = default_bo.clamp(1, 7);
    let f_bo = final_bo.clamp(1, 7);
    let fmt = playoff_format.trim().to_uppercase();
    let get = |idx: usize| -> Option<String> { seeded_team_ids.get(idx).cloned() };
    let mut out = Vec::new();

    if seeded_team_ids.len() <= 4 {
        if fmt == "SE" {
            // 4-team Single Elimination: 2 Semifinals (round 2) -> Grand Final (round 3)
            out.push(make_playoff_node(
                "po-u2-1", "PO-SF1", "UPPER", 2, 0, "Bán kết 1 (Playoffs)",
                get(0), get(1), bo, Some(("po-gf", "A")), None,
            ));
            out.push(make_playoff_node(
                "po-u2-2", "PO-SF2", "UPPER", 2, 1, "Bán kết 2 (Playoffs)",
                get(2), get(3), bo, Some(("po-gf", "B")), None,
            ));
            out.push(make_playoff_node(
                "po-gf", "PO-GF", "GRAND_FINAL", 3, 0, &format!("Chung kết Tổng (BO{})", f_bo),
                None, None, f_bo, None, None,
            ));
        } else if fmt == "PAGE_DE" {
            // 4-team Page Playoff (ĐTDV / AoV): #1 vs #2 (UB Final), #3 vs #4 (LB R1) -> LB Final -> Grand Final
            out.push(make_playoff_node(
                "po-u3-1", "PO-UBF", "UPPER", 3, 0, "Chung kết Nhánh Thắng (#1 vs #2)",
                get(0), get(1), bo, Some(("po-gf", "A")), Some(("po-l3-1", "A")),
            ));
            out.push(make_playoff_node(
                "po-l1-1", "PO-LB1", "LOWER", 1, 0, "Vòng 1 Nhánh Thua (#3 vs #4)",
                get(2), get(3), bo, Some(("po-l3-1", "B")), None,
            ));
            out.push(make_playoff_node(
                "po-l3-1", "PO-LBF", "LOWER", 3, 0, "Chung kết Nhánh Thua",
                None, None, bo, Some(("po-gf", "B")), None,
            ));
            out.push(make_playoff_node(
                "po-gf", "PO-GF", "GRAND_FINAL", 4, 0, &format!("Chung kết Tổng (BO{})", f_bo),
                None, None, f_bo, None, None,
            ));
        } else {
            // 4-team Classic Double Elimination
            out.push(make_playoff_node(
                "po-u2-1", "PO-UBSF1", "UPPER", 2, 0, "Bán kết Nhánh Thắng 1",
                get(0), get(1), bo, Some(("po-u3-1", "A")), Some(("po-l1-1", "A")),
            ));
            out.push(make_playoff_node(
                "po-u2-2", "PO-UBSF2", "UPPER", 2, 1, "Bán kết Nhánh Thắng 2",
                get(2), get(3), bo, Some(("po-u3-1", "B")), Some(("po-l1-1", "B")),
            ));
            out.push(make_playoff_node(
                "po-u3-1", "PO-UBF", "UPPER", 3, 0, "Chung kết Nhánh Thắng",
                None, None, bo, Some(("po-gf", "A")), Some(("po-l3-1", "A")),
            ));
            out.push(make_playoff_node(
                "po-l1-1", "PO-LB1", "LOWER", 1, 0, "Vòng 1 Nhánh Thua",
                None, None, bo, Some(("po-l3-1", "B")), None,
            ));
            out.push(make_playoff_node(
                "po-l3-1", "PO-LBF", "LOWER", 3, 0, "Chung kết Nhánh Thua",
                None, None, bo, Some(("po-gf", "B")), None,
            ));
            out.push(make_playoff_node(
                "po-gf", "PO-GF", "GRAND_FINAL", 4, 0, &format!("Chung kết Tổng (BO{})", f_bo),
                None, None, f_bo, None, None,
            ));
        }
        return out;
    }

    // 8-team Playoff Bracket (SE or DE)
    if fmt == "SE" {
        for i in 0..4usize {
            let m_idx = i + 1;
            let next_sf = if i < 2 { "po-u2-1" } else { "po-u2-2" };
            let slot = if i % 2 == 0 { "A" } else { "B" };
            out.push(make_playoff_node(
                &format!("po-u1-{}", m_idx),
                &format!("PO-QF{}", m_idx),
                "UPPER",
                1,
                i as u32,
                &format!("Tứ kết {} (Playoffs)", m_idx),
                get(i * 2),
                get(i * 2 + 1),
                bo,
                Some((next_sf, slot)),
                None,
            ));
        }
        for i in 0..2usize {
            let m_idx = i + 1;
            let slot = if i == 0 { "A" } else { "B" };
            out.push(make_playoff_node(
                &format!("po-u2-{}", m_idx),
                &format!("PO-SF{}", m_idx),
                "UPPER",
                2,
                i as u32,
                &format!("Bán kết {} (Playoffs)", m_idx),
                None,
                None,
                bo,
                Some(("po-gf", slot)),
                None,
            ));
        }
        out.push(make_playoff_node(
            "po-gf", "PO-GF", "GRAND_FINAL", 3, 0, &format!("Chung kết Tổng (BO{})", f_bo),
            None, None, f_bo, None, None,
        ));
    } else {
        // 8-team Double Elimination
        for i in 0..4usize {
            let m_idx = i + 1;
            let next_ub = if i < 2 { "po-u2-1" } else { "po-u2-2" };
            let next_lb = if i < 2 { "po-l1-1" } else { "po-l1-2" };
            let slot = if i % 2 == 0 { "A" } else { "B" };
            out.push(make_playoff_node(
                &format!("po-u1-{}", m_idx),
                &format!("PO-UB1-0{}", m_idx),
                "UPPER",
                1,
                i as u32,
                &format!("Tứ kết Nhánh Thắng {}", m_idx),
                get(i * 2),
                get(i * 2 + 1),
                bo,
                Some((next_ub, slot)),
                Some((next_lb, slot)),
            ));
        }
        for i in 0..2usize {
            let m_idx = i + 1;
            let slot = if i == 0 { "A" } else { "B" };
            let drop_lb = if i == 0 { "po-l2-2" } else { "po-l2-1" }; // cross-drop to avoid rematches
            out.push(make_playoff_node(
                &format!("po-u2-{}", m_idx),
                &format!("PO-UB2-0{}", m_idx),
                "UPPER",
                2,
                i as u32,
                &format!("Bán kết Nhánh Thắng {}", m_idx),
                None,
                None,
                bo,
                Some(("po-u3-1", slot)),
                Some((drop_lb, "A")),
            ));
        }
        out.push(make_playoff_node(
            "po-u3-1", "PO-UBF", "UPPER", 3, 0, "Chung kết Nhánh Thắng",
            None, None, bo, Some(("po-gf", "A")), Some(("po-l3-1", "A")),
        ));
        for i in 0..2usize {
            let m_idx = i + 1;
            out.push(make_playoff_node(
                &format!("po-l1-{}", m_idx),
                &format!("PO-LB1-0{}", m_idx),
                "LOWER",
                1,
                i as u32,
                &format!("Vòng 1 Nhánh Thua {}", m_idx),
                None,
                None,
                bo,
                Some((if i == 0 { "po-l2-1" } else { "po-l2-2" }, "B")),
                None,
            ));
        }
        for i in 0..2usize {
            let m_idx = i + 1;
            let slot = if i == 0 { "A" } else { "B" };
            out.push(make_playoff_node(
                &format!("po-l2-{}", m_idx),
                &format!("PO-LB2-0{}", m_idx),
                "LOWER",
                2,
                i as u32,
                &format!("Tứ kết Nhánh Thua {}", m_idx),
                None,
                None,
                bo,
                Some(("po-l3-1", slot)),
                None,
            ));
        }
        out.push(make_playoff_node(
            "po-l3-1", "PO-LBF", "LOWER", 3, 0, "Chung kết Nhánh Thua",
            None, None, bo, Some(("po-gf", "B")), None,
        ));
        out.push(make_playoff_node(
            "po-gf", "PO-GF", "GRAND_FINAL", 4, 0, &format!("Chung kết Tổng (BO{})", f_bo),
            None, None, f_bo, None, None,
        ));
    }

    out
}

/// Generates standard tournament fold seeding order for power-of-two bracket sizes (4, 8, 16, 32, 64).
/// Guarantees Seed #1 vs Seed #N, Seed #2 vs Seed #(N-1), so all Byes go strictly to top seeds
/// with ZERO Bye-vs-Bye pairs.
pub fn generate_seed_order(bracket_size: usize) -> Vec<usize> {
    if bracket_size <= 1 {
        return vec![1];
    }
    let mut order = vec![1usize, 2usize];
    let mut size = 2usize;
    while size < bracket_size {
        let next_size = size * 2;
        let mut next = Vec::with_capacity(next_size);
        for &seed in &order {
            next.push(seed);
            next.push(next_size + 1 - seed);
        }
        order = next;
        size = next_size;
    }
    order
}

/// Builds a generalized Single or Double Elimination bracket for ANY odd/even team count (e.g. 19, 27, 30 in 32-bracket).
/// Top `bracket_size - N` seeds receive automatic Round 1 Byes and immediately advance to Round 2.
pub fn build_seeded_elim_with_byes(
    seeded_team_ids: &[String],
    double_elim: bool,
    default_bo: u32,
) -> Vec<MatchNode> {
    let n = seeded_team_ids.len();
    if n < 2 {
        return Vec::new();
    }
    let bracket_size = n.next_power_of_two().clamp(2, 64);
    let total_ub_rounds = (bracket_size as f64).log2() as u32;
    let seed_order = generate_seed_order(bracket_size);
    let bo = default_bo.clamp(1, 7);

    let mut nodes: Vec<MatchNode> = Vec::new();

    // 1. Build Upper Bracket rounds 1..=total_ub_rounds
    for r in 1..=total_ub_rounds {
        let match_count = bracket_size >> r;
        for s in 0..match_count {
            let id = format!("elim-u{}-{}", r, s + 1);
            let code = format!("UB-R{}-M{}", r, s + 1);
            let next_win = if r < total_ub_rounds {
                Some((
                    format!("elim-u{}-{}", r + 1, (s / 2) + 1),
                    if s % 2 == 0 { "A" } else { "B" },
                ))
            } else if double_elim {
                Some(("elim-gf".to_string(), "A"))
            } else {
                None
            };
            let next_lose = if double_elim {
                let lb_r = if r == 1 { 1 } else { (r - 1) * 2 };
                // Cross-drop index flip on R2+ to avoid immediate rematches
                let lb_slot_idx = if r == 1 {
                    s / 2
                } else {
                    match_count.saturating_sub(1).saturating_sub(s)
                };
                let lb_slot_side = if r == 1 {
                    if s % 2 == 0 { "A" } else { "B" }
                } else {
                    "A"
                };
                Some((format!("elim-l{}-{}", lb_r, lb_slot_idx + 1), lb_slot_side))
            } else {
                None
            };

            let (team_a, team_b) = if r == 1 {
                let seed_a = seed_order[s * 2];
                let seed_b = seed_order[s * 2 + 1];
                (
                    seeded_team_ids.get(seed_a - 1).cloned(),
                    seeded_team_ids.get(seed_b - 1).cloned(),
                )
            } else {
                (None, None)
            };

            let mut node = make_playoff_node(
                &id,
                &code,
                if !double_elim && r == total_ub_rounds {
                    "GRAND_FINAL"
                } else {
                    "UPPER"
                },
                r,
                s as u32,
                &format!("Vòng {} Nhánh Thắng", r),
                team_a,
                team_b,
                bo,
                next_win.as_ref().map(|(nid, sl)| (nid.as_str(), *sl)),
                next_lose.as_ref().map(|(nid, sl)| (nid.as_str(), *sl)),
            );

            // Auto-complete Round 1 Bye matches (top seed vs empty slot)
            if r == 1 && node.team_a_id.is_some() && node.team_b_id.is_none() {
                node.status = "COMPLETED".to_string();
                node.winner_id = node.team_a_id.clone();
                node.outcome_type = Some("BYE".to_string());
                node.round_label = "Miễn đấu (BYE)".to_string();
            } else if r == 1 && node.team_b_id.is_some() && node.team_a_id.is_none() {
                node.status = "COMPLETED".to_string();
                node.winner_id = node.team_b_id.clone();
                node.outcome_type = Some("BYE".to_string());
                node.round_label = "Miễn đấu (BYE)".to_string();
            }
            nodes.push(node);
        }
    }

    // 2. Propagate Round 1 Bye winners directly into Round 2 slots
    let bye_advances: Vec<(String, String, String)> = nodes
        .iter()
        .filter(|m| m.round == 1 && m.outcome_type.as_deref() == Some("BYE"))
        .filter_map(|m| {
            Some((
                m.next_win_match_id.clone()?,
                m.next_win_slot.clone()?,
                m.winner_id.clone()?,
            ))
        })
        .collect();
    for (target_id, slot, winner_id) in bye_advances {
        if let Some(target) = nodes.iter_mut().find(|m| m.id == target_id) {
            if slot == "A" {
                target.team_a_id = Some(winner_id);
            } else {
                target.team_b_id = Some(winner_id);
            }
        }
    }

    if double_elim {
        nodes.push(make_playoff_node(
            "elim-gf",
            "GF-01",
            "GRAND_FINAL",
            total_ub_rounds + 1,
            0,
            "Chung kết Tổng",
            None,
            None,
            bo.max(5),
            None,
            None,
        ));
    }

    nodes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_27_teams_in_32_bracket_byes_go_strictly_to_top_5_seeds() {
        let ids: Vec<String> = (1..=27).map(|i| format!("seed-{}", i)).collect();
        let matches = build_seeded_elim_with_byes(&ids, true, 3);
        let r1: Vec<&MatchNode> = matches.iter().filter(|m| m.bracket_side == "UPPER" && m.round == 1).collect();
        assert_eq!(r1.len(), 16);

        let byes: Vec<&MatchNode> = r1.iter().copied().filter(|m| m.outcome_type.as_deref() == Some("BYE")).collect();
        assert_eq!(byes.len(), 5, "27 teams in 32-bracket must yield exactly 5 Byes");

        // Zero Bye-vs-Bye pairs
        for m in &r1 {
            assert!(m.team_a_id.is_some() || m.team_b_id.is_some(), "Found Bye-vs-Bye match {}", m.code);
        }

        // Top 5 seeds receive all 5 Byes and are already populated in Round 2
        let mut bye_winners: Vec<String> = byes.iter().filter_map(|m| m.winner_id.clone()).collect();
        bye_winners.sort();
        assert_eq!(bye_winners, vec!["seed-1", "seed-2", "seed-3", "seed-4", "seed-5"]);

        let r2: Vec<&MatchNode> = matches.iter().filter(|m| m.bracket_side == "UPPER" && m.round == 2).collect();
        for expected in &bye_winners {
            assert!(
                r2.iter().any(|m| m.team_a_id.as_ref() == Some(expected) || m.team_b_id.as_ref() == Some(expected)),
                "Bye winner {} was not auto-advanced to Round 2",
                expected
            );
        }
    }

    #[test]
    fn test_19_and_30_teams_no_bye_vs_bye() {
        for count in [19usize, 30usize] {
            let ids: Vec<String> = (1..=count).map(|i| format!("t-{}", i)).collect();
            let matches = build_seeded_elim_with_byes(&ids, false, 3);
            let r1: Vec<&MatchNode> = matches.iter().filter(|m| m.round == 1).collect();
            let expected_byes = 32 - count;
            let actual_byes = r1.iter().filter(|m| m.outcome_type.as_deref() == Some("BYE")).count();
            assert_eq!(actual_byes, expected_byes);
            for m in r1 {
                assert!(m.team_a_id.is_some() || m.team_b_id.is_some());
            }
        }
    }
}
