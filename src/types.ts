export type RoleTier = "ADMIN" | "PRODUCER" | "LEADER";

export interface Account {
  id: string;
  name: string;
  username: string;
  title: string;
  tier: RoleTier;
  department: string;
  assignedGroups: string[];
  active: boolean;
}

export interface RecoveryRequest {
  id: string;
  reporterName: string;
  usernameHint: string;
  contact: string;
  department: string;
  note: string;
  clientIp: string;
  timestamp: string;
  status: "OPEN" | "RESOLVED";
  resolvedBy?: string;
  issuedTempPassword?: string;
}

export interface VetoMap {
  name: string;
  status: "AVAILABLE" | "BANNED" | "PICKED" | "DECIDER";
  actedBy?: string;
  sidePick?: "ATTACK" | "DEFENSE";
  order?: number;
}

export interface ValorantVetoState {
  matchCode: string;
  bestOf: number;
  teamAName: string;
  teamBName: string;
  currentTurn: "A" | "B";
  stepCount: number;
  maps: VetoMap[];
}

export interface TftPlayer {
  id: string;
  name: string;
  studentId: string;
  riotId: string;
  faculty: string;
  totalPoints: number;
  top1Count: number;
  top4Count: number;
  placements: number[];
  checkmateEligible: boolean;
  isChampion: boolean;
}

export interface TftLobby {
  id: string;
  name: string;
  round: number;
  playerIds: string[];
  submitted: boolean;
  placements: Record<string, number>;
}

export interface TftState {
  currentRound: number;
  checkmateEnabled: boolean;
  checkmateThreshold: number;
  players: TftPlayer[];
  lobbies: TftLobby[];
}

export interface Player {
  id: string;
  name: string;
  studentId: string;
  ign: string;
  uid: string;
  role: "MAIN" | "SUB";
  checkedIn: boolean;
}

export interface Team {
  id: string;
  code: string;
  name: string;
  shortTag: string;
  faculty: string;
  group: string;
  seed: number;
  captainName: string;
  captainPhone: string;
  qrToken: string;
  qrSig: string;
  checkedIn: boolean;
  checkedInAt?: string;
  checkedInBy?: string;
  checkedInIp?: string;
  checkedInIpStatus?: "VENUE_VERIFIED" | "LEADER_4G" | "SUSPICIOUS";
  seatId?: string;
  depositPaid: number;
  depositRequired: number;
  penaltyTotal: number;
  depositStatus: string;
  wins: number;
  losses: number;
  points: number;
  roster: Player[];
}

export interface Seat {
  id: string;
  code: string;
  hall: string;
  groupZone: string;
  teamId?: string;
  status: "EMPTY" | "ASSIGNED" | "READY" | "PLAYING" | "ISSUE";
  note?: string;
}

export interface MapScore {
  mapName: string;
  scoreA: number;
  scoreB: number;
  sideA?: "ATK" | "DEF" | "BLUE" | "RED" | string;
}

export interface MatchNode {
  id: string;
  code: string;
  group: string;
  bracketSide: "UPPER" | "LOWER" | "GRAND_FINAL" | "ROUND_ROBIN" | "SWISS";
  round: number;
  slotIndex: number;
  roundLabel: string;
  teamAId?: string;
  teamBId?: string;
  scoreA: number;
  scoreB: number;
  bestOf: number;
  status: "SCHEDULED" | "LIVE" | "PENDING_APPROVAL" | "COMPLETED" | "DISPUTED";
  seatCode?: string;
  scheduledTime: string;
  winnerId?: string;
  nextWinMatchId?: string;
  nextWinSlot?: "A" | "B";
  nextLoseMatchId?: string;
  nextLoseSlot?: "A" | "B";
  proofImage?: string;
  updatedBy?: string;
  mapScores?: MapScore[];
  pickedHeroesA?: string[];
  pickedHeroesB?: string[];
  version?: number;
  lastIdempotencyKey?: string;
  outcomeType?: "NORMAL" | "WO" | "DQ" | "BYE" | string;
}

export interface CheckInLog {
  id: string;
  timestamp: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  checkedInBy: string;
  clientIp: string;
  ipStatus: "VENUE_VERIFIED" | "LEADER_4G" | "SUSPICIOUS";
  userAgent: string;
  mainPresent: number;
  subPresent: number;
}

export interface Dispute {
  id: string;
  matchId: string;
  matchCode: string;
  teamName: string;
  category: string;
  description: string;
  status: "OPEN" | "RESOLVED";
  reportedBy: string;
  reportedAt: string;
  resolution?: string;
  resolvedBy?: string;
}

export interface PenaltyRule {
  id: string;
  code: string;
  title: string;
  amount: number;
}

export interface DepositLog {
  id: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  logType: string;
  amount: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface OpsTask {
  id: string;
  title: string;
  stage: "PRE_EVENT" | "LOCK_DRAW" | "CHECKIN_DAY" | "LIVE_OPS" | "POST_EVENT";
  department: string;
  assignee: string;
  status: "TODO" | "IN_PROGRESS" | "DONE";
  dueLabel: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorTier: RoleTier;
  action: string;
  target: string;
  detail: string;
  ip?: string;
}

export interface VenueNetworkConfig {
  port: number;
  lanIp: string;
  publicWanIp: string;
  whitelistedIps: string[];
  strictVenueIpMode: boolean;
  tunnelUrl?: string;
  tunnelRunning: boolean;
}

export interface LedConfig {
  activeSlide: "BRACKET" | "SEATING" | "SCHEDULE" | "MVP";
  autoRotate: boolean;
  rotateSeconds: number;
  tickerMessage: string;
  tickerUrgent: boolean;
  activeObsMatchId?: string;
  activeBracketGroup: string;
}

export interface LiveDrawState {
  isDrawing: boolean;
  lastDrawnTeam?: string;
  lastDrawnGroup?: string;
  antiSameFaculty: boolean;
}

export interface TournamentRulesetConfig {
  presetId?: string;
  tier?: "INTERNATIONAL" | "REGIONAL" | "CHALLENGERS" | "COMMUNITY";
  // AoV (Liên Quân Mobile)
  globalBanPick?: boolean;
  game7Mode?: "NORMAL_BP" | "ULTIMATE_BATTLE";
  swissWinsToQualify?: number;
  swissLossesToEliminate?: number;
  swissDeciderBo?: number;
  swissNoRematch?: boolean;
  swissRegionProtection?: boolean;
  deTeamSize?: 4 | 6 | 8;
  seed1PickOpponent?: boolean;
  rrLegs?: 1 | 2;
  rrScoringMode?: "BO2_310" | "MATCH_POINTS" | "GAME_POINTS";
  bountyHunterEnabled?: boolean;
  bountyLeg?: 1 | 2;
  advancePerGroup?: number;
  thirdPlaceMatch?: boolean;
  // TFT (Đấu Trường Chân Lý)
  tftScoringScale?: "RIOT_8_1" | "LEGACY_10_0";
  tftReseedMode?: "SNAKE_DRAFT" | "SWISS_RESEED" | "SNAKE_RESEED";
  tftReseedInterval?: number;
  tftCheckmateEnabled?: boolean;
  tftCheckmateThreshold?: number;
  tftCheckmateMaxGames?: number;
  tftMaxGamesFallback?: "CHECK_HIGHEST_LAST" | "HIGHEST_TOTAL_POINTS";
  tftConditionalFinals?: boolean;
  tftCutSchedule?: string;
  // VALORANT (VCT)
  valVetoPriority?: "COIN_TOSS" | "SKIRMISH_1V1";
  valUpperDoubleBan?: boolean;
  valOvertimeWinBy2?: boolean;
  valTacTimeoutReg?: number;
  valTacTimeoutOt?: number;
  valTacTimeoutSec?: number;
  valAllowChronobreak?: boolean;
  valSubgroupTiebreaker?: boolean;
  valTripleElimByes?: number;
  valMapPool?: string[];
  // General
  minAge?: number;
  tiebreakerChain?: string[];
}

export interface TournamentConfig {
  id: string;
  clubName: string;
  name: string;
  discipline: string;
  format: string;
  venueName: string;
  dateRange: string;
  maxTeams: number;
  mainPlayers: number;
  subPlayers: number;
  groupCount: number;
  teamsPerGroup: number;
  defaultBo: number;
  depositPerTeam: number;
  rulesetConfig?: TournamentRulesetConfig;
}

export interface MetaStat {
  name: string;
  role: string;
  picks: number;
  bans: number;
  winRate: number;
}

export interface MvpCandidate {
  ign: string;
  teamTag: string;
  teamName: string;
  kda: string;
  mvpCount: number;
  avgScore: number;
}

export interface GoogleFormConfig {
  webhookUrl: string;
  faculties: string[];
  lastFormUrl?: string;
  lastEditUrl?: string;
  lastSheetCsvUrl?: string;
  lastCreatedAt?: string;
}

export interface IncidentLog {
  id: string;
  matchId: string;
  matchCode: string;
  incidentType: "TECH_PAUSE" | "TAC_TIMEOUT" | "CHRONOBREAK" | "REMAKE" | "PENALTY" | string;
  detail: string;
  actorName: string;
  timestamp: string;
}

export interface CustomThemeConfig {
  enabled: boolean;
  presetId: string;
  accentPrimary: string;
  accentSecondary: string;
  bgAbyss: string;
  bgCard: string;
  logoUrl: string;
  wallpaperUrl: string;
  wallpaperOpacity: number;
  bannerTagline: string;
  obsAccentColor: string;
  obsCardOpacity: number;
  ledBgStyle: "AMBIENT" | "WALLPAPER" | "SOLID_DARK" | "GRADIENT_STAGE" | string;
  density: "COMPACT" | "STANDARD" | "COMFORTABLE" | string;
}

export interface AppState {
  config: TournamentConfig;
  customTheme?: CustomThemeConfig;
  accounts: Account[];
  recoveryRequests: RecoveryRequest[];
  teams: Team[];
  seats: Seat[];
  matches: MatchNode[];
  valorantVeto: ValorantVetoState;
  tft: TftState;
  googleForm: GoogleFormConfig;
  checkinLogs: CheckInLog[];
  disputes: Dispute[];
  penaltyRules: PenaltyRule[];
  depositLogs: DepositLog[];
  tasks: OpsTask[];
  metaStats: MetaStat[];
  mvpCandidates: MvpCandidate[];
  network: VenueNetworkConfig;
  led: LedConfig;
  liveDraw: LiveDrawState;
  auditLogs: AuditLog[];
  incidentLogs?: IncidentLog[];
  lastBackupAt?: string;
}

export interface ImportValidationReport {
  importedCount: number;
  duplicateStudentIds: string[];
  duplicateUids: string[];
  invalidRiotIds: string[];
  warnings: string[];
}

export const TIER_STYLE: Record<
  RoleTier,
  { label: string; short: string; cls: string }
> = {
  ADMIN: {
    label: "System Admin (Cấp 1)",
    short: "ADMIN · Cấp 1",
    cls: "bg-amber-500/20 text-amber-300 border-amber-400/50",
  },
  PRODUCER: {
    label: "Producer (Cấp 2)",
    short: "PRODUCER · Cấp 2",
    cls: "bg-veloce-cyan/20 text-sky-300 border-veloce-cyan/50",
  },
  LEADER: {
    label: "Leader (Cấp 3)",
    short: "LEADER · Cấp 3",
    cls: "bg-purple-500/20 text-purple-300 border-purple-400/50",
  },
};

export function canDo(
  user: Account | null,
  action:
    | "ADMIN_ACCOUNTS"
    | "ADMIN_NETWORK"
    | "ADMIN_REFUND"
    | "ADMIN_AUDIT"
    | "SETUP_DRAW"
    | "PENALTY"
    | "LED_OBS"
    | "OPS_CORE"
): boolean {
  if (!user) return false;
  if (user.tier === "ADMIN") return true;
  if (user.tier === "PRODUCER") {
    return !["ADMIN_ACCOUNTS", "ADMIN_NETWORK", "ADMIN_REFUND", "ADMIN_AUDIT"].includes(action);
  }
  // LEADER
  if (action === "OPS_CORE") return true;
  if (action === "LED_OBS") return user.department === "MEDIA" || user.department === "ALL";
  return false;
}
