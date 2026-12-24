export interface GameTheme {
  id: "LIEN_QUAN" | "VALORANT" | "TFT";
  shortName: string;
  fullName: string;
  tagline: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  badgeCls: string;
  headerGradient: string;
  cardBorder: string;
  svgStroke: string;
  svgStrokeAlt: string;
  scoreText: string;
  sideALabel: string;
  sideBLabel: string;
  sideACls: string;
  sideBCls: string;
  opticAccent: string;
}

export const VALORANT_MAPS = [
  "Ascent",
  "Bind",
  "Haven",
  "Lotus",
  "Split",
  "Sunset",
  "Abyss",
] as const;

export const FORMAT_META: Record<
  string,
  { code: string; name: string; short: string; desc: string }
> = {
  DE: {
    code: "DE",
    name: "Nhánh Thắng / Nhánh Thua (Double Elimination)",
    short: "Double Elim (DE)",
    desc: "Sơ đồ cây 2 nhánh — thua 1 trận rớt Nhánh Thua, tự động đẩy đội lên vòng sau.",
  },
  SE: {
    code: "SE",
    name: "Loại trực tiếp (Single Elimination)",
    short: "Single Elim (SE)",
    desc: "Sơ đồ cây loại trực tiếp tốc độ cao — Tứ kết → Bán kết → Chung kết.",
  },
  RR: {
    code: "RR",
    name: "Vòng bảng tính điểm (Round Robin)",
    short: "Vòng bảng (RR)",
    desc: "Đấu vòng tròn tính điểm từng bảng — tự động tính Bảng Xếp Hạng & Hiệu số.",
  },
  SWISS: {
    code: "SWISS",
    name: "Thể thức Thụy Sĩ (Swiss System)",
    short: "Swiss System",
    desc: "Ghép cặp theo nhóm hiệu số (1-0, 1-1, 2-0...) không lặp đối thủ — chạm 3 thắng đi tiếp.",
  },
};

export function getGameTheme(discipline?: string): GameTheme {
  const d = (discipline || "LIEN_QUAN").toUpperCase();
  if (d === "VALORANT") {
    return {
      id: "VALORANT",
      shortName: "VALORANT",
      fullName: "VALORANT · VCT TACTICAL HUD",
      tagline: "Series BO1/BO3/BO5 · Tỉ số Round từng Map · Hiệu số Round (+/-)",
      accentText: "text-[#FF4655]",
      accentBg: "bg-[#FF4655]",
      accentBorder: "border-[#FF4655]/50",
      badgeCls: "bg-[#FF4655]/18 border-[#FF4655]/45 text-rose-200",
      headerGradient: "from-[#FF4655]/22 via-[#111827] to-[#0B1220]",
      cardBorder: "border-[#FF4655]/35 hover:border-[#FF4655]",
      svgStroke: "#FF4655",
      svgStrokeAlt: "#38BDF8",
      scoreText: "text-[#FF4655]",
      sideALabel: "ATTACK",
      sideBLabel: "DEFENSE",
      sideACls: "bg-[#FF4655]/20 text-rose-200 border-[#FF4655]/40",
      sideBCls: "bg-cyan-500/20 text-cyan-200 border-cyan-400/40",
      opticAccent: "rgba(255, 70, 85, 0.24)",
    };
  }
  if (d === "TFT") {
    return {
      id: "TFT",
      shortName: "TFT",
      fullName: "ĐẤU TRƯỜNG CHÂN LÝ · TACTICIAN'S CROWN",
      tagline: "Riot Scoring 8→1 · Tie-breaker chuẩn · Cut Line Top 8 & Checkmate 20đ",
      accentText: "text-amber-300",
      accentBg: "bg-amber-500",
      accentBorder: "border-amber-400/50",
      badgeCls: "bg-amber-500/18 border-amber-400/45 text-amber-200",
      headerGradient: "from-amber-500/20 via-[#121C34] to-[#081022]",
      cardBorder: "border-amber-400/35 hover:border-amber-300",
      svgStroke: "#F59E0B",
      svgStrokeAlt: "#38BDF8",
      scoreText: "text-amber-300",
      sideALabel: "LOBBY",
      sideBLabel: "CHECKMATE",
      sideACls: "bg-sky-500/20 text-sky-200 border-sky-400/40",
      sideBCls: "bg-amber-400/20 text-amber-200 border-amber-400/40",
      opticAccent: "rgba(245, 158, 11, 0.22)",
    };
  }
  return {
    id: "LIEN_QUAN",
    shortName: "LIÊN QUÂN",
    fullName: "LIÊN QUÂN MOBILE · ARENA OF VALOR HUD",
    tagline: "Đội Xanh vs Đội Đỏ · Chấm ván BO1/BO3/BO5/BO7 · Hiệu số ván",
    accentText: "text-veloce-cyan",
    accentBg: "bg-veloce-blue",
    accentBorder: "border-veloce-cyan/50",
    badgeCls: "bg-veloce-blue/22 border-veloce-cyan/45 text-veloce-cyan",
    headerGradient: "from-veloce-blue/26 via-[#0A1830] to-[#060D1A]",
    cardBorder: "border-veloce-cyan/35 hover:border-amber-400",
    svgStroke: "#21B7FF",
    svgStrokeAlt: "#F59E0B",
    scoreText: "text-amber-300",
    sideALabel: "ĐỘI XANH (BLUE)",
    sideBLabel: "ĐỘI ĐỎ (RED)",
    sideACls: "bg-sky-500/20 text-sky-200 border-sky-400/40",
    sideBCls: "bg-rose-500/20 text-rose-200 border-rose-400/40",
    opticAccent: "rgba(30, 150, 252, 0.24)",
  };
}
