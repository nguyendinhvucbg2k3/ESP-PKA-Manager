/**
 * Pure Deterministic Multi-Game Tournament Format Catalog, Official 2025-2026 Presets,
 * and Rule Engines (AoV / TFT / VALORANT) based on Domain Specification.
 */
import { MatchNode, TftPlayer, TournamentConfig, TournamentRulesetConfig } from "../types";

export type SupportedDiscipline = "LIEN_QUAN" | "TFT" | "VALORANT";

export interface FormatDefinition {
  code: string;
  discipline: SupportedDiscipline;
  name: string;
  shortName: string;
  badge: string;
  summary: string;
  stagesFlow: string[];
  tiebreakerChain: string[];
  keyRules: string[];
  defaultPatch: Partial<TournamentConfig>;
  defaultRuleset: TournamentRulesetConfig;
}

export interface TournamentPreset {
  id: string;
  discipline: SupportedDiscipline;
  label: string;
  subtitle: string;
  tag: string;
  format: string;
  configPatch: Partial<TournamentConfig>;
  ruleset: TournamentRulesetConfig;
}

/* ==================== FORMAT CATALOG BY DISCIPLINE ==================== */
export const FORMAT_CATALOG: FormatDefinition[] = [
  // ---------- LIÊN QUÂN MOBILE (3 THỂ THỨC CỐT LÕI) ----------
  {
    code: "SWISS",
    discipline: "LIEN_QUAN",
    name: "Vòng Swiss (Swiss Stage · 3W/3L)",
    shortName: "Swiss Stage",
    badge: "AIC / APL 2026",
    summary:
      "Ghép cặp theo nhóm thành tích (W-L), không tái đấu. Đạt 3 thắng vào Playoffs, 3 thua bị loại. Tự nâng BO5 ở các trận quyết định (2-0, 0-2, 2-1, 1-2, 2-2).",
    stagesFlow: [
      "Vòng 1: 0-0 (Pot Seeding · BO3)",
      "Vòng 2–5: Nhóm (W-L) · Không tái đấu",
      "Trận quyết định (2W/2L) → Tự động BO5 ★",
      "Top 8 (3-0 / 3-1 / 3-2) → Playoffs DE",
    ],
    tiebreakerChain: [
      "Thành tích trận (W-L)",
      "Buchholz Score (tổng thắng đối thủ đã gặp)",
      "Hiệu số ván (Game Differential)",
      "Thời gian thắng TB / Tung đồng xu",
    ],
    keyRules: [
      "Global Ban-Pick: khóa tướng theo từng đội (Ván 1–6), Ván 7 mở khóa Normal BP",
      "Tự động nâng BO3 → BO5 ở mọi trận quyết định đi tiếp / bị loại",
      "Vòng 1 tách hạt giống Pot 1 vs Pot 2, chống đụng cùng Khoa / Khu vực",
    ],
    defaultPatch: {
      maxTeams: 16,
      groupCount: 1,
      teamsPerGroup: 16,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    defaultRuleset: {
      tier: "INTERNATIONAL",
      globalBanPick: true,
      game7Mode: "NORMAL_BP",
      swissWinsToQualify: 3,
      swissLossesToEliminate: 3,
      swissDeciderBo: 5,
      swissNoRematch: true,
      swissRegionProtection: true,
      minAge: 16,
    },
  },
  {
    code: "DE",
    discipline: "LIEN_QUAN",
    name: "Playoffs Nhánh Thắng – Nhánh Thua (Double Elimination)",
    shortName: "Double Elim (DE)",
    badge: "ĐTDV 2026 · 4 / 6 / 8 Đội",
    summary:
      "Loại kép chuẩn Garena/AoV (không Bracket Reset ở Chung kết Tổng). Hỗ trợ cấu hình 4 đội, 6 đội (ĐTDV Đông 2026: Top 1 chọn đối thủ #3/#4), hoặc 8 đội (AIC/APL).",
    stagesFlow: [
      "Nhánh Thắng (Upper Bracket)",
      "Rớt xuống Nhánh Thua (Lower Bracket)",
      "Chung kết Nhánh Thắng & Nhánh Thua",
      "Chung kết Tổng BO7 (Không Bracket Reset)",
    ],
    tiebreakerChain: [
      "Kết quả đối đầu trực tiếp trong nhánh",
      "Đội Nhánh Thắng ưu tiên chọn bên Ván 1 ở Grand Final",
      "Đội thua ván trước chọn bên (Xanh/Đỏ) ván kế tiếp",
    ],
    keyRules: [
      "Global Ban-Pick chuẩn: Ván 1–6 khóa theo từng đội, Ván 7 (3–3) Normal BP",
      "Cấu hình 6 đội: Top 1–4 Nhánh Thắng, Top 5–6 Nhánh Thua, Seed #1 chọn #3/#4",
      "Không áp dụng Bracket Reset ở Chung kết Tổng",
    ],
    defaultPatch: {
      maxTeams: 8,
      groupCount: 1,
      teamsPerGroup: 8,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 5,
    },
    defaultRuleset: {
      tier: "REGIONAL",
      globalBanPick: true,
      game7Mode: "NORMAL_BP",
      deTeamSize: 6,
      seed1PickOpponent: true,
      minAge: 16,
    },
  },
  {
    code: "RR_TO_SE",
    discipline: "LIEN_QUAN",
    name: "Vòng Bảng Tính điểm → Playoff Trực tiếp (RR → SE)",
    shortName: "Vòng bảng → Playoff SE",
    badge: "ĐTDV / Giải Sinh viên",
    summary:
      "Chia 1–4 bảng đấu vòng tròn 1 hoặc 2 lượt (chế độ BO2 3-1-0 hoặc BO3/BO5 Match Points + Bounty Hunter), lọc Top vào vòng Playoff loại trực tiếp.",
    stagesFlow: [
      "Giai đoạn 1: Vòng bảng tính điểm (1–2 lượt)",
      "Lọc Top 2 / Top 4 mỗi bảng (Tie-breaker 6 bước)",
      "Giai đoạn 2: Playoff Trực tiếp (Single Elim)",
      "Chung kết Tổng (BO5 / BO7) + Tranh hạng 3",
    ],
    tiebreakerChain: [
      "Tổng điểm (Points / Match Score)",
      "Đối đầu trực tiếp (H2H Match Score)",
      "Hiệu số ván đối đầu (H2H Game Diff)",
      "Tổng hiệu số ván toàn bảng (Overall Game Diff)",
      "Tổng số ván thắng (Total Games Won)",
      "Trận Tie-breaker phụ (BO1 / BO3)",
    ],
    keyRules: [
      "Hỗ trợ 2 thang điểm: BO2 (3-1-0) chuẩn AWC/AIC hoặc BO3/BO5 chuẩn ĐTDV",
      "Tùy chọn bật Bounty Hunter thưởng nóng theo tỷ số (3-0 / 3-1 / 3-2)",
      "Global Ban-Pick áp dụng xuyên suốt BO3/BO5/BO7",
    ],
    defaultPatch: {
      maxTeams: 16,
      groupCount: 4,
      teamsPerGroup: 4,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    defaultRuleset: {
      tier: "COMMUNITY",
      globalBanPick: true,
      game7Mode: "NORMAL_BP",
      rrLegs: 1,
      rrScoringMode: "MATCH_POINTS",
      bountyHunterEnabled: false,
      bountyLeg: 1,
      advancePerGroup: 2,
      thirdPlaceMatch: true,
      minAge: 16,
    },
  },

  // ---------- ĐẤU TRƯỜNG CHÂN LÝ (TFT — RIOT 2025-2026) ----------
  {
    code: "TFT_POINTS_RESEED",
    discipline: "TFT",
    name: "Multi-Lobby Tính điểm & Reseed (8→1)",
    shortName: "TFT Multi-Lobby",
    badge: "Tactician's Cup / TPC",
    summary:
      "Chia nhiều Lobby 8 người thi đấu FFA. Thang điểm tuyến tính 8-7-6-5-4-3-2-1, tự động xáo trộn Lobby (Snake / Swiss Reseed) sau mỗi 2 ván và cắt loại theo mốc.",
    stagesFlow: [
      "Khởi đầu: Snake Draft chia Lobby 8 người",
      "Reseed Lobby tự động sau mỗi 2 ván",
      "Cắt loại Elimination Ladder (32→24→16→8)",
      "Top 8 vào Chung kết Checkmate 20",
    ],
    tiebreakerChain: [
      "Tổng điểm giải đấu (Total Points)",
      "(Số lần Top 1 × 2) + Số lần Top 4",
      "Phân bổ thứ hạng từ #1 → #2 → ... → #8",
      "Thứ hạng ở ván đấu cuối cùng",
      "Thứ hạng các ván liền kề trước đó (N-1, N-2...)",
      "Xáo trộn ngẫu nhiên (chỉ khi Reseed)",
    ],
    keyRules: [
      "Thang điểm chuẩn Riot 2025–2026: 8 / 7 / 6 / 5 / 4 / 3 / 2 / 1",
      "Không hỗ trợ Pause khi disconnect (trừ sự cố server diện rộng)",
      "Áp dụng chuỗi Tie-breaker 6 bước chính thức CompeteTFT",
    ],
    defaultPatch: {
      maxTeams: 32,
      groupCount: 4,
      teamsPerGroup: 8,
      mainPlayers: 1,
      subPlayers: 0,
      defaultBo: 1,
    },
    defaultRuleset: {
      tier: "REGIONAL",
      tftScoringScale: "RIOT_8_1",
      tftReseedMode: "SWISS_RESEED",
      tftReseedInterval: 2,
      tftCheckmateEnabled: false,
      tftCheckmateThreshold: 20,
      tftCheckmateMaxGames: 8,
      tftMaxGamesFallback: "CHECK_HIGHEST_LAST",
      tftCutSchedule: "32 → 24 → 16 → 8",
      minAge: 13,
    },
  },
  {
    code: "TFT_CHECKMATE",
    discipline: "TFT",
    name: "Chung kết Checkmate 20 (Chiếu tướng)",
    shortName: "TFT Checkmate 20",
    badge: "Tactician's Crown · Top 8",
    summary:
      "Reset điểm 8 tuyển thủ về 0. Đạt ≥ 20 điểm kích hoạt trạng thái Check (áp dụng từ ván kế tiếp). Người đang Check giành Top 1 sẽ vô địch ngay (tối đa 6 hoặc 8 ván).",
    stagesFlow: [
      "Reset điểm Top 8 về 0",
      "Đạt ≥ 20 điểm → Kích hoạt CHECK (từ ván sau)",
      "Đang CHECK + Giành Top 1 → VÔ ĐỊCH NGAY",
      "Hết 8 ván chưa có Winner → Xét luật Fallback",
    ],
    tiebreakerChain: [
      "Người đang Check giành Top 1 ở ván kế tiếp",
      "Fallback hết ván: Đang Check cao nhất ván cuối / Tổng điểm cao nhất",
      "Hạng 2–8: Tie-breaker 6 bước chuẩn Riot TFT",
    ],
    keyRules: [
      "Ván đạt mốc 20đ KHÔNG tính vô địch ngay — chỉ bật CHECK cho ván sau",
      "Giới hạn tối đa 8 ván (Crown/TPC) hoặc 6 ván (Vòng 64 TFT Open)",
      "Xếp hạng 7 người còn lại theo tổng điểm Checkmate & Tie-breaker Riot",
    ],
    defaultPatch: {
      maxTeams: 8,
      groupCount: 1,
      teamsPerGroup: 8,
      mainPlayers: 1,
      subPlayers: 0,
      defaultBo: 1,
    },
    defaultRuleset: {
      tier: "INTERNATIONAL",
      tftScoringScale: "RIOT_8_1",
      tftReseedMode: "SNAKE_DRAFT",
      tftReseedInterval: 0,
      tftCheckmateEnabled: true,
      tftCheckmateThreshold: 20,
      tftCheckmateMaxGames: 8,
      tftMaxGamesFallback: "CHECK_HIGHEST_LAST",
      tftCutSchedule: "Top 8 Chung kết",
      minAge: 13,
    },
  },
  {
    code: "TFT_CONDITIONAL_FINALS",
    discipline: "TFT",
    name: "Regional Finals Điều kiện kép (Checkmate ↔ 6 Ván)",
    shortName: "TFT Conditional Finals",
    badge: "Regional Finals 2026",
    summary:
      "Thể thức động 2026: Nếu cả 8/8 tuyển thủ Chung kết đã có vé Crown → đánh Checkmate 20 (max 8 ván). Nếu có ít nhất 1 người chưa có vé → đánh 6 ván tính tổng điểm.",
    stagesFlow: [
      "Kiểm tra cờ Vé Crown của 8 tuyển thủ",
      "Nếu 8/8 đã có vé → Checkmate 20 (Max 8 ván)",
      "Nếu < 8/8 đã có vé → 6 ván tính tổng điểm",
      "Áp dụng Tie-breaker 6 bước chuẩn Riot",
    ],
    tiebreakerChain: [
      "Tổng điểm giai đoạn Chung kết",
      "(Top 1 × 2) + Top 4",
      "Phân bổ #1 → #8 → Ván cuối → Lùi dần",
    ],
    keyRules: [
      "Tự động chuyển đổi thể thức theo trạng thái vé đi tiếp của 8 tuyển thủ",
      "Thang điểm chuẩn 8→1 và đầy đủ Tie-breaker 6 bước Riot",
    ],
    defaultPatch: {
      maxTeams: 8,
      groupCount: 1,
      teamsPerGroup: 8,
      mainPlayers: 1,
      subPlayers: 0,
      defaultBo: 1,
    },
    defaultRuleset: {
      tier: "REGIONAL",
      tftScoringScale: "RIOT_8_1",
      tftReseedMode: "SNAKE_RESEED",
      tftReseedInterval: 2,
      tftCheckmateEnabled: true,
      tftCheckmateThreshold: 20,
      tftCheckmateMaxGames: 8,
      tftConditionalFinals: true,
      tftMaxGamesFallback: "HIGHEST_TOTAL_POINTS",
      minAge: 13,
    },
  },

  // ---------- VALORANT (VCT 2026) ----------
  {
    code: "RR_TO_DE",
    discipline: "VALORANT",
    name: "Vòng Bảng Vòng tròn → Playoffs Double Elim (VCT Stage)",
    shortName: "VCT Stage (RR → DE)",
    badge: "VCT Stage 1 & 2 · 2026",
    summary:
      "Chia 2 bảng (Alpha / Omega) đánh vòng tròn 1 lượt BO3. Áp dụng Subgroup Recursive Tie-breaker khi 3+ đội đồng điểm, Map Veto 7 map, Overtime Win-by-2 & Timeout 2+1.",
    stagesFlow: [
      "Vòng bảng: 2 bảng × 6 đội (BO3)",
      "Subgroup Recursive Tie-breaker (H2H → Map → Round)",
      "Playoffs Double Elim 8 đội (BO3)",
      "Chung kết Nhánh Thua & Grand Final (BO5 · 2-Ban)",
    ],
    tiebreakerChain: [
      "Head-to-Head Match Score (tách subgroup đệ quy nếu ≥3 đội)",
      "Head-to-Head Map Differential",
      "Head-to-Head Round Differential",
      "Overall Map Differential",
      "Overall Round Differential",
    ],
    keyRules: [
      "Map Veto 7 map chuẩn VCT + Overtime Win-by-2",
      "Tactical Timeout: 2×60s chính thức + 1×60s OT (tự reset khi chạm 12–12)",
      "Ghi nhận Chronobreak & Incident Log chuẩn trọng tài VCT",
    ],
    defaultPatch: {
      maxTeams: 12,
      groupCount: 2,
      teamsPerGroup: 6,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    defaultRuleset: {
      tier: "REGIONAL",
      valVetoPriority: "COIN_TOSS",
      valUpperDoubleBan: true,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      minAge: 16,
    },
  },
  {
    code: "TRIPLE_ELIM",
    discipline: "VALORANT",
    name: "Triple Elimination — 3 Mạng (VCT Kickoff 2026)",
    shortName: "Triple Elim (3 Mạng)",
    badge: "VCT Kickoff 2026 ★",
    summary:
      "Thể thức đột phá của VCT 2026: 3 tầng nhánh (0-loss / 1-loss / 2-loss), thua đủ 3 trận mới bị loại. Hỗ trợ Bye vòng 1 cho Top 4 và 1v1 Skirmish giành quyền ưu tiên Map Veto.",
    stagesFlow: [
      "Nhánh 0-Loss (Upper) — Top 4 nhận Bye V1",
      "Nhánh 1-Loss (Mid Bracket)",
      "Nhánh 2-Loss (Elimination — Thua là loại)",
      "Top 3 giành vé dự Masters",
    ],
    tiebreakerChain: [
      "Số trận thua tích lũy (0 → 1 → 2 → 3 bị loại)",
      "1v1 Skirmish (First-to-5, tắt kỹ năng) giành quyền ưu tiên Veto",
      "Map Diff & Round Diff trong nhánh",
    ],
    keyRules: [
      "3 tầng nhánh độc lập: 0-Loss, 1-Loss, 2-Loss (3 trận thua mới loại)",
      "Hỗ trợ 1v1 Skirmish (thuần kỹ năng bắn, tắt abilities) thay tung đồng xu",
      "Timeout 2+1 OT (reset tại 12–12) & Chronobreak Audit Log",
    ],
    defaultPatch: {
      maxTeams: 12,
      groupCount: 1,
      teamsPerGroup: 12,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    defaultRuleset: {
      tier: "REGIONAL",
      valVetoPriority: "SKIRMISH_1V1",
      valUpperDoubleBan: false,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      valTripleElimByes: 4,
      minAge: 16,
    },
  },
  {
    code: "SWISS",
    discipline: "VALORANT",
    name: "VCT Masters Swiss Stage → Playoffs DE",
    shortName: "VCT Swiss → DE",
    badge: "Masters Santiago / London 2026",
    summary:
      "Vòng Swiss 8–12 đội (2 thắng đi tiếp / 2 thua loại) trước khi tiến vào Playoffs Double Elimination. Đầy đủ Map Veto, Timeout 2+1 OT và Chronobreak.",
    stagesFlow: [
      "Vòng Swiss (2W đi tiếp · 2L bị loại · BO3)",
      "Không tái đấu ở các vòng Swiss",
      "Playoffs Double Elimination 8 đội (BO3 → BO5)",
    ],
    tiebreakerChain: [
      "Thành tích trận (W-L)",
      "Buchholz Score / H2H",
      "Map Differential → Round Differential",
    ],
    keyRules: [
      "Swiss 2 thắng / 2 thua chuẩn VCT Masters",
      "Map Veto 7 map, Overtime Win-by-2, Timeout 2+1 OT",
    ],
    defaultPatch: {
      maxTeams: 12,
      groupCount: 1,
      teamsPerGroup: 12,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    defaultRuleset: {
      tier: "INTERNATIONAL",
      swissWinsToQualify: 2,
      swissLossesToEliminate: 2,
      swissDeciderBo: 3,
      swissNoRematch: true,
      valVetoPriority: "COIN_TOSS",
      valUpperDoubleBan: true,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      minAge: 16,
    },
  },
  {
    code: "GSL_TO_DE",
    discipline: "VALORANT",
    name: "GSL Groups (4 đội/bảng) → Playoffs DE",
    shortName: "GSL → Playoffs DE",
    badge: "VALORANT Champions 2026",
    summary:
      "Chia 4 bảng × 4 đội đánh thể thức GSL (2 thắng đi tiếp / 2 thua bị loại), Top 2 mỗi bảng vào Playoffs Double Elimination 8 đội.",
    stagesFlow: [
      "4 Bảng GSL × 4 đội (Opening → Winners / Elim → Decider)",
      "Top 2 mỗi bảng vào Playoffs (8 đội)",
      "Double Elimination Playoffs (BO3 → LB Final & GF BO5)",
    ],
    tiebreakerChain: [
      "Thắng 2 trận GSL đi tiếp (không xảy ra hòa vòng tròn)",
      "Hạt giống #1 bảng gặp #2 bảng khác ở Playoffs",
    ],
    keyRules: [
      "Mỗi bảng 4 đội chỉ cần đúng 5 trận BO3 để lọc Top 2",
      "Tách đội cùng bảng sang 2 nhánh đối diện ở Playoffs",
      "Đầy đủ Map Veto, Timeout 2+1 OT & Chronobreak",
    ],
    defaultPatch: {
      maxTeams: 16,
      groupCount: 4,
      teamsPerGroup: 4,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    defaultRuleset: {
      tier: "INTERNATIONAL",
      valVetoPriority: "COIN_TOSS",
      valUpperDoubleBan: true,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      minAge: 16,
    },
  },
];

/* ==================== 1-CLICK OFFICIAL PRESETS ==================== */
export const TOURNAMENT_PRESETS: TournamentPreset[] = [
  // AoV
  {
    id: "aov-aic-2026",
    discipline: "LIEN_QUAN",
    label: "AIC / APL 2026",
    subtitle: "16 đội · Swiss 3W/3L (BO3/BO5 động) · Global BP",
    tag: "QUỐC TẾ",
    format: "SWISS",
    configPatch: {
      name: "AIC / APL 2026 — LIÊN QUÂN MOBILE",
      maxTeams: 16,
      groupCount: 1,
      teamsPerGroup: 16,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    ruleset: {
      presetId: "aov-aic-2026",
      tier: "INTERNATIONAL",
      globalBanPick: true,
      game7Mode: "NORMAL_BP",
      swissWinsToQualify: 3,
      swissLossesToEliminate: 3,
      swissDeciderBo: 5,
      swissNoRematch: true,
      swissRegionProtection: true,
      minAge: 16,
    },
  },
  {
    id: "aov-dtdv-2026",
    discipline: "LIEN_QUAN",
    label: "ĐTDV Mùa Đông 2026",
    subtitle: "9 đội · Playoffs 6 đội (Top 1 chọn #3/#4) · Bounty Hunter",
    tag: "QUỐC NỘI",
    format: "DE",
    configPatch: {
      name: "ĐẤU TRƯỜNG DANH VỌNG 2026",
      maxTeams: 9,
      groupCount: 1,
      teamsPerGroup: 9,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 7,
    },
    ruleset: {
      presetId: "aov-dtdv-2026",
      tier: "REGIONAL",
      globalBanPick: true,
      game7Mode: "NORMAL_BP",
      deTeamSize: 6,
      seed1PickOpponent: true,
      bountyHunterEnabled: true,
      bountyLeg: 1,
      minAge: 16,
    },
  },
  {
    id: "aov-pec-student",
    discipline: "LIEN_QUAN",
    label: "Giải Sinh viên PEC",
    subtitle: "16–32 đội · Vòng bảng tính điểm → Playoff SE",
    tag: "CLB / SINH VIÊN",
    format: "RR_TO_SE",
    configPatch: {
      name: "PHENIKAA ESPORTS CUP — LIÊN QUÂN",
      maxTeams: 16,
      groupCount: 4,
      teamsPerGroup: 4,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    ruleset: {
      presetId: "aov-pec-student",
      tier: "COMMUNITY",
      globalBanPick: true,
      game7Mode: "NORMAL_BP",
      rrLegs: 1,
      rrScoringMode: "MATCH_POINTS",
      bountyHunterEnabled: false,
      advancePerGroup: 2,
      thirdPlaceMatch: true,
      minAge: 16,
    },
  },
  // TFT
  {
    id: "tft-crown-2026",
    discipline: "TFT",
    label: "Tactician's Crown 2026",
    subtitle: "40 người · Reseed 2 ván → Chung kết Checkmate 20 (Max 8)",
    tag: "CKTG TFT",
    format: "TFT_CHECKMATE",
    configPatch: {
      name: "TFT TACTICIAN'S CROWN 2026",
      maxTeams: 40,
      groupCount: 5,
      teamsPerGroup: 8,
      mainPlayers: 1,
      subPlayers: 0,
      defaultBo: 1,
    },
    ruleset: {
      presetId: "tft-crown-2026",
      tier: "INTERNATIONAL",
      tftScoringScale: "RIOT_8_1",
      tftReseedMode: "SWISS_RESEED",
      tftReseedInterval: 2,
      tftCheckmateEnabled: true,
      tftCheckmateThreshold: 20,
      tftCheckmateMaxGames: 8,
      tftMaxGamesFallback: "CHECK_HIGHEST_LAST",
      tftCutSchedule: "40 → 32 → 24 → 16 → 8",
      minAge: 13,
    },
  },
  {
    id: "tft-tpc-2026",
    discipline: "TFT",
    label: "TFT Pro Circuit (TPC)",
    subtitle: "32 người · 4 Lobby × Snake/Swiss Reseed · Thang 8→1",
    tag: "TIER 1 VÙNG",
    format: "TFT_POINTS_RESEED",
    configPatch: {
      name: "TFT PRO CIRCUIT — PEC QUALIFIER",
      maxTeams: 32,
      groupCount: 4,
      teamsPerGroup: 8,
      mainPlayers: 1,
      subPlayers: 0,
      defaultBo: 1,
    },
    ruleset: {
      presetId: "tft-tpc-2026",
      tier: "REGIONAL",
      tftScoringScale: "RIOT_8_1",
      tftReseedMode: "SNAKE_RESEED",
      tftReseedInterval: 2,
      tftCheckmateEnabled: false,
      tftCheckmateThreshold: 20,
      tftCheckmateMaxGames: 8,
      tftMaxGamesFallback: "HIGHEST_TOTAL_POINTS",
      tftCutSchedule: "32 → 24 → 16 → 8",
      minAge: 13,
    },
  },
  {
    id: "tft-regional-2026",
    discipline: "TFT",
    label: "Regional Finals 2026",
    subtitle: "Điều kiện kép: Checkmate 20 ↔ 6 ván tính điểm",
    tag: "ĐIỀU KIỆN KÉP",
    format: "TFT_CONDITIONAL_FINALS",
    configPatch: {
      name: "TFT REGIONAL FINALS 2026",
      maxTeams: 8,
      groupCount: 1,
      teamsPerGroup: 8,
      mainPlayers: 1,
      subPlayers: 0,
      defaultBo: 1,
    },
    ruleset: {
      presetId: "tft-regional-2026",
      tier: "REGIONAL",
      tftScoringScale: "RIOT_8_1",
      tftReseedMode: "SNAKE_DRAFT",
      tftReseedInterval: 2,
      tftCheckmateEnabled: true,
      tftCheckmateThreshold: 20,
      tftCheckmateMaxGames: 8,
      tftConditionalFinals: true,
      tftMaxGamesFallback: "HIGHEST_TOTAL_POINTS",
      minAge: 13,
    },
  },
  // VALORANT
  {
    id: "val-kickoff-2026",
    discipline: "VALORANT",
    label: "VCT Kickoff 2026",
    subtitle: "12 đội · Triple Elim (3 mạng) · 1v1 Skirmish Veto",
    tag: "MỚI 2026 ★",
    format: "TRIPLE_ELIM",
    configPatch: {
      name: "VCT KICKOFF 2026 — TRIPLE ELIM",
      maxTeams: 12,
      groupCount: 1,
      teamsPerGroup: 12,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    ruleset: {
      presetId: "val-kickoff-2026",
      tier: "REGIONAL",
      valVetoPriority: "SKIRMISH_1V1",
      valUpperDoubleBan: false,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      valTripleElimByes: 4,
      minAge: 16,
    },
  },
  {
    id: "val-stage-2026",
    discipline: "VALORANT",
    label: "VCT Stage 1 & 2",
    subtitle: "12 đội · 2 Bảng RR (BO3) · Subgroup TB · Timeout 2+1",
    tag: "LEAGUE",
    format: "RR_TO_DE",
    configPatch: {
      name: "VCT STAGE 2026 — PHENIKAA",
      maxTeams: 12,
      groupCount: 2,
      teamsPerGroup: 6,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    ruleset: {
      presetId: "val-stage-2026",
      tier: "REGIONAL",
      valVetoPriority: "COIN_TOSS",
      valUpperDoubleBan: true,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      minAge: 16,
    },
  },
  {
    id: "val-champions-2026",
    discipline: "VALORANT",
    label: "VALORANT Champions",
    subtitle: "16 đội · 4 Bảng GSL → Playoffs Double Elim",
    tag: "QUỐC TẾ",
    format: "GSL_TO_DE",
    configPatch: {
      name: "VALORANT CHAMPIONS — PEC EDITION",
      maxTeams: 16,
      groupCount: 4,
      teamsPerGroup: 4,
      mainPlayers: 5,
      subPlayers: 2,
      defaultBo: 3,
    },
    ruleset: {
      presetId: "val-champions-2026",
      tier: "INTERNATIONAL",
      valVetoPriority: "COIN_TOSS",
      valUpperDoubleBan: true,
      valOvertimeWinBy2: true,
      valTacTimeoutReg: 2,
      valTacTimeoutOt: 1,
      valTacTimeoutSec: 60,
      valAllowChronobreak: true,
      valSubgroupTiebreaker: true,
      minAge: 16,
    },
  },
];

export function normalizeDiscipline(d?: string): SupportedDiscipline {
  const up = (d || "LIEN_QUAN").toUpperCase();
  if (up === "TFT") return "TFT";
  if (up === "VALORANT") return "VALORANT";
  return "LIEN_QUAN";
}

export function getFormatsForDiscipline(discipline?: string): FormatDefinition[] {
  const d = normalizeDiscipline(discipline);
  return FORMAT_CATALOG.filter((f) => f.discipline === d);
}

export function getPresetsForDiscipline(discipline?: string): TournamentPreset[] {
  const d = normalizeDiscipline(discipline);
  return TOURNAMENT_PRESETS.filter((p) => p.discipline === d);
}

export function getFormatDefinition(discipline?: string, formatCode?: string): FormatDefinition {
  const list = getFormatsForDiscipline(discipline);
  const code = (formatCode || "").toUpperCase();
  const exact = list.find((f) => f.code === code);
  if (exact) return exact;
  // Legacy mapping
  if (code === "RR" || code === "ROUND_ROBIN") {
    return list.find((f) => f.code.startsWith("RR")) || list[0];
  }
  if (code === "SE" || code === "DE") {
    return list.find((f) => f.code === "DE" || f.code === "RR_TO_SE") || list[0];
  }
  return list[0];
}

/* ==================== PURE DETERMINISTIC RULE ENGINES ==================== */

/** AoV Swiss: Auto-elevate BO3 -> BO5 on qualification/elimination decider matches */
export function getSwissDynamicBo(
  wins: number,
  losses: number,
  ruleset?: TournamentRulesetConfig,
  defaultBo = 3
): number {
  const wTarget = ruleset?.swissWinsToQualify ?? 3;
  const lTarget = ruleset?.swissLossesToEliminate ?? 3;
  const deciderBo = ruleset?.swissDeciderBo ?? 5;
  if (wins >= wTarget - 1 || losses >= lTarget - 1) {
    return Math.max(defaultBo, deciderBo);
  }
  return defaultBo;
}

/** AoV / VCT Swiss: Buchholz Score = sum of wins of all opponents faced */
export function computeBuchholzMap(matches: MatchNode[]): Record<string, number> {
  const winsByTeam: Record<string, number> = {};
  const opponentsByTeam: Record<string, string[]> = {};

  for (const m of matches) {
    if (m.status !== "COMPLETED" || !m.teamAId || !m.teamBId) continue;
    opponentsByTeam[m.teamAId] = [...(opponentsByTeam[m.teamAId] || []), m.teamBId];
    opponentsByTeam[m.teamBId] = [...(opponentsByTeam[m.teamBId] || []), m.teamAId];
    if (m.winnerId === m.teamAId || m.scoreA > m.scoreB) {
      winsByTeam[m.teamAId] = (winsByTeam[m.teamAId] || 0) + 1;
    } else if (m.winnerId === m.teamBId || m.scoreB > m.scoreA) {
      winsByTeam[m.teamBId] = (winsByTeam[m.teamBId] || 0) + 1;
    }
  }

  const buchholz: Record<string, number> = {};
  for (const [tid, opps] of Object.entries(opponentsByTeam)) {
    buchholz[tid] = opps.reduce((acc, oppId) => acc + (winsByTeam[oppId] || 0), 0);
  }
  return buchholz;
}

/** ĐTDV 2026 Bounty Hunter payout calculator (in million VND) */
export function calculateBountyPayout(
  scoreA: number,
  scoreB: number,
  leg: 1 | 2 = 1
): { winnerM: number; loserM: number; totalM: number } | null {
  const hi = Math.max(scoreA, scoreB);
  const lo = Math.min(scoreA, scoreB);
  if (hi < 3) return null;
  if (leg === 2) {
    if (lo === 0) return { winnerM: 80, loserM: 0, totalM: 80 };
    if (lo === 1) return { winnerM: 65, loserM: 15, totalM: 80 };
    return { winnerM: 50, loserM: 30, totalM: 80 };
  }
  if (lo === 0) return { winnerM: 50, loserM: 0, totalM: 50 };
  if (lo === 1) return { winnerM: 40, loserM: 10, totalM: 50 };
  return { winnerM: 30, loserM: 20, totalM: 50 };
}

/**
 * Official 6-Step Riot TFT Tie-breaker Sort:
 * 1. Total Tournament Points
 * 2. (Top1 * 2) + Top4
 * 3. Placement counts #1 -> #2 -> ... -> #8
 * 4. Last game placement (lower is better)
 * 5. Previous games (N-1, N-2, ...)
 */
export function sortTftPlayersOfficial(players: TftPlayer[]): TftPlayer[] {
  return [...players].sort((a, b) => {
    if (a.isChampion !== b.isChampion) return a.isChampion ? -1 : 1;
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;

    const wA = a.top1Count * 2 + a.top4Count;
    const wB = b.top1Count * 2 + b.top4Count;
    if (wB !== wA) return wB - wA;

    for (let rank = 1; rank <= 8; rank++) {
      const cA = a.placements.filter((p) => p === rank).length;
      const cB = b.placements.filter((p) => p === rank).length;
      if (cB !== cA) return cB - cA;
    }

    const maxLen = Math.max(a.placements.length, b.placements.length);
    for (let i = maxLen - 1; i >= 0; i--) {
      const rA = a.placements[i] ?? 9;
      const rB = b.placements[i] ?? 9;
      if (rA !== rB) return rA - rB;
    }

    return a.riotId.localeCompare(b.riotId);
  });
}

/**
 * VCT Recursive Subgroup Tie-breaker for 3+ tied teams:
 * Criteria: 0=H2H Match Wins -> 1=H2H Map Diff -> 2=H2H Round Diff -> 3=Overall Map Diff -> 4=Overall Round Diff
 * When a criterion splits a tied group into smaller subgroups, recursively restart at criterion 0!
 */
export interface TiebreakerStandingRow {
  teamId: string;
  seed: number;
  points: number;
  wins: number;
  mapsWon: number;
  mapsLost: number;
  roundsWon: number;
  roundsLost: number;
}

export function resolveVctSubgroupTiebreaker<T extends TiebreakerStandingRow>(
  rows: T[],
  matches: MatchNode[],
  criterionIndex = 0
): T[] {
  if (rows.length <= 1) return rows;
  if (criterionIndex > 4) {
    return [...rows].sort((a, b) => a.seed - b.seed);
  }

  const teamIds = new Set(rows.map((r) => r.teamId));
  const h2hMatches = matches.filter(
    (m) =>
      m.status === "COMPLETED" &&
      m.teamAId &&
      m.teamBId &&
      teamIds.has(m.teamAId) &&
      teamIds.has(m.teamBId)
  );

  const metricOf = (row: T): number => {
    if (criterionIndex === 0) {
      return h2hMatches.reduce((acc, m) => {
        const won =
          (m.teamAId === row.teamId && (m.winnerId === row.teamId || m.scoreA > m.scoreB)) ||
          (m.teamBId === row.teamId && (m.winnerId === row.teamId || m.scoreB > m.scoreA));
        return acc + (won ? 1 : 0);
      }, 0);
    }
    if (criterionIndex === 1) {
      return h2hMatches.reduce((acc, m) => {
        if (m.teamAId === row.teamId) return acc + (m.scoreA - m.scoreB);
        if (m.teamBId === row.teamId) return acc + (m.scoreB - m.scoreA);
        return acc;
      }, 0);
    }
    if (criterionIndex === 2) {
      return h2hMatches.reduce((acc, m) => {
        if (!m.mapScores) return acc;
        for (const ms of m.mapScores) {
          if (m.teamAId === row.teamId) acc += ms.scoreA - ms.scoreB;
          else if (m.teamBId === row.teamId) acc += ms.scoreB - ms.scoreA;
        }
        return acc;
      }, 0);
    }
    if (criterionIndex === 3) return row.mapsWon - row.mapsLost;
    return row.roundsWon - row.roundsLost;
  };

  const buckets = new Map<number, T[]>();
  for (const r of rows) {
    const val = metricOf(r);
    buckets.set(val, [...(buckets.get(val) || []), r]);
  }

  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => b - a);
  if (sortedKeys.length === 1) {
    // No split happened; move to next criterion on same group
    return resolveVctSubgroupTiebreaker(rows, matches, criterionIndex + 1);
  }

  // Group split! Recursively resolve each subgroup starting back at criterion 0 (H2H Match Score)
  const result: T[] = [];
  for (const k of sortedKeys) {
    const sub = buckets.get(k)!;
    result.push(...resolveVctSubgroupTiebreaker(sub, matches, 0));
  }
  return result;
}
