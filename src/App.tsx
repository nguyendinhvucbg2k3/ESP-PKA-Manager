import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  LayoutDashboard,
  FileSpreadsheet,
  GitBranch,
  MapPin,
  QrCode,
  AlertTriangle,
  Wallet,
  CheckSquare,
  Wifi,
  Shield,
  ExternalLink,
  HelpCircle,
  Crosshair,
  Crown,
  LogOut,
  BellRing,
  Cloud,
  CheckCircle2,
  HardDrive,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  Swords,
  Sliders,
  Palette,
  Zap,
  Sun,
  Moon,
  Sparkles,
} from "lucide-react";
import { Account, AppState, TIER_STYLE, canDo } from "./types";
import {
  UiMode,
  applyCustomThemeToDocument,
  getGameTheme,
  getPerfMode,
  getUiMode,
  setPerfMode as persistPerfMode,
  setUiMode as persistUiMode,
} from "./theme";
import { getFormatDefinition } from "./engine/tournamentRules";
import {
  LiveStatusPill,
  SlidingDisciplineSwitch,
  TacticalLoader,
  TacticalOptic,
} from "./components/fragma/TacticalGlass";
import { CuteMascot } from "./components/fragma/CuteMascot";
import {
  CLOUD_ORIGIN,
  ConnectionMode,
  apiGet,
  apiPost,
  flushOfflineQueue,
  getApiBase,
  getConnectionMode,
  getOfflineQueueCount,
  getWsUrl,
  isDesktopRuntime,
  pingCloudHealth,
  setConnectionMode,
} from "./api";
import { FormatCompetitionView } from "./components/FormatCompetitionView";
import { SeatingMapView, TeamsAndQrAuditView } from "./components/SeatingAndQrView";
import { NewcomerGuideModal, QuickStartChecklist } from "./components/OnboardingGuide";
import { LoginView } from "./components/LoginView";
import { ValorantVetoView } from "./components/ValorantVetoView";
import { TftLobbyView } from "./components/TftLobbyView";
import { useExternalLink } from "./components/ExternalLinkGuard";

const TournamentSetupView = lazy(() =>
  import("./components/TournamentSetupView").then((m) => ({ default: m.TournamentSetupView }))
);
const SetupAndDrawView = lazy(() =>
  import("./components/SetupAndDrawView").then((m) => ({ default: m.SetupAndDrawView }))
);
const AdminRbacView = lazy(() =>
  import("./components/AdminNetworkAndOpsViews").then((m) => ({ default: m.AdminRbacView }))
);
const DepositsDisputesTasksView = lazy(() =>
  import("./components/AdminNetworkAndOpsViews").then((m) => ({
    default: m.DepositsDisputesTasksView,
  }))
);
const NetworkAndBroadcastView = lazy(() =>
  import("./components/AdminNetworkAndOpsViews").then((m) => ({
    default: m.NetworkAndBroadcastView,
  }))
);
const QrCheckinPage = lazy(() =>
  import("./components/QrCheckinPage").then((m) => ({ default: m.QrCheckinPage }))
);
const BroadcastViews = lazy(() =>
  import("./components/BroadcastViews").then((m) => ({ default: m.BroadcastViews }))
);
const TeamManagerView = lazy(() =>
  import("./components/TeamManagerView").then((m) => ({ default: m.TeamManagerView }))
);
const ThemeStudioView = lazy(() =>
  import("./components/ThemeStudioView").then((m) => ({ default: m.ThemeStudioView }))
);

type TabId =
  | "overview"
  | "tournament-setup"
  | "team-manager"
  | "setup-draw"
  | "bracket"
  | "valorant-veto"
  | "tft-lobby"
  | "seating"
  | "teams-qr"
  | "disputes"
  | "deposits"
  | "tasks"
  | "network-obs"
  | "theme-studio"
  | "admin-rbac";

const TAB_TITLES: Record<TabId, string> = {
  overview: "Tổng quan Giải đấu",
  "tournament-setup": "Thiết lập Giải đấu & Thể thức",
  "team-manager": "Quản lý Đội tuyển / Kỳ thủ",
  "setup-draw": "Google Form · Import · Bốc thăm",
  bracket: "Nhánh đấu & Bảng đấu",
  "valorant-veto": "VALORANT Map Veto Studio",
  "tft-lobby": "TFT Lobby 8 người & Checkmate",
  seating: "Sơ đồ Chỗ ngồi Hội trường",
  "teams-qr": "Đội tuyển · QR Check-in · IP",
  disputes: "Khiếu nại & Sự cố",
  deposits: "Xử phạt & Quyết toán Cọc",
  tasks: "Đầu công việc 5 Giai đoạn",
  "network-obs": "IP Hội trường · 4G · OBS/LED",
  "theme-studio": "Giao diện Custom & Thương hiệu",
  "admin-rbac": "Phân quyền 3 Cấp & Khôi phục",
};

const DISCIPLINE_OPTIONS = [
  { id: "LIEN_QUAN", label: "Liên Quân", accentClass: "bg-sky-500" },
  { id: "VALORANT", label: "VALORANT", accentClass: "bg-rose-500" },
  { id: "TFT", label: "TFT", accentClass: "bg-amber-500" },
] as const;

function getCozyGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Chào buổi sáng tốt lành";
  if (h < 18) return "Chào buổi chiều đầy năng lượng";
  return "Chào buổi tối ấm áp";
}

const TOKEN_KEY = "veloce_auth_token_v3";

class TacticalErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "Lỗi tải phân hệ giao diện." };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="hud-card rounded-3xl p-6 text-center space-y-3 border-rose-400/40">
          <div className="text-sm font-bold text-rose-300">
            Không thể tải phân hệ giao diện (lỗi mạng hoặc phiên bản mới)
          </div>
          <div className="text-xs font-mono text-veloce-muted">{this.state.message}</div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="tactical-btn-primary px-4 py-2 rounded-xl text-xs font-bold"
          >
            Thử tải lại phân hệ
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const { openExternal } = useExternalLink();
  const path = window.location.pathname;
  const [state, setState] = useState<AppState | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [perfMode, setPerfModeState] = useState<boolean>(() => getPerfMode());
  const [uiMode, setUiModeState] = useState<UiMode>(() => getUiMode());
  const [offlineQueued, setOfflineQueued] = useState<number>(() => getOfflineQueueCount());

  // Listen for Offline Queue changes & auto-replay on reconnect
  useEffect(() => {
    const onQueue = () => setOfflineQueued(getOfflineQueueCount());
    const onOnline = () => {
      flushOfflineQueue().then(() => setOfflineQueued(getOfflineQueueCount()));
    };
    window.addEventListener("veloce:offline-queue", onQueue);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("veloce:offline-queue", onQueue);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const togglePerfMode = (next: boolean) => {
    persistPerfMode(next);
    setPerfModeState(next);
  };

  const toggleUiMode = (next: UiMode) => {
    persistUiMode(next);
    setUiModeState(next);
  };

  const isBroadcastRoute =
    path.startsWith("/obs/") || path === "/led" || path === "/live-draw";

  // Sync active discipline, custom theme (Server/DB), Cozy Dual-Mode (Light/Dark) & Performance Mode
  useEffect(() => {
    applyCustomThemeToDocument(
      state?.customTheme,
      state?.config?.discipline,
      perfMode,
      isBroadcastRoute,
      uiMode
    );
  }, [state?.customTheme, state?.config?.discipline, perfMode, isBroadcastRoute, uiMode]);

  // Connection Mode (CLOUD default on Desktop & Web, LOCAL LAN optional offline failover)
  const [connMode, setConnMode] = useState<ConnectionMode>(() => getConnectionMode());
  const [wakeStage, setWakeStage] = useState<1 | 2 | 3>(1);
  const [wakeProgress, setWakeProgress] = useState<number>(12);
  const [wakeElapsed, setWakeElapsed] = useState<number>(0);
  const [wakeAttempts, setWakeAttempts] = useState<number>(1);
  const [wakeDetail, setWakeDetail] = useState<string>(
    "Đang gửi tín hiệu đánh thức máy chủ Cloud Render (esp-pka-manager-1.onrender.com)..."
  );
  const [tursoSyncLabel, setTursoSyncLabel] = useState<string | null>(null);

  // Auth & Remember-Me Session Persistence
  const [currentUser, setCurrentUser] = useState<Account | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  const isStandalonePublicRoute =
    path === "/checkin" ||
    path.startsWith("/obs/") ||
    path === "/led" ||
    path === "/live-draw";

  const switchConnMode = (next: ConnectionMode) => {
    setConnectionMode(next);
    setConnMode(next);
    window.location.reload();
  };

  // Live elapsed timer + smooth progress while waking up Cloud Render
  useEffect(() => {
    if (state) return;
    const t = setInterval(() => {
      setWakeElapsed((sec) => {
        const next = sec + 1;
        setWakeProgress((prev) => {
          if (wakeStage === 1) return Math.min(72, Math.max(prev, 12 + next * 1.4));
          if (wakeStage === 2) return Math.min(94, Math.max(prev, 78 + next * 0.5));
          return 100;
        });
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [state, wakeStage]);

  // Auto-restore saved session AFTER server is awake & state is loaded
  useEffect(() => {
    if (isStandalonePublicRoute) {
      setAuthChecking(false);
      return;
    }
    if (!state) return;
    const savedToken =
      localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    if (!savedToken) {
      setAuthChecking(false);
      return;
    }
    apiGet<{ ok: boolean; account?: Account }>(
      `/api/auth/me?token=${encodeURIComponent(savedToken)}`
    )
      .then((res) => {
        if (res.ok && res.account) {
          setCurrentUser(res.account);
        } else {
          localStorage.removeItem(TOKEN_KEY);
          sessionStorage.removeItem(TOKEN_KEY);
        }
      })
      .catch(() => {
        // Keep token on transient network hiccup; only clear on explicit 401/ok:false
      })
      .finally(() => setAuthChecking(false));
  }, [isStandalonePublicRoute, Boolean(state)]);

  // Boot sequence: Auto Wake-up Cloud Render (if CLOUD) -> Load initial state -> Subscribe WebSocket -> Keep-Alive Ping
  useEffect(() => {
    let ws: WebSocket | null = null;
    let keepAliveTimer: number | null = null;
    let alive = true;
    let pendingWsRaw: string | null = null;
    let wsRafId = 0;

    const flushWsMessage = () => {
      wsRafId = 0;
      if (!alive || !pendingWsRaw) return;
      const raw = pendingWsRaw;
      pendingWsRaw = null;
      try {
        const parsed = JSON.parse(raw) as AppState;
        React.startTransition(() => setState(parsed));
      } catch {
        // ignore malformed payload
      }
    };

    const connectWs = () => {
      if (!alive) return;
      ws = new WebSocket(getWsUrl());
      ws.onopen = () => {
        if (!alive) return;
        setWsConnected(true);
        flushOfflineQueue().then(() => setOfflineQueued(getOfflineQueueCount()));
      };
      ws.onmessage = (ev) => {
        if (!alive) return;
        pendingWsRaw = typeof ev.data === "string" ? ev.data : null;
        if (!wsRafId && pendingWsRaw) {
          wsRafId = window.requestAnimationFrame(flushWsMessage);
        }
      };
      ws.onclose = () => {
        if (!alive) return;
        setWsConnected(false);
        setTimeout(connectWs, 2500);
      };
    };

    const boot = async () => {
      if (connMode === "CLOUD") {
        let attempt = 0;
        while (alive) {
          attempt += 1;
          setWakeAttempts(attempt);
          setWakeStage(1);
          setWakeDetail(
            attempt === 1
              ? "Đang gửi tín hiệu đánh thức máy chủ Cloud Render (tối đa ~30–50 giây nếu vừa ngủ đông)..."
              : `Đang khởi động lại container Cloud Render (lần thử #${attempt}) — vui lòng đợi trong giây lát...`
          );
          const health = await pingCloudHealth(12000);
          if (!alive) return;
          if (health?.ok) {
            if (health.tursoStatus) setTursoSyncLabel(health.tursoStatus);
            setWakeStage(2);
            setWakeProgress(84);
            setWakeDetail(
              `Cloud đã thức dậy (${health.tursoStatus || health.storage || "Turso Cloud"}) — đang tải dữ liệu giải đấu...`
            );
            try {
              const s = await apiGet<AppState>("/api/state");
              if (!alive) return;
              setWakeStage(3);
              setWakeProgress(100);
              setState(s);
              connectWs();
              // Keep Render awake every 4 minutes while Desktop App is open
              keepAliveTimer = window.setInterval(() => {
                pingCloudHealth(8000)
                  .then((h) => {
                    if (h?.tursoStatus) setTursoSyncLabel(h.tursoStatus);
                  })
                  .catch(() => {});
              }, 240000);
              return;
            } catch {
              // retry state fetch
            }
          }
          await new Promise((r) => setTimeout(r, 2000));
        }
      } else {
        // LOCAL LAN Offline Mode
        setWakeDetail("Đang kết nối máy chủ Rust cục bộ (127.0.0.1:8080)...");
        while (alive) {
          try {
            const s = await apiGet<AppState>("/api/state");
            if (!alive) return;
            setWakeProgress(100);
            setState(s);
            connectWs();
            return;
          } catch {
            await new Promise((r) => setTimeout(r, 1000));
          }
        }
      }
    };

    boot();

    return () => {
      alive = false;
      if (wsRafId) window.cancelAnimationFrame(wsRafId);
      ws?.close();
      if (keepAliveTimer !== null) clearInterval(keepAliveTimer);
    };
  }, [connMode]);

  // Standalone routes served directly by Rust Axum for Phone / OBS / LED
  if (path === "/checkin") {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center p-6">
            <TacticalLoader size={36} label="Đang tải cổng QR Check-in..." />
          </div>
        }
      >
        <QrCheckinPage />
      </Suspense>
    );
  }

  if (!state) {
    const mins = String(Math.floor(wakeElapsed / 60)).padStart(2, "0");
    const secs = String(wakeElapsed % 60).padStart(2, "0");
    return (
      <div className="min-h-screen relative flex items-center justify-center p-4 sm:p-6 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
        >
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[620px] h-[300px] rounded-full bg-veloce-blue/20 blur-[110px]" />
        </div>

        <div className="hud-card-active rounded-3xl max-w-lg w-full p-7 space-y-6 overflow-hidden">
          <TacticalOptic accent="rgba(30, 150, 252, 0.25)" />

          <div className="relative flex items-center gap-4">
            <CuteMascot discipline="LIEN_QUAN" size={62} mood="sleepy" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[var(--accent-secondary)]">
                PHENIKAA ESPORTS CLUB · {connMode === "CLOUD" ? "CLOUD 24/7" : "LAN OFFLINE"}
              </div>
              <h1 className="font-display text-2xl font-extrabold text-white mt-0.5">
                {connMode === "CLOUD"
                  ? "Đang gọi máy chủ PEC thức dậy..."
                  : "Đang kết nối máy chủ LAN cục bộ..."}
              </h1>
            </div>
            <TacticalLoader size={36} />
          </div>

          {/* Animated Progress Bar */}
          <div className="relative space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-amber-300 font-bold tabular-nums">
                Tiến độ khởi tạo: {Math.round(wakeProgress)}%
              </span>
              <span className="text-veloce-silver tabular-nums">
                {mins}:{secs} · Lần thử #{wakeAttempts}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/50 border border-white/10 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-veloce-blue via-veloce-cyan to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.round(wakeProgress)}%` }}
              />
            </div>
            <p className="text-xs text-veloce-silver leading-relaxed">{wakeDetail}</p>
          </div>

          {/* 3-Step Live Wake-up Checklist */}
          {connMode === "CLOUD" && (
            <div className="relative space-y-2.5 bg-black/35 border border-white/10 rounded-2xl p-4 text-xs">
              {[
                {
                  step: 1,
                  label: "Đánh thức máy chủ Cloud Render (esp-pka-manager-1.onrender.com)",
                },
                {
                  step: 2,
                  label: "Xác nhận kết nối CSDL vĩnh viễn Turso Cloud (pec-ops)",
                },
                {
                  step: 3,
                  label: "Tải dữ liệu giải đấu & khôi phục phiên đăng nhập tự động",
                },
              ].map((item) => {
                const done = wakeStage > item.step;
                const active = wakeStage === item.step;
                return (
                  <div key={item.step} className="flex items-center gap-2.5">
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : active ? (
                      <TacticalLoader size={16} />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-white/20 shrink-0" />
                    )}
                    <span
                      className={
                        done
                          ? "text-emerald-300 font-semibold"
                          : active
                          ? "text-white font-semibold"
                          : "text-veloce-muted"
                      }
                    >
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Instant Offline LAN Failover Switch (Desktop only) */}
          {isDesktopRuntime() && (
            <div className="relative flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-[11px] text-veloce-muted">
                {connMode === "CLOUD"
                  ? "Mất mạng tại hội trường? Chuyển LAN nội bộ ngay:"
                  : "Muốn dùng lại dữ liệu Cloud 24/7?"}
              </span>
              <button
                onClick={() => switchConnMode(connMode === "CLOUD" ? "LOCAL" : "CLOUD")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-amber-300 transition"
              >
                {connMode === "CLOUD" ? (
                  <>
                    <HardDrive className="w-3.5 h-3.5" /> Dùng LAN Offline (0ms)
                  </>
                ) : (
                  <>
                    <Cloud className="w-3.5 h-3.5" /> Kết nối Cloud 24/7
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const broadcastFallback = (
    <div className="min-h-screen flex items-center justify-center p-6">
      <TacticalLoader size={36} label="Đang tải nguồn phát Broadcast..." />
    </div>
  );
  if (path === "/obs/bracket") return <Suspense fallback={broadcastFallback}><BroadcastViews state={state} mode="OBS_BRACKET" /></Suspense>;
  if (path === "/obs/standings") return <Suspense fallback={broadcastFallback}><BroadcastViews state={state} mode="OBS_STANDINGS" /></Suspense>;
  if (path === "/obs/scoreboard") return <Suspense fallback={broadcastFallback}><BroadcastViews state={state} mode="OBS_SCOREBOARD" /></Suspense>;
  if (path === "/obs/next") return <Suspense fallback={broadcastFallback}><BroadcastViews state={state} mode="OBS_NEXT" /></Suspense>;
  if (path === "/obs/veto") return <ValorantVetoView state={state} user={null} obsMode />;
  if (path === "/obs/tft") return <TftLobbyView state={state} user={null} obsMode />;
  if (path === "/led") return <Suspense fallback={broadcastFallback}><BroadcastViews state={state} mode="LED" /></Suspense>;
  if (path === "/live-draw") return <Suspense fallback={broadcastFallback}><BroadcastViews state={state} mode="LIVE_DRAW" /></Suspense>;

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <TacticalLoader size={42} label="Đang khôi phục phiên đăng nhập..." />
      </div>
    );
  }

  // Mandatory Login Gate (with Remember Me + Forgot Password -> Report Admin)
  if (!currentUser) {
    return (
      <LoginView
        uiMode={uiMode}
        onToggleUiMode={() => toggleUiMode(uiMode === "light" ? "dark" : "light")}
        onSuccess={(account, token, remember) => {
          if (remember) {
            localStorage.setItem(TOKEN_KEY, token);
            sessionStorage.removeItem(TOKEN_KEY);
          } else {
            sessionStorage.setItem(TOKEN_KEY, token);
            localStorage.removeItem(TOKEN_KEY);
          }
          setCurrentUser(account);
        }}
      />
    );
  }

  const handleLogout = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    await apiPost("/api/auth/logout", { token }).catch(() => {});
    setCurrentUser(null);
  };

  const checkedInCount = state.teams.filter((t) => t.checkedIn).length;
  const openDisputes = state.disputes.filter((d) => d.status !== "RESOLVED").length;
  const doneMatches = state.matches.filter((m) => m.status === "COMPLETED").length;
  const openRecoveries = state.recoveryRequests.filter((r) => r.status === "OPEN").length;
  const assignedSeats = state.seats.filter((s) => s.teamId).length;
  const discipline = state.config.discipline;
  const theme = getGameTheme(discipline);

  const selectTab = (id: TabId) => {
    setActiveTab(id);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  const navBtn = (
    id: TabId,
    label: string,
    icon: React.ReactNode,
    badge?: string,
    alertBadge?: boolean
  ) => {
    const isActive = activeTab === id;
    return (
      <button
        type="button"
        title={sidebarCollapsed ? label : undefined}
        onClick={() => selectTab(id)}
        className={`group relative w-full flex items-center ${
          sidebarCollapsed ? "justify-center px-2" : "justify-between px-3"
        } gap-2 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 ${
          isActive
            ? "bg-[var(--accent-soft)] text-white border border-[var(--accent-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] font-semibold"
            : "text-veloce-silver hover:bg-white/[0.06] hover:text-white border border-transparent"
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--accent-primary)] shadow-[0_0_10px_var(--accent-primary)]"
          />
        )}
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="shrink-0 transition-transform duration-200 group-hover:scale-105">
            {icon}
          </span>
          {!sidebarCollapsed && <span className="truncate">{label}</span>}
        </span>
        {!sidebarCollapsed && badge && (
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums shrink-0 ${
              alertBadge
                ? "bg-rose-500/25 border border-rose-400/40 text-rose-200 font-bold"
                : isActive
                ? "bg-black/40 text-white border border-white/10"
                : "bg-black/30 text-veloce-muted border border-white/5"
            }`}
          >
            {badge}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <>
      {/* Brand & Discipline Switcher */}
      <div className="p-4 border-b border-white/10 space-y-3">
        <div
          className={`flex ${
            sidebarCollapsed
              ? "flex-col items-center gap-2.5"
              : "items-center justify-between gap-2"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={state.customTheme?.logoUrl?.trim() || "/pec-logo.png"}
              alt="PEC"
              className="w-9 h-9 rounded-xl border border-white/15 shadow-glow shrink-0 object-cover bg-black/40"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-[10px] font-mono font-bold tracking-[0.16em] text-[var(--accent-secondary)] uppercase truncate">
                  PEC OPS · {theme.shortName}
                </div>
                <div className="font-display font-bold text-sm text-white truncate">
                  {state.config.name}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label={sidebarCollapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="hidden lg:inline-flex p-1.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-veloce-muted hover:text-white transition shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            aria-label="Đóng menu"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-veloce-silver"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1-Click Liquid Sliding Discipline Switcher */}
        {!sidebarCollapsed && canDo(currentUser, "SETUP_DRAW") && (
          <SlidingDisciplineSwitch
            options={DISCIPLINE_OPTIONS}
            value={discipline}
            onChange={(next) => {
              apiPost("/api/tournament/switch-discipline", { discipline: next });
              if (next === "VALORANT") selectTab("valorant-veto");
              else if (next === "TFT") selectTab("tft-lobby");
              else if (activeTab === "tft-lobby" || activeTab === "valorant-veto") {
                selectTab("bracket");
              }
            }}
          />
        )}

        {!sidebarCollapsed && (
          <div className="flex items-center justify-between text-[11px] font-mono pt-0.5">
            <span className="text-veloce-muted truncate">
              {discipline === "TFT"
                ? `${state.tft.players.length} Tuyển thủ · Ván ${state.tft.currentRound}`
                : `${state.teams.length} Đội · ${state.config.groupCount} Bảng · ${state.config.format}`}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-semibold shrink-0 ${
                wsConnected ? "text-emerald-300" : "text-rose-400"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsConnected ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-rose-400"
                }`}
              />
              {wsConnected ? "LIVE" : "OFF"}
            </span>
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto p-3 space-y-1">
        {navBtn(
          "overview",
          "Tổng quan Giải đấu",
          <LayoutDashboard className="w-4 h-4 text-[var(--accent-secondary)]" />
        )}
        {navBtn(
          "tournament-setup",
          "Thiết lập Giải đấu",
          <Sliders className="w-4 h-4 text-amber-300" />,
          state.config.format
            .replace("TFT_", "")
            .replace("TRIPLE_ELIM", "3-ELIM")
            .replace("BOUNTY_RR", "BOUNTY")
            .replace("GROUP_TO_DE", "GRP→DE")
            .replace("SWISS_TO_DE", "SW→DE")
            .replace("CHECKMATE_20", "CM20")
            .replace("POINTS_LOBBY", "8P")
            .slice(0, 8)
        )}
        {navBtn(
          "team-manager",
          discipline === "TFT" ? "Quản lý Kỳ thủ TFT" : "Quản lý Đội tuyển",
          <Users className="w-4 h-4 text-cyan-300" />,
          `${discipline === "TFT" ? state.tft.players.length : state.teams.length}/${state.config.maxTeams}`,
          (discipline === "TFT" ? state.tft.players.length : state.teams.length) !== state.config.maxTeams
        )}
        {navBtn(
          "setup-draw",
          "Google Form · Import · Bốc thăm",
          <FileSpreadsheet className="w-4 h-4 text-amber-400" />
        )}

        {discipline === "TFT" ? (
          navBtn(
            "tft-lobby",
            "TFT Lobby 8 người & Checkmate",
            <Crown className="w-4 h-4 text-amber-400" />,
            `Ván ${state.tft.currentRound}`
          )
        ) : (
          navBtn(
            "bracket",
            getFormatDefinition(discipline, state.config.format).shortName,
            <GitBranch className="w-4 h-4 text-[var(--accent-secondary)]" />,
            `${doneMatches}/${state.matches.length}`
          )
        )}

        {discipline === "VALORANT" &&
          navBtn(
            "valorant-veto",
            "VALORANT Map Veto (OBS)",
            <Crosshair className="w-4 h-4 text-rose-400" />,
            `BO${state.valorantVeto.bestOf}`
          )}

        {navBtn(
          "seating",
          "Sơ đồ Chỗ ngồi (HT1 & HT2)",
          <MapPin className="w-4 h-4 text-sky-400" />,
          `${assignedSeats}/${state.seats.length}`
        )}
        {navBtn(
          "teams-qr",
          "Đội tuyển · QR Check-in · IP",
          <QrCode className="w-4 h-4 text-emerald-400" />,
          `${checkedInCount}/${state.teams.length}`
        )}

        {!sidebarCollapsed ? (
          <div className="pt-3.5 pb-1 px-3 text-[10px] font-mono font-semibold tracking-wider uppercase text-veloce-muted/80">
            Vận hành & Tài chính
          </div>
        ) : (
          <div className="my-2 border-t border-white/10" />
        )}
        {navBtn(
          "disputes",
          "Khiếu nại & Sự cố",
          <AlertTriangle className="w-4 h-4 text-rose-400" />,
          String(openDisputes),
          openDisputes > 0
        )}
        {navBtn(
          "deposits",
          "Xử phạt & Quyết toán Cọc",
          <Wallet className="w-4 h-4 text-amber-400" />
        )}
        {navBtn(
          "tasks",
          "Đầu công việc 5 Giai đoạn",
          <CheckSquare className="w-4 h-4 text-emerald-400" />,
          `${state.tasks.filter((t) => t.status === "DONE").length}/${state.tasks.length}`
        )}

        {!sidebarCollapsed ? (
          <div className="pt-3.5 pb-1 px-3 text-[10px] font-mono font-semibold tracking-wider uppercase text-veloce-muted/80">
            Trình chiếu & Hệ thống
          </div>
        ) : (
          <div className="my-2 border-t border-white/10" />
        )}
        {navBtn(
          "network-obs",
          "IP Hội trường · 4G · OBS/LED",
          <Wifi className="w-4 h-4 text-sky-400" />
        )}
        {navBtn(
          "theme-studio",
          "Giao diện Custom & Thương hiệu",
          <Palette className="w-4 h-4 text-[var(--accent-secondary)]" />,
          state.customTheme?.enabled ? "CUSTOM" : undefined
        )}
        {navBtn(
          "admin-rbac",
          "Phân quyền 3 Cấp & Khôi phục",
          <Shield className="w-4 h-4 text-amber-300" />,
          openRecoveries > 0 ? `${openRecoveries} MỚI` : undefined,
          openRecoveries > 0
        )}
      </nav>

      {/* Logged-in User Profile + Logout */}
      <div className="p-3 border-t border-white/10 bg-black/25 space-y-2">
        {!sidebarCollapsed ? (
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center font-display font-bold text-xs text-white shrink-0">
                {(currentUser.name || currentUser.username).slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
                <div className="text-[10px] font-mono text-veloce-muted truncate">
                  @{currentUser.username}
                </div>
              </div>
            </div>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md border shrink-0 ${
                TIER_STYLE[currentUser.tier].cls
              }`}
            >
              {TIER_STYLE[currentUser.tier].short}
            </span>
          </div>
        ) : null}

        <button
          type="button"
          title="Đăng xuất phiên làm việc"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/[0.07] hover:border-rose-400/35 text-xs text-veloce-silver hover:text-rose-200 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          {!sidebarCollapsed && <span>Đăng xuất phiên làm việc</span>}
        </button>
      </div>
    </>
  );

  return (
    <div
      data-discipline={discipline}
      className="min-h-screen flex text-veloce-frost"
    >
      {/* Desktop Collapsible Frosted Glass Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-screen sticky top-0 tactical-sidebar transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? "w-[76px]" : "w-72"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full flex flex-col tactical-sidebar">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden">
        {/* Frosted Top Command Bar */}
        <header className="tactical-topbar sticky top-0 z-20 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Mở menu điều hướng"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-veloce-silver"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-veloce-muted truncate">
                {theme.fullName}
              </div>
              <div className="font-display font-bold text-sm sm:text-base text-white truncate">
                {TAB_TITLES[activeTab]}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {connMode === "CLOUD" ? (
              <LiveStatusPill
                tone="emerald"
                pulse={wsConnected}
                icon={<Cloud className="w-3.5 h-3.5 text-emerald-300" />}
                label="Cloud:"
                value={CLOUD_ORIGIN.replace(/^https?:\/\//, "")}
                className="hidden xl:inline-flex"
              />
            ) : (
              <LiveStatusPill
                tone="amber"
                pulse={wsConnected}
                icon={<HardDrive className="w-3.5 h-3.5 text-amber-300" />}
                label="LAN:"
                value={`${state.network.lanIp}:${state.network.port}`}
                className="hidden sm:inline-flex"
              />
            )}

            {connMode === "CLOUD" && tursoSyncLabel && (
              <LiveStatusPill
                tone={
                  tursoSyncLabel.startsWith("SAVED_OK") ||
                  tursoSyncLabel.startsWith("LOADED_OK")
                    ? "emerald"
                    : "amber"
                }
                onClick={() => selectTab("admin-rbac")}
                title={`Trạng thái CSDL Turso Cloud: ${tursoSyncLabel}`}
                label="Turso:"
                value={
                  tursoSyncLabel.startsWith("SAVED_OK") ||
                  tursoSyncLabel.startsWith("LOADED_OK")
                    ? "Đã lưu ✓"
                    : tursoSyncLabel
                }
                className="hidden md:inline-flex"
              />
            )}

            {isDesktopRuntime() && (
              <LiveStatusPill
                tone="neutral"
                onClick={() => switchConnMode(connMode === "CLOUD" ? "LOCAL" : "CLOUD")}
                title="Chuyển đổi giữa Cloud 24/7 và LAN Offline"
                value={connMode === "CLOUD" ? "Chuyển LAN" : "Về Cloud 24/7"}
              />
            )}

            {currentUser.tier === "ADMIN" && openRecoveries > 0 && (
              <LiveStatusPill
                tone="rose"
                pulse
                onClick={() => selectTab("admin-rbac")}
                icon={<BellRing className="w-3.5 h-3.5" />}
                value={`${openRecoveries} Báo quên mật khẩu`}
              />
            )}

            {offlineQueued > 0 && (
              <LiveStatusPill
                tone="amber"
                pulse
                onClick={() =>
                  flushOfflineQueue().then(() => setOfflineQueued(getOfflineQueueCount()))
                }
                title="Có kết quả lưu tạm khi mất mạng — bấm để đồng bộ ngay"
                value={`Chờ đồng bộ (${offlineQueued})`}
              />
            )}

            <LiveStatusPill
              tone={uiMode === "light" ? "amber" : "accent"}
              onClick={() => toggleUiMode(uiMode === "light" ? "dark" : "light")}
              title="Chuyển đổi nhanh giữa Sáng Kem Dễ Thương và Tối Pastel Dịu Mắt"
              icon={
                uiMode === "light" ? (
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-sky-300" />
                )
              }
              value={uiMode === "light" ? "Sáng Kem" : "Tối Pastel"}
            />

            <LiveStatusPill
              tone={perfMode ? "emerald" : "neutral"}
              onClick={() => togglePerfMode(!perfMode)}
              title="Bật/tắt Chế độ Hiệu năng cao (tắt blur/glow cục bộ cho máy này)"
              icon={<Zap className="w-3.5 h-3.5" />}
              value={perfMode ? "60FPS" : "Hiệu ứng"}
            />

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/12 hover:bg-amber-400/22 border border-amber-400/35 text-amber-200 text-xs font-semibold transition"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Hướng dẫn</span>
            </button>

            <button
              type="button"
              onClick={() =>
                openExternal(`${getApiBase()}/checkin`, "Cổng Quét QR Check-in")
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/16 hover:bg-emerald-500/26 border border-emerald-400/35 text-emerald-200 text-xs font-semibold transition"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Quét QR</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="max-w-[1440px] mx-auto">
            {activeTab === "overview" && (
              <div className="space-y-5">
                <QuickStartChecklist
                  state={state}
                  onJump={(tab) => selectTab(tab)}
                  onOpenGuide={() => setGuideOpen(true)}
                />

                {/* Cozy Bento Esports Tournament Hero with Mascot Companion */}
                <section className="hud-card-active rounded-[28px] p-6 overflow-hidden space-y-5">
                  <TacticalOptic accent={theme.opticAccent} />

                  <div className="relative flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <CuteMascot
                        discipline={discipline}
                        size={68}
                        mood={openDisputes === 0 ? "happy" : "cheer"}
                        className="hidden sm:block"
                      />
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-display font-bold tracking-wide ${theme.badgeCls}`}
                          >
                            <Sparkles className="w-3 h-3" /> {theme.shortName}
                          </span>
                          <span className="text-xs font-medium text-veloce-muted">
                            {state.config.venueName}
                          </span>
                        </div>
                        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                          {state.config.name}
                        </h1>
                        <p className="text-xs sm:text-sm text-veloce-silver">
                          {getCozyGreeting()},{" "}
                          <strong className="text-white">{currentUser.name}</strong> ✨ (
                          {TIER_STYLE[currentUser.tier].label}) ·{" "}
                          {state.customTheme?.bannerTagline?.trim() || theme.tagline}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => selectTab("setup-draw")}
                        className="tactical-btn-primary px-4 py-2.5 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Import Form / Bốc thăm
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openExternal(
                            `${getApiBase()}/led`,
                            "Màn hình LED Hội trường 16:9"
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-white text-xs font-bold transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Mở Màn hình LED
                      </button>
                    </div>
                  </div>

                  {/* Cozy Pastel KPI Bento Strip */}
                  <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => selectTab("teams-qr")}
                      className="text-left p-4 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/[0.08] hover:border-emerald-400/45 transition group"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-veloce-muted">
                        <span>Check-in đội</span>
                        <span className="w-7 h-7 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center group-hover:scale-105 transition">
                          <Users className="w-3.5 h-3.5 text-emerald-300" />
                        </span>
                      </div>
                      <div className="mt-2 font-display text-2xl font-extrabold text-white tabular-nums">
                        {checkedInCount}
                        <span className="text-sm font-mono text-veloce-muted font-semibold">
                          /{state.teams.length}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        selectTab(discipline === "TFT" ? "tft-lobby" : "bracket")
                      }
                      className="text-left p-4 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/[0.08] hover:border-[var(--accent-border)] transition group"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-veloce-muted">
                        <span>{discipline === "TFT" ? "Ván hiện tại" : "Trận hoàn tất"}</span>
                        <span className="w-7 h-7 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center group-hover:scale-105 transition">
                          <Swords className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                        </span>
                      </div>
                      <div className="mt-2 font-display text-2xl font-extrabold text-white tabular-nums">
                        {discipline === "TFT" ? (
                          <>Ván {state.tft.currentRound}</>
                        ) : (
                          <>
                            {doneMatches}
                            <span className="text-sm font-mono text-veloce-muted font-semibold">
                              /{state.matches.length}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => selectTab("seating")}
                      className="text-left p-4 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/[0.08] hover:border-sky-400/45 transition group"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-veloce-muted">
                        <span>Chỗ ngồi HT1/HT2</span>
                        <span className="w-7 h-7 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center group-hover:scale-105 transition">
                          <MapPin className="w-3.5 h-3.5 text-sky-300" />
                        </span>
                      </div>
                      <div className="mt-2 font-display text-2xl font-extrabold text-white tabular-nums">
                        {assignedSeats}
                        <span className="text-sm font-mono text-veloce-muted font-semibold">
                          /{state.seats.length}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => selectTab("disputes")}
                      className="text-left p-4 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/[0.08] hover:border-rose-400/45 transition group"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-veloce-muted">
                        <span>Khiếu nại mở</span>
                        <span className="w-7 h-7 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center group-hover:scale-105 transition">
                          <AlertTriangle
                            className={`w-3.5 h-3.5 ${
                              openDisputes > 0 ? "text-rose-300" : "text-veloce-muted"
                            }`}
                          />
                        </span>
                      </div>
                      <div
                        className={`mt-2 font-display text-2xl font-extrabold tabular-nums ${
                          openDisputes > 0 ? "text-rose-300" : "text-emerald-300"
                        }`}
                      >
                        {openDisputes}
                      </div>
                    </button>
                  </div>
                </section>

                {discipline === "TFT" ? (
                  <TftLobbyView state={state} user={currentUser} />
                ) : (
                  <FormatCompetitionView state={state} user={currentUser} />
                )}
              </div>
            )}

            <TacticalErrorBoundary key={activeTab}>
              <Suspense
                fallback={
                  <div className="min-h-[260px] flex items-center justify-center p-6">
                    <TacticalLoader size={36} label="Đang tải phân hệ..." />
                  </div>
                }
              >
                {activeTab === "tournament-setup" && (
                  <TournamentSetupView
                    state={state}
                    user={currentUser}
                    onSavedJump={() =>
                      selectTab(discipline === "TFT" ? "tft-lobby" : "bracket")
                    }
                  />
                )}

                {activeTab === "team-manager" && (
                  <TeamManagerView state={state} user={currentUser} />
                )}

                {activeTab === "setup-draw" && (
                  <SetupAndDrawView state={state} user={currentUser} />
                )}
                {activeTab === "bracket" && (
                  <FormatCompetitionView state={state} user={currentUser} />
                )}
                {activeTab === "valorant-veto" && (
                  <ValorantVetoView state={state} user={currentUser} />
                )}
                {activeTab === "tft-lobby" && (
                  <TftLobbyView state={state} user={currentUser} />
                )}
                {activeTab === "seating" && (
                  <SeatingMapView state={state} user={currentUser} />
                )}
                {activeTab === "teams-qr" && (
                  <TeamsAndQrAuditView state={state} user={currentUser} />
                )}
                {activeTab === "disputes" && (
                  <DepositsDisputesTasksView
                    state={state}
                    user={currentUser}
                    section="DISPUTES"
                  />
                )}
                {activeTab === "deposits" && (
                  <DepositsDisputesTasksView
                    state={state}
                    user={currentUser}
                    section="DEPOSITS"
                  />
                )}
                {activeTab === "tasks" && (
                  <DepositsDisputesTasksView
                    state={state}
                    user={currentUser}
                    section="TASKS"
                  />
                )}
                {activeTab === "network-obs" && (
                  <NetworkAndBroadcastView state={state} user={currentUser} />
                )}
                {activeTab === "theme-studio" && (
                  <ThemeStudioView
                    state={state}
                    user={currentUser}
                    perfMode={perfMode}
                    onTogglePerfMode={togglePerfMode}
                    uiMode={uiMode}
                    onToggleUiMode={toggleUiMode}
                  />
                )}
                {activeTab === "admin-rbac" && (
                  <AdminRbacView state={state} user={currentUser} />
                )}
              </Suspense>
            </TacticalErrorBoundary>
          </div>
        </main>
      </div>

      <NewcomerGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
