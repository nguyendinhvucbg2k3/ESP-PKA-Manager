import { CustomThemeConfig } from "./types";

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

/* ==================== CUSTOM UI & BRAND STUDIO ENGINE ==================== */
export const PERF_MODE_KEY = "veloce_perf_mode_v1";

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  enabled: false,
  presetId: "AUTO_DISCIPLINE",
  accentPrimary: "#1E96FC",
  accentSecondary: "#38BDF8",
  bgAbyss: "#050B16",
  bgCard: "#0C1A33",
  logoUrl: "/pec-logo.png",
  wallpaperUrl: "",
  wallpaperOpacity: 18,
  bannerTagline: "",
  obsAccentColor: "",
  obsCardOpacity: 92,
  ledBgStyle: "AMBIENT",
  density: "STANDARD",
};

export interface ThemePresetItem {
  id: string;
  name: string;
  subtitle: string;
  enabled: boolean;
  accentPrimary: string;
  accentSecondary: string;
  bgAbyss: string;
  bgCard: string;
  obsAccentColor: string;
}

export const THEME_PRESETS: ThemePresetItem[] = [
  {
    id: "AUTO_DISCIPLINE",
    name: "Tự động theo Bộ môn",
    subtitle: "Xanh Liên Quân · Đỏ VALORANT · Vàng TFT",
    enabled: false,
    accentPrimary: "#1E96FC",
    accentSecondary: "#38BDF8",
    bgAbyss: "#050B16",
    bgCard: "#0C1A33",
    obsAccentColor: "",
  },
  {
    id: "PEC_CYBER_BLUE",
    name: "PEC Cyber Blue",
    subtitle: "Xanh dương Phenikaa Esports chuẩn sự kiện",
    enabled: true,
    accentPrimary: "#1E96FC",
    accentSecondary: "#38BDF8",
    bgAbyss: "#050B16",
    bgCard: "#0C1A33",
    obsAccentColor: "#21B7FF",
  },
  {
    id: "VCT_CRIMSON",
    name: "VCT Crimson Strike",
    subtitle: "Đỏ chiến thuật · Đen Obsidian sắc nét",
    enabled: true,
    accentPrimary: "#FF4655",
    accentSecondary: "#FB7185",
    bgAbyss: "#0A090F",
    bgCard: "#181320",
    obsAccentColor: "#FF4655",
  },
  {
    id: "TFT_IMPERIAL_GOLD",
    name: "Imperial Gold",
    subtitle: "Vàng Hoàng gia · Đêm Xanh đậm (Chung kết)",
    enabled: true,
    accentPrimary: "#F59E0B",
    accentSecondary: "#FCD34D",
    bgAbyss: "#070C18",
    bgCard: "#111A2E",
    obsAccentColor: "#FBBF24",
  },
  {
    id: "EMERALD_ARENA",
    name: "Emerald Arena",
    subtitle: "Xanh ngọc lục bảo · Phong cách giải đấu Quốc tế",
    enabled: true,
    accentPrimary: "#10B981",
    accentSecondary: "#34D399",
    bgAbyss: "#04100E",
    bgCard: "#0A221D",
    obsAccentColor: "#34D399",
  },
  {
    id: "NEON_VIOLET",
    name: "Neon Cyber Violet",
    subtitle: "Tím Neon Esports · Nổi bật sân khấu LED",
    enabled: true,
    accentPrimary: "#A855F7",
    accentSecondary: "#C084FC",
    bgAbyss: "#0B0617",
    bgCard: "#1A1033",
    obsAccentColor: "#C084FC",
  },
  {
    id: "OBSIDIAN_PRO",
    name: "Obsidian Broadcast Pro",
    subtitle: "Tối giản tương phản cao · Dễ đọc 8 tiếng liên tục",
    enabled: true,
    accentPrimary: "#38BDF8",
    accentSecondary: "#E2E8F0",
    bgAbyss: "#090B10",
    bgCard: "#131720",
    obsAccentColor: "#38BDF8",
  },
];

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || "").trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `rgba(30, 150, 252, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getPerfMode(): boolean {
  try {
    return localStorage.getItem(PERF_MODE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setPerfMode(enabled: boolean): void {
  try {
    localStorage.setItem(PERF_MODE_KEY, enabled ? "true" : "false");
  } catch {
    // ignore storage errors
  }
  document.documentElement.dataset.perfMode = enabled ? "true" : "false";
}

export function applyCustomThemeToDocument(
  customTheme: CustomThemeConfig | undefined,
  discipline: string | undefined,
  perfMode: boolean,
  isObsRoute = false
): void {
  const root = document.documentElement;
  root.dataset.discipline = discipline || "LIEN_QUAN";
  root.dataset.perfMode = perfMode ? "true" : "false";

  const ct = customTheme || DEFAULT_CUSTOM_THEME;
  root.dataset.density = ct.density || "STANDARD";

  const cssKeys = [
    "--accent-primary",
    "--accent-secondary",
    "--accent-soft",
    "--accent-border",
    "--accent-glow",
    "--ambient-top",
    "--ambient-side",
    "--bg-abyss",
    "--bg-card",
    "--bg-card-top",
    "--bg-card-bot",
    "--obs-card-alpha",
    "--app-wallpaper",
    "--app-wallpaper-opacity",
  ];

  const cardAlpha = Math.max(0.35, Math.min(1, (ct.obsCardOpacity ?? 92) / 100));
  root.style.setProperty("--obs-card-alpha", String(cardAlpha));

  if (!ct.enabled) {
    for (const k of cssKeys) {
      if (k !== "--obs-card-alpha") root.style.removeProperty(k);
    }
    if (ct.wallpaperUrl && !isObsRoute) {
      const safeUrl = ct.wallpaperUrl.replace(/["\\]/g, "");
      root.style.setProperty("--app-wallpaper", `url("${safeUrl}")`);
      root.style.setProperty(
        "--app-wallpaper-opacity",
        String(Math.max(0, Math.min(0.75, (ct.wallpaperOpacity ?? 18) / 100)))
      );
    }
    return;
  }

  const primary =
    isObsRoute && ct.obsAccentColor ? ct.obsAccentColor : ct.accentPrimary || "#1E96FC";
  const secondary = ct.accentSecondary || "#38BDF8";
  const bgAbyss = ct.bgAbyss || "#050B16";
  const bgCard = ct.bgCard || "#0C1A33";

  root.style.setProperty("--accent-primary", primary);
  root.style.setProperty("--accent-secondary", secondary);
  root.style.setProperty("--accent-soft", hexToRgba(primary, 0.16));
  root.style.setProperty("--accent-border", hexToRgba(primary, 0.42));
  root.style.setProperty("--accent-glow", hexToRgba(primary, 0.26));
  root.style.setProperty("--ambient-top", hexToRgba(primary, 0.19));
  root.style.setProperty("--ambient-side", hexToRgba(secondary, 0.11));
  root.style.setProperty("--bg-abyss", bgAbyss);
  root.style.setProperty("--bg-card", bgCard);
  root.style.setProperty("--bg-card-top", hexToRgba(bgCard, isObsRoute ? cardAlpha : 0.9));
  root.style.setProperty("--bg-card-bot", hexToRgba(bgAbyss, isObsRoute ? cardAlpha : 0.96));

  if (ct.wallpaperUrl && !isObsRoute) {
    const safeUrl = ct.wallpaperUrl.replace(/["\\]/g, "");
    root.style.setProperty("--app-wallpaper", `url("${safeUrl}")`);
    root.style.setProperty(
      "--app-wallpaper-opacity",
      String(Math.max(0, Math.min(0.75, (ct.wallpaperOpacity ?? 18) / 100)))
    );
  } else {
    root.style.removeProperty("--app-wallpaper");
    root.style.removeProperty("--app-wallpaper-opacity");
  }
}
