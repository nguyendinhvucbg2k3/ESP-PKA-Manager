import React, { useEffect, useState } from "react";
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
  Radio,
  HelpCircle,
  Crosshair,
  Crown,
  LogOut,
  BellRing,
  Cloud,
  CheckCircle2,
  Loader2,
  HardDrive,
} from "lucide-react";
import { Account, AppState, TIER_STYLE, canDo } from "./types";
import {
  CLOUD_ORIGIN,
  ConnectionMode,
  apiGet,
  apiPost,
  getApiBase,
  getConnectionMode,
  getWsUrl,
  isDesktopRuntime,
  pingCloudHealth,
  setConnectionMode,
} from "./api";
import { SetupAndDrawView } from "./components/SetupAndDrawView";
import { FormatCompetitionView } from "./components/FormatCompetitionView";
import { SeatingMapView, TeamsAndQrAuditView } from "./components/SeatingAndQrView";
import {
  AdminRbacView,
  DepositsDisputesTasksView,
  NetworkAndBroadcastView,
} from "./components/AdminNetworkAndOpsViews";
import { QrCheckinPage } from "./components/QrCheckinPage";
import { BroadcastViews } from "./components/BroadcastViews";
import { NewcomerGuideModal, QuickStartChecklist } from "./components/OnboardingGuide";
import { LoginView } from "./components/LoginView";
import { ValorantVetoView } from "./components/ValorantVetoView";
import { TftLobbyView } from "./components/TftLobbyView";
import { useExternalLink } from "./components/ExternalLinkGuard";

type TabId =
  | "overview"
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
  | "admin-rbac";

const TOKEN_KEY = "veloce_auth_token_v3";

export function App() {
  const { openExternal } = useExternalLink();
  const path = window.location.pathname;
  const [state, setState] = useState<AppState | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [guideOpen, setGuideOpen] = useState<boolean>(false);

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

    const connectWs = () => {
      if (!alive) return;
      ws = new WebSocket(getWsUrl());
      ws.onopen = () => alive && setWsConnected(true);
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as AppState;
          if (alive) setState(parsed);
        } catch {
          // ignore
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
      ws?.close();
      if (keepAliveTimer !== null) clearInterval(keepAliveTimer);
    };
  }, [connMode]);

  // Standalone routes served directly by Rust Axum for Phone / OBS / LED
  if (path === "/checkin") return <QrCheckinPage />;

  if (!state) {
    const mins = String(Math.floor(wakeElapsed / 60)).padStart(2, "0");
    const secs = String(wakeElapsed % 60).padStart(2, "0");
    return (
      <div className="min-h-screen flex items-center justify-center bg-veloce-abyss text-veloce-frost p-6">
        <div className="hud-card-active rounded-3xl max-w-lg w-full p-7 space-y-6 border border-veloce-cyan/40">
          <div className="flex items-center gap-4">
            <img src="/pec-logo.png" alt="PEC" className="w-14 h-14 rounded-2xl shadow-glow" />
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-veloce-cyan">
                PHENIKAA ESPORTS CLUB · {connMode === "CLOUD" ? "CLOUD 24/7" : "LAN OFFLINE"}
              </div>
              <h1 className="font-display text-2xl font-bold text-white">
                {connMode === "CLOUD"
                  ? "Đang khởi tạo máy chủ Cloud PEC..."
                  : "Đang kết nối máy chủ LAN cục bộ..."}
              </h1>
            </div>
          </div>

          {/* Animated Progress Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-amber-300 font-bold">
                Tiến độ khởi tạo: {Math.round(wakeProgress)}%
              </span>
              <span className="text-veloce-silver">
                Thời gian: {mins}:{secs} · Lần thử #{wakeAttempts}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-veloce-abyss border border-white/15 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-veloce-blue via-veloce-cyan to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.round(wakeProgress)}%` }}
              />
            </div>
            <p className="text-xs text-veloce-silver leading-relaxed">{wakeDetail}</p>
          </div>

          {/* 3-Step Live Wake-up Checklist */}
          {connMode === "CLOUD" && (
            <div className="space-y-2.5 bg-veloce-abyss/80 border border-white/10 rounded-2xl p-4 text-xs">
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
                      <Loader2 className="w-4 h-4 text-veloce-cyan animate-spin shrink-0" />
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
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
              <span className="text-[11px] text-veloce-muted">
                {connMode === "CLOUD"
                  ? "Mất mạng tại hội trường? Chuyển LAN nội bộ ngay:"
                  : "Muốn dùng lại dữ liệu Cloud 24/7?"}
              </span>
              <button
                onClick={() => switchConnMode(connMode === "CLOUD" ? "LOCAL" : "CLOUD")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-amber-300 transition"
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

  if (path === "/obs/bracket") return <BroadcastViews state={state} mode="OBS_BRACKET" />;
  if (path === "/obs/standings") return <BroadcastViews state={state} mode="OBS_STANDINGS" />;
  if (path === "/obs/scoreboard") return <BroadcastViews state={state} mode="OBS_SCOREBOARD" />;
  if (path === "/obs/next") return <BroadcastViews state={state} mode="OBS_NEXT" />;
  if (path === "/obs/veto") return <ValorantVetoView state={state} user={null} obsMode />;
  if (path === "/obs/tft") return <TftLobbyView state={state} user={null} obsMode />;
  if (path === "/led") return <BroadcastViews state={state} mode="LED" />;
  if (path === "/live-draw") return <BroadcastViews state={state} mode="LIVE_DRAW" />;

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-veloce-abyss font-mono text-xs text-veloce-cyan">
        Đang khôi phục phiên đăng nhập...
      </div>
    );
  }

  // Mandatory Login Gate (with Remember Me + Forgot Password -> Report Admin)
  if (!currentUser) {
    return (
      <LoginView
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
  const discipline = state.config.discipline;

  const navBtn = (id: TabId, label: string, icon: React.ReactNode, badge?: string) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium transition ${
        activeTab === id
          ? "bg-veloce-blue/25 text-amber-300 border border-veloce-cyan/50 shadow-glow font-bold"
          : "text-veloce-silver hover:bg-veloce-panel/70 hover:text-white border border-transparent"
      }`}
    >
      <span className="flex items-center gap-2.5 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      {badge && (
        <span className="px-1.5 py-0.5 rounded bg-veloce-abyss text-[10px] font-mono text-veloce-cyan">
          {badge}
        </span>
      )}
    </button>
  );

  return (
    <div className="min-h-screen flex bg-veloce-abyss text-veloce-frost">
      {/* Desktop Command Sidebar */}
      <aside className="w-72 shrink-0 h-screen sticky top-0 flex flex-col bg-[#08152B]/95 border-r border-white/10">
        <div className="p-4 border-b border-white/10 space-y-2.5">
          <div className="flex items-center gap-3">
            <img src="/pec-logo.png" alt="PEC" className="w-9 h-9 rounded-lg shadow-glow" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono font-bold tracking-widest text-veloce-cyan uppercase">
                RUST DESKTOP · {discipline}
              </div>
              <div className="font-display font-bold text-base text-amber-400 truncate">
                {state.config.name}
              </div>
            </div>
          </div>

          {/* 1-Click Discipline Switcher (Liên Quân / VALORANT / TFT) */}
          {canDo(currentUser, "SETUP_DRAW") && (
            <div className="grid grid-cols-3 gap-1 bg-veloce-abyss p-1 rounded-xl border border-white/10">
              {(
                [
                  { id: "LIEN_QUAN", label: "Liên Quân" },
                  { id: "VALORANT", label: "VALORANT" },
                  { id: "TFT", label: "TFT" },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  onClick={() => {
                    apiPost("/api/tournament/switch-discipline", { discipline: g.id });
                    if (g.id === "VALORANT") setActiveTab("valorant-veto");
                    else if (g.id === "TFT") setActiveTab("tft-lobby");
                    else if (activeTab === "tft-lobby" || activeTab === "valorant-veto") {
                      setActiveTab("bracket");
                    }
                  }}
                  className={`py-1 rounded-lg text-[10px] font-mono font-bold transition ${
                    discipline === g.id
                      ? g.id === "VALORANT"
                        ? "bg-rose-500 text-white"
                        : g.id === "TFT"
                        ? "bg-purple-600 text-white"
                        : "bg-veloce-blue text-white"
                      : "text-veloce-silver hover:text-white"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-veloce-muted">
              {discipline === "TFT"
                ? `${state.tft.players.length} Tuyển thủ · Ván ${state.tft.currentRound}`
                : `${state.teams.length} Đội · ${state.config.groupCount} Bảng · ${state.config.format}`}
            </span>
            <span
              className={`inline-flex items-center gap-1 ${
                wsConnected ? "text-emerald-300" : "text-rose-400"
              }`}
            >
              <Radio className="w-3 h-3" /> {wsConnected ? "LIVE" : "OFF"}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {navBtn("overview", "Tổng quan Giải đấu", <LayoutDashboard className="w-4 h-4 text-veloce-cyan" />)}
          {navBtn("setup-draw", "Google Form · Kê khai · Bốc thăm", <FileSpreadsheet className="w-4 h-4 text-amber-400" />)}

          {discipline === "TFT" ? (
            navBtn("tft-lobby", "TFT Lobby 8 người & Checkmate", <Crown className="w-4 h-4 text-amber-400" />, `Ván ${state.tft.currentRound}`)
          ) : (
            navBtn(
              "bracket",
              state.config.format === "RR" || state.config.format === "ROUND_ROBIN"
                ? "Vòng bảng Tính điểm (RR)"
                : state.config.format === "SWISS"
                ? "Bảng đấu Thụy Sĩ (Swiss)"
                : state.config.format === "SE"
                ? "Loại trực tiếp (SE)"
                : "Nhánh đấu Sơ đồ Cây (DE)",
              <GitBranch className="w-4 h-4 text-veloce-cyan" />,
              `${doneMatches}/${state.matches.length}`
            )
          )}

          {discipline === "VALORANT" &&
            navBtn("valorant-veto", "VALORANT Map Veto (OBS)", <Crosshair className="w-4 h-4 text-rose-400" />, `BO${state.valorantVeto.bestOf}`)}

          {navBtn("seating", "Sơ đồ Chỗ ngồi (HT1 & HT2)", <MapPin className="w-4 h-4 text-veloce-cyan" />, `${state.seats.filter((s) => s.teamId).length}/${state.seats.length}`)}
          {navBtn("teams-qr", "Đội tuyển · QR Check-in · IP", <QrCode className="w-4 h-4 text-emerald-400" />, `${checkedInCount}/${state.teams.length}`)}

          <div className="pt-3 pb-1 px-3 text-[10px] font-mono uppercase text-veloce-muted">
            Vận hành & Tài chính
          </div>
          {navBtn("disputes", "Khiếu nại & Sự cố", <AlertTriangle className="w-4 h-4 text-rose-400" />, String(openDisputes))}
          {navBtn("deposits", "Xử phạt & Quyết toán Cọc", <Wallet className="w-4 h-4 text-amber-400" />)}
          {navBtn("tasks", "Đầu công việc 5 Giai đoạn", <CheckSquare className="w-4 h-4 text-emerald-400" />, `${state.tasks.filter((t) => t.status === "DONE").length}/${state.tasks.length}`)}

          <div className="pt-3 pb-1 px-3 text-[10px] font-mono uppercase text-veloce-muted">
            Trình chiếu & Hệ thống
          </div>
          {navBtn("network-obs", "IP Hội trường · 4G · OBS/LED", <Wifi className="w-4 h-4 text-sky-400" />)}
          {navBtn(
            "admin-rbac",
            "Phân quyền 3 Cấp & Khôi phục",
            <Shield className="w-4 h-4 text-purple-400" />,
            openRecoveries > 0 ? `${openRecoveries} MỚI` : undefined
          )}
        </div>

        {/* Logged-in User Profile + Logout */}
        <div className="p-3 border-t border-white/10 bg-veloce-abyss/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
              <div className="text-[10px] font-mono text-veloce-muted truncate">
                @{currentUser.username}
              </div>
            </div>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${TIER_STYLE[currentUser.tier].cls}`}>
              {TIER_STYLE[currentUser.tier].short}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-xs text-veloce-silver hover:text-rose-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Đăng xuất phiên làm việc
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden">
        {/* Pro Top Command Bar */}
        <header className="sticky top-0 z-20 px-6 py-3 bg-[#060D1A]/90 border-b border-white/10 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono">
            {connMode === "CLOUD" ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-veloce-silver">
                <Cloud className="w-3.5 h-3.5 text-emerald-300" />
                Cloud Live:{" "}
                <strong className="text-emerald-300">
                  {CLOUD_ORIGIN.replace(/^https?:\/\//, "")}
                </strong>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-400/35 text-veloce-silver">
                <HardDrive className="w-3.5 h-3.5 text-amber-300" />
                LAN Offline:{" "}
                <strong className="text-amber-300">
                  {state.network.lanIp}:{state.network.port}
                </strong>
              </span>
            )}
            {connMode === "CLOUD" && tursoSyncLabel && (
              <button
                onClick={() => setActiveTab("admin-rbac")}
                title={`Trạng thái CSDL Turso Cloud: ${tursoSyncLabel}`}
                className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                  tursoSyncLabel.startsWith("SAVED_OK") || tursoSyncLabel.startsWith("LOADED_OK")
                    ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                    : "bg-amber-500/15 border-amber-400/40 text-amber-200"
                }`}
              >
                DB Turso: {tursoSyncLabel.startsWith("SAVED_OK") || tursoSyncLabel.startsWith("LOADED_OK") ? "Đã lưu ✓" : tursoSyncLabel}
              </button>
            )}
            {isDesktopRuntime() && (
              <button
                onClick={() => switchConnMode(connMode === "CLOUD" ? "LOCAL" : "CLOUD")}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-veloce-cyan transition"
                title="Chuyển đổi giữa Cloud 24/7 và LAN Offline"
              >
                {connMode === "CLOUD" ? "Chuyển LAN" : "Về Cloud 24/7"}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentUser.tier === "ADMIN" && openRecoveries > 0 && (
              <button
                onClick={() => setActiveTab("admin-rbac")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/25 border border-rose-400 text-rose-200 text-xs font-bold animate-pulse"
              >
                <BellRing className="w-4 h-4" /> {openRecoveries} Báo quên mật khẩu
              </button>
            )}
            <button
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 text-xs font-bold transition"
            >
              <HelpCircle className="w-4 h-4" /> Hướng dẫn người mới
            </button>
            <button
              onClick={() => openExternal(`${getApiBase()}/checkin`, "Cổng Quét QR Check-in")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold transition"
            >
              <QrCode className="w-3.5 h-3.5" /> Quét QR
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          <div className="max-w-[1440px] mx-auto">
            {activeTab === "overview" && (
              <div className="space-y-5">
                <QuickStartChecklist
                  state={state}
                  onJump={(tab) => setActiveTab(tab)}
                  onOpenGuide={() => setGuideOpen(true)}
                />
                <div className="hud-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono text-veloce-cyan uppercase">
                      PHENIKAA ESPORTS CLUB (PEC) · BỘ MÔN: {discipline}
                    </div>
                    <h1 className="font-display text-3xl font-bold text-white mt-1">
                      {state.config.name}
                    </h1>
                    <p className="text-xs text-veloce-muted mt-1">
                      Xin chào <strong className="text-white">{currentUser.name}</strong> ({TIER_STYLE[currentUser.tier].label}) · {state.config.venueName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setActiveTab("setup-draw")}
                      className="px-4 py-2 rounded-xl bg-veloce-blue text-white text-xs font-bold shadow-glow"
                    >
                      Import Google Form / Bốc thăm
                    </button>
                    <button
                      onClick={() => openExternal(`${getApiBase()}/led`, "Màn hình LED Hội trường 16:9")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Mở Màn hình LED
                    </button>
                  </div>
                </div>

                {discipline === "TFT" ? (
                  <TftLobbyView state={state} user={currentUser} />
                ) : (
                  <FormatCompetitionView state={state} user={currentUser} />
                )}
              </div>
            )}

            {activeTab === "setup-draw" && <SetupAndDrawView state={state} user={currentUser} />}
            {activeTab === "bracket" && <FormatCompetitionView state={state} user={currentUser} />}
            {activeTab === "valorant-veto" && <ValorantVetoView state={state} user={currentUser} />}
            {activeTab === "tft-lobby" && <TftLobbyView state={state} user={currentUser} />}
            {activeTab === "seating" && <SeatingMapView state={state} user={currentUser} />}
            {activeTab === "teams-qr" && <TeamsAndQrAuditView state={state} user={currentUser} />}
            {activeTab === "disputes" && (
              <DepositsDisputesTasksView state={state} user={currentUser} section="DISPUTES" />
            )}
            {activeTab === "deposits" && (
              <DepositsDisputesTasksView state={state} user={currentUser} section="DEPOSITS" />
            )}
            {activeTab === "tasks" && (
              <DepositsDisputesTasksView state={state} user={currentUser} section="TASKS" />
            )}
            {activeTab === "network-obs" && (
              <NetworkAndBroadcastView state={state} user={currentUser} />
            )}
            {activeTab === "admin-rbac" && <AdminRbacView state={state} user={currentUser} />}
          </div>
        </main>
      </div>

      <NewcomerGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
