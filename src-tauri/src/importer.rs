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

/// Rebuilds the 8-team Double Elimination tree per group from the current team assignments
pub fn rebuild_brackets_from_teams(teams: &[Team], group_count: u32, default_bo: u32) -> Vec<MatchNode> {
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
    });

    matches
}
