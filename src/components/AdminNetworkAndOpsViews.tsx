import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Shield,
  Wifi,
  Globe,
  Tv,
  Wallet,
  AlertTriangle,
  CheckSquare,
  Download,
  Plus,
  Trash2,
  Database,
  RefreshCw,
  ExternalLink,
  Gavel,
  Copy,
  Check,
} from "lucide-react";
import { Account, AppState, RoleTier, TIER_STYLE, canDo } from "../types";
import { apiDelete, apiGet, apiPost, apiPut, getApiBase, getAuthHeaders, getPublicOrigin } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";
import { TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  user: Account;
}

/* ==================== 1. NETWORK, VENUE IP & OBS/4G TUNNEL ==================== */
export function NetworkAndBroadcastView({ state, user }: Props) {
  const { openExternal } = useExternalLink();
  const canNet = canDo(user, "ADMIN_NETWORK");
  const canLed = canDo(user, "LED_OBS");
  const [newIp, setNewIp] = useState("");
  const [manualTunnel, setManualTunnel] = useState("");
  const [tunnelMsg, setTunnelMsg] = useState<string | null>(null);
  const [ticker, setTicker] = useState(state.led.tickerMessage);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const baseHost = getPublicOrigin(state.network);
  const checkinUrl = `${baseHost}/checkin`;

  return (
    <div className="space-y-5">
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-wrap items-center justify-between gap-4">
        <TacticalOptic accent="rgba(56, 189, 248, 0.22)" />
        <div className="relative space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-sky-300">
            NETWORK OPS · VENUE IP · OBS / LED STUDIO
          </div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Wifi className="w-6 h-6 text-sky-400" />
            Mạng Hội trường, Kiểm tra IP & Trình chiếu OBS / LED
          </h1>
          <p className="text-xs text-veloce-silver">
            Máy chủ Axum (Rust) chạy ngay trên máy tính này — 0đ tiền server, hỗ trợ cả Wi-Fi LAN lẫn 4G HTTPS.
          </p>
        </div>

        <button
          type="button"
          onClick={() => apiPost("/api/network/refresh")}
          className="relative inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs font-semibold text-white transition"
        >
          <RefreshCw className="w-4 h-4 text-sky-300" /> Quét lại IP mạng
        </button>
      </section>

      {/* IP Inspector + Quick QR to open Check-in on Leader Phone */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 hud-card rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-veloce-abyss/80 border border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-mono text-veloce-muted uppercase truncate">
                  IP LAN Nội bộ (Wi-Fi Hội trường)
                </div>
                <button
                  onClick={() => copyText("lan", `http://${state.network.lanIp}:${state.network.port}`)}
                  className="p-1 rounded-md bg-white/10 hover:bg-veloce-blue text-veloce-cyan hover:text-white shrink-0"
                  title="Sao chép IP LAN"
                >
                  {copiedKey === "lan" ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="font-mono text-sm xl:text-base font-bold text-emerald-300 mt-1 break-all">
                http://{state.network.lanIp}:{state.network.port}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-veloce-abyss/80 border border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-mono text-veloce-muted uppercase truncate">
                  Public IP WAN (Địa chỉ IP nơi thi đấu)
                </div>
                <button
                  onClick={() => copyText("wan", state.network.publicWanIp)}
                  className="p-1 rounded-md bg-white/10 hover:bg-veloce-blue text-veloce-cyan hover:text-white shrink-0"
                  title="Sao chép IP WAN"
                >
                  {copiedKey === "wan" ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="font-mono text-sm xl:text-base font-bold text-veloce-cyan mt-1 break-all">
                {state.network.publicWanIp}
              </div>
            </div>
          </div>

          {/* Whitelist Manager */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono uppercase text-amber-300 font-bold">
                Danh sách IP Hội trường Hợp lệ (Venue IP Whitelist)
              </div>
              {canNet && (
                <button
                  onClick={() => apiPost("/api/network/whitelist", { pinCurrentVenue: true })}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold"
                >
                  + Ghim IP hội trường hiện tại
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {state.network.whitelistedIps.map((ip) => (
                <span
                  key={ip}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs font-mono text-emerald-200"
                >
                  {ip}
                  {canNet && ip !== "127.0.0.1" && (
                    <button
                      onClick={() => apiPost("/api/network/whitelist", { removeIp: ip })}
                      className="text-rose-300 hover:text-rose-200 ml-1"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>

            {canNet && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={newIp}
                  onChange={(e) => setNewIp(e.target.value)}
                  placeholder="Thêm IP WAN/cục phát 4G BTC (vd: 113.160.x.x hoặc 192.168.1.*)"
                  className="flex-1 bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  onClick={() => {
                    if (!newIp.trim()) return;
                    apiPost("/api/network/whitelist", { ip: newIp });
                    setNewIp("");
                  }}
                  className="px-4 py-2 rounded-xl bg-veloce-blue text-white text-xs font-bold"
                >
                  Thêm IP
                </button>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-veloce-silver pt-1 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canNet}
                checked={state.network.strictVenueIpMode}
                onChange={(e) =>
                  apiPost("/api/network/whitelist", { strictVenueIpMode: e.target.checked })
                }
              />
              <strong>Chế độ Khóa chặt IP Hội trường (Strict Mode):</strong> Tự động chặn Check-in từ IP lạ ngoài địa điểm thi đấu.
            </label>
          </div>

          {/* 4G Cloudflare Quick Tunnel */}
          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono uppercase text-veloce-cyan font-bold flex items-center gap-1.5">
                <Globe className="w-4 h-4" /> Cổng 4G / HTTPS Miễn phí (Cloudflare Quick Tunnel — 0đ)
              </div>
              {canNet && (
                <button
                  onClick={async () => {
                    const res = await apiPost<{ ok: boolean; message: string }>(
                      "/api/network/tunnel",
                      { action: state.network.tunnelRunning ? "stop" : "start" }
                    );
                    setTunnelMsg(res.message);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                    state.network.tunnelRunning
                      ? "bg-rose-500/25 text-rose-200 border border-rose-500/40"
                      : "bg-veloce-blue text-white shadow-glow"
                  }`}
                >
                  {state.network.tunnelRunning ? "Tắt Cổng 4G HTTPS" : "Bật Cổng 4G HTTPS (0đ)"}
                </button>
              )}
            </div>

            {state.network.tunnelUrl && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-mono text-emerald-200">
                Link 4G HTTPS đang hoạt động: <strong>{state.network.tunnelUrl}</strong>
              </div>
            )}

            {canNet && (
              <div className="flex gap-2">
                <input
                  value={manualTunnel}
                  onChange={(e) => setManualTunnel(e.target.value)}
                  placeholder="Hoặc dán link HTTPS Tunnel có sẵn (https://...trycloudflare.com)"
                  className="flex-1 bg-veloce-abyss border border-white/15 rounded-xl px-3 py-1.5 text-xs font-mono text-white"
                />
                <button
                  onClick={async () => {
                    const res = await apiPost<{ ok: boolean; message: string }>(
                      "/api/network/tunnel",
                      { action: "start", manualUrl: manualTunnel }
                    );
                    setTunnelMsg(res.message);
                    setManualTunnel("");
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/10 text-xs text-white"
                >
                  Lưu link
                </button>
              </div>
            )}

            {tunnelMsg && <div className="text-xs text-amber-200">{tunnelMsg}</div>}
          </div>
        </div>

        {/* Leader Phone Quick Connect QR */}
        <div className="hud-card rounded-2xl p-5 flex flex-col items-center justify-center text-center space-y-3">
          <div className="text-xs font-mono uppercase text-veloce-cyan font-bold">
            QR Mở nhanh Cổng Check-in trên Điện thoại
          </div>
          <div className="bg-white p-4 rounded-2xl">
            <QRCodeSVG value={checkinUrl} size={172} />
          </div>
          <div className="text-[11px] font-mono text-veloce-silver break-all">
            {checkinUrl}
          </div>
          <p className="text-[11px] text-veloce-muted">
            Leader quét mã này để mở ngay trang Quét QR trên điện thoại (Wi-Fi hoặc 4G).
          </p>
        </div>
      </div>

      {/* OBS & LED Broadcast Control */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="hud-card rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Tv className="w-5 h-5 text-veloce-cyan" />
            Đường link OBS Studio Browser Source & Màn LED
          </h2>
          <div className="space-y-2 text-xs font-mono">
            {[
              { label: "OBS Nhánh đấu / Bảng đấu Live (Theo Game & Thể thức)", path: "/obs/bracket" },
              { label: "OBS Bảng Xếp Hạng (Vòng bảng / Swiss / TFT)", path: "/obs/standings" },
              { label: "OBS Thanh Tỉ số In-game Live (Theo Game)", path: "/obs/scoreboard" },
              { label: "OBS Trận đấu tiếp theo", path: "/obs/next" },
              { label: "OBS VALORANT Map Veto Live", path: "/obs/veto" },
              { label: "OBS TFT Bảng Xếp Hạng (8→1)", path: "/obs/tft" },
              { label: "Màn hình LED Hội trường 16:9", path: "/led" },
              { label: "Màn hình Quay số Bốc thăm Live Draw", path: "/live-draw" },
            ].map((item) => (
              <div
                key={item.path}
                className="flex items-center justify-between p-2.5 rounded-xl bg-veloce-abyss/80 border border-white/10"
              >
                <div>
                  <div className="text-white font-sans font-semibold">{item.label}</div>
                  <div className="text-veloce-cyan">
                    {baseHost}
                    {item.path}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => copyText(item.path, `${baseHost}${item.path}`)}
                    className="p-2 rounded-lg bg-white/10 hover:bg-veloce-blue text-veloce-cyan hover:text-white"
                    title="Sao chép link OBS/LED"
                  >
                    {copiedKey === item.path ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => openExternal(`${getApiBase()}${item.path}`, item.label)}
                    className="p-2 rounded-lg bg-white/10 hover:bg-veloce-blue text-white"
                    title="Mở bằng trình duyệt mặc định"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="hud-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">
            Điều khiển Nội dung OBS & Ticker Màn LED
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-mono text-veloce-muted">Bảng chiếu trên OBS/LED</label>
              <select
                disabled={!canLed}
                value={state.led.activeBracketGroup}
                onChange={(e) =>
                  apiPost("/api/led", { ...state.led, activeBracketGroup: e.target.value })
                }
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              >
                {["A", "B", "C", "D"].map((g) => (
                  <option key={g} value={g}>
                    Bảng {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-mono text-veloce-muted">Trận chiếu trên OBS Scoreboard</label>
              <select
                disabled={!canLed}
                value={state.led.activeObsMatchId ?? ""}
                onChange={(e) =>
                  apiPost("/api/led", { ...state.led, activeObsMatchId: e.target.value })
                }
                className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              >
                {state.matches.slice(0, 16).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} ({m.scoreA}-{m.scoreB})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-mono text-veloce-muted">
              Thông báo chạy chữ khẩn (Ticker LED)
            </label>
            <textarea
              rows={2}
              disabled={!canLed}
              value={ticker}
              onChange={(e) => setTicker(e.target.value)}
              className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-rose-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canLed}
                  checked={state.led.tickerUrgent}
                  onChange={(e) =>
                    apiPost("/api/led", { ...state.led, tickerUrgent: e.target.checked })
                  }
                />
                Nền đỏ khẩn cấp
              </label>
              <button
                disabled={!canLed}
                onClick={() => apiPost("/api/led", { ...state.led, tickerMessage: ticker })}
                className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-40"
              >
                Phát lên LED ngay
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 2. ADMIN 3-TIER RBAC & SQLITE BACKUP ==================== */
export function AdminRbacView({ state, user }: Props) {
  const canAdmin = canDo(user, "ADMIN_ACCOUNTS");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("1234");
  const [title, setTitle] = useState("");
  const [tier, setTier] = useState<RoleTier>("LEADER");
  const [department, setDepartment] = useState("COMPETITION");
  const [issuedPwBanner, setIssuedPwBanner] = useState<string | null>(null);
  const [dbSyncBusy, setDbSyncBusy] = useState(false);
  const [dbSyncInfo, setDbSyncInfo] = useState<{
    storage: string;
    tursoStatus: string;
    ok: boolean;
    message?: string;
  } | null>(null);

  const refreshDbHealth = async () => {
    try {
      const h = await apiGet<{ ok: boolean; storage?: string; tursoStatus?: string }>("/api/health");
      const ts = h.tursoStatus || "UNKNOWN";
      const ok =
        ts.startsWith("SAVED_OK") ||
        ts.startsWith("LOADED_OK") ||
        ts === "LOCAL_SQLITE_ONLY";
      setDbSyncInfo((prev) => ({
        storage: h.storage || "SQLITE_LOCAL",
        tursoStatus: ts,
        ok,
        message: prev?.message,
      }));
    } catch {
      setDbSyncInfo({
        storage: "OFFLINE",
        tursoStatus: "Không thể kết nối máy chủ kiểm tra Database",
        ok: false,
      });
    }
  };

  useEffect(() => {
    refreshDbHealth();
  }, [state.accounts.length]);

  const applySyncResult = (res: {
    storage?: string;
    tursoStatus?: string;
    syncedOk?: boolean;
    message?: string;
  }) => {
    if (res.tursoStatus || res.message) {
      setDbSyncInfo({
        storage: res.storage || "TURSO_CLOUD_AND_SQLITE",
        tursoStatus: res.tursoStatus || "SAVED_OK",
        ok: res.syncedOk !== false,
        message: res.message,
      });
    } else {
      refreshDbHealth();
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) return;
    setDbSyncBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        storage?: string;
        tursoStatus?: string;
        syncedOk?: boolean;
        message?: string;
      }>("/api/accounts", {
        name,
        username,
        pin,
        title: title || `Thành viên ${tier}`,
        tier,
        department,
        assignedGroups: ["A", "B", "C", "D"],
      });
      applySyncResult(res);
      setName("");
      setUsername("");
      setTitle("");
    } finally {
      setDbSyncBusy(false);
    }
  };

  const handleManualBackup = async () => {
    setDbSyncBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        storage?: string;
        tursoStatus?: string;
        syncedOk?: boolean;
        message?: string;
      }>("/api/backup");
      applySyncResult(res);
    } finally {
      setDbSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-wrap items-center justify-between gap-4">
        <TacticalOptic accent="rgba(245, 158, 11, 0.22)" />
        <div className="relative space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-amber-300">
            SECURITY · RBAC 3 TIERS · SQLITE / TURSO SYNC
          </div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-amber-400" />
            Quản trị Tài khoản (3 Cấp quyền) & SQLite Database
          </h1>
          <p className="text-xs text-veloce-silver">
            Chỉ System Admin (Cấp 1) có quyền tạo/sửa/khóa tài khoản Producer & Leader và sao lưu cơ sở dữ liệu SQLite / Cloud.
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canAdmin || dbSyncBusy}
            onClick={handleManualBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-200 text-xs font-bold transition disabled:opacity-40"
          >
            <Database className="w-4 h-4" />
            {dbSyncBusy ? "Đang đồng bộ Database..." : `Đồng bộ & Sao lưu DB ${state.lastBackupAt ? `(${state.lastBackupAt})` : ""}`}
          </button>

          <button
            disabled={!canAdmin}
            onClick={async () => {
              const resp = await fetch(`${getApiBase()}/api/backup/export-json`, {
                headers: getAuthHeaders(),
              });
              const text = await resp.text();
              const blob = new Blob([text], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "PEC_Esports_Backup.json";
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-veloce-blue/25 hover:bg-veloce-blue border border-veloce-cyan/40 text-veloce-cyan hover:text-white text-xs font-bold disabled:opacity-40"
          >
            <Download className="w-4 h-4" /> Xuất Backup Hybrid (.json)
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer">
            Nạp Backup (.json)
            <input
              type="file"
              accept=".json,application/json"
              disabled={!canAdmin}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  try {
                    const parsed = JSON.parse(String(reader.result));
                    const res = await apiPost<{ ok: boolean; message: string }>(
                      "/api/backup/import-json",
                      parsed
                    );
                    setIssuedPwBanner(res.message);
                  } catch {
                    setIssuedPwBanner("File backup .json không hợp lệ!");
                  }
                };
                reader.readAsText(file, "utf-8");
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </section>

      {/* Live Database & Account Persistence Verification Banner */}
      {dbSyncInfo && (
        <div
          className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 ${
            dbSyncInfo.ok
              ? "bg-emerald-500/12 border-emerald-400/45 text-emerald-100"
              : "bg-rose-500/15 border-rose-400/50 text-rose-100"
          }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-bold">
              <Database className="w-4 h-4 shrink-0" />
              <span>
                {dbSyncInfo.ok
                  ? dbSyncInfo.storage === "TURSO_CLOUD_AND_SQLITE"
                    ? "✓ ĐÃ ĐỒNG BỘ VĨNH VIỄN LÊN TURSO CLOUD + SQLITE"
                    : "✓ ĐÃ LƯU VÀO SQLITE CỤC BỘ (CHẾ ĐỘ LAN)"
                  : "⚠ CẢNH BÁO ĐỒNG BỘ DATABASE"}
              </span>
              <span className="px-2 py-0.5 rounded bg-black/30 text-[11px]">
                {dbSyncInfo.tursoStatus}
              </span>
              <span className="px-2 py-0.5 rounded bg-black/30 text-[11px] text-amber-300">
                {state.accounts.length} tài khoản được bảo vệ
              </span>
            </div>
            {dbSyncInfo.message && (
              <div className="text-xs text-white/90">{dbSyncInfo.message}</div>
            )}
          </div>
          <button
            onClick={handleManualBackup}
            disabled={!canAdmin || dbSyncBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${dbSyncBusy ? "animate-spin" : ""}`} />
            Kiểm tra & Lưu lại ngay
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Create Account Form (Admin only) */}
        <form onSubmit={handleCreate} className="hud-card rounded-2xl p-5 space-y-3 h-fit">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-veloce-cyan" /> Cấp tài khoản mới (Admin)
          </h2>
          <input
            disabled={!canAdmin}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Họ tên (vd: Nguyễn Văn A)"
            className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              disabled={!canAdmin}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username (vd: leader3)"
              className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
            />
            <input
              disabled={!canAdmin}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Mã PIN (4 số)"
              className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
            />
          </div>
          <input
            disabled={!canAdmin}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Chức danh (vd: Trưởng ban Trọng tài)"
            className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              disabled={!canAdmin}
              value={tier}
              onChange={(e) => setTier(e.target.value as RoleTier)}
              className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="ADMIN">Cấp 1: System Admin</option>
              <option value="PRODUCER">Cấp 2: Producer</option>
              <option value="LEADER">Cấp 3: Leader</option>
            </select>
            <select
              disabled={!canAdmin}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="ALL">Toàn ban</option>
              <option value="COMPETITION">Chuyên môn / Trọng tài</option>
              <option value="LOGISTICS">Hậu cần / Check-in</option>
              <option value="MEDIA">Truyền thông / OBS-LED</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={!canAdmin || dbSyncBusy}
            className="w-full py-2.5 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white font-bold text-sm disabled:opacity-40"
          >
            {dbSyncBusy ? "Đang lưu lên Database..." : "Tạo tài khoản & Lưu lên Database"}
          </button>
          {!canAdmin && (
            <p className="text-[11px] text-amber-300">
              Chỉ tài khoản Cấp 1 (System Admin) mới được cấp hoặc sửa quyền.
            </p>
          )}
        </form>

        {/* Accounts List */}
        <div className="xl:col-span-2 hud-card rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-lg font-bold text-white">
            Danh sách tài khoản điều hành ({state.accounts.length})
          </h2>
          <div className="space-y-2">
            {state.accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-veloce-abyss/80 border border-white/10"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm">{acc.name}</span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${TIER_STYLE[acc.tier].cls}`}>
                      {TIER_STYLE[acc.tier].short}
                    </span>
                    {!acc.active && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                        ĐÃ KHÓA
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-veloce-muted mt-0.5">
                    @{acc.username} · Mật khẩu: SHA-256 · {acc.title} · Ban {acc.department}
                  </div>
                </div>
                {canAdmin && acc.id !== "acc-admin" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={dbSyncBusy}
                      onClick={async () => {
                        setDbSyncBusy(true);
                        try {
                          const res = await apiPut<{
                            storage?: string;
                            tursoStatus?: string;
                            syncedOk?: boolean;
                            message?: string;
                          }>(`/api/accounts/${acc.id}`, { active: !acc.active });
                          applySyncResult(res);
                        } finally {
                          setDbSyncBusy(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/10 text-xs text-veloce-silver hover:text-white disabled:opacity-40"
                    >
                      {acc.active ? "Khóa" : "Mở khóa"}
                    </button>
                    <button
                      disabled={dbSyncBusy}
                      onClick={async () => {
                        setDbSyncBusy(true);
                        try {
                          const res = await apiDelete<{
                            storage?: string;
                            tursoStatus?: string;
                            syncedOk?: boolean;
                            message?: string;
                          }>(`/api/accounts/${acc.id}`);
                          applySyncResult(res);
                        } finally {
                          setDbSyncBusy(false);
                        }
                      }}
                      className="p-1.5 rounded-lg bg-rose-500/20 text-rose-300 hover:bg-rose-500/35 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Forgot Password Recovery Queue (Admin Only) */}
      {canAdmin && (
        <div className="hud-card rounded-2xl p-5 space-y-3 border border-amber-400/35">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              Yêu cầu Báo quên Tài khoản / Mật khẩu ({state.recoveryRequests.filter((r) => r.status === "OPEN").length} đang chờ)
            </h2>
          </div>

          {issuedPwBanner && (
            <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-xs font-mono text-emerald-200 font-bold">
              {issuedPwBanner}
            </div>
          )}

          {state.recoveryRequests.length === 0 ? (
            <div className="text-xs text-veloce-muted">
              Chưa có yêu cầu báo quên mật khẩu nào.
            </div>
          ) : (
            <div className="space-y-2">
              {state.recoveryRequests.map((rec) => (
                <div
                  key={rec.id}
                  className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                    rec.status === "OPEN"
                      ? "bg-amber-500/10 border-amber-400/40"
                      : "bg-veloce-abyss/70 border-white/10 opacity-75"
                  }`}
                >
                  <div className="text-xs space-y-0.5">
                    <div className="font-bold text-white">
                      {rec.reporterName}{" "}
                      <span className="font-mono text-veloce-cyan">(@{rec.usernameHint})</span> ·{" "}
                      <span className="text-amber-300">{rec.contact}</span>
                    </div>
                    <div className="text-veloce-silver">{rec.note}</div>
                    <div className="text-[11px] font-mono text-veloce-muted">
                      Ban {rec.department} · IP gửi: {rec.clientIp} · Lúc {rec.timestamp}
                    </div>
                  </div>

                  {rec.status === "OPEN" ? (
                    <button
                      onClick={async () => {
                        const res = await apiPost<{ ok: boolean; tempPassword: string; username: string }>(
                          `/api/auth/recovery/${rec.id}/reset`,
                          { adminName: user.name }
                        );
                        if (res.ok) {
                          setIssuedPwBanner(
                            `✓ Đã cấp mật khẩu tạm mới cho @${res.username || rec.usernameHint}: ${res.tempPassword} (Hãy gửi cho thành viên qua Zalo/trực tiếp)`
                          );
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shrink-0"
                    >
                      Cấp lại mật khẩu tạm (1-Click)
                    </button>
                  ) : (
                    <span className="text-xs font-mono text-emerald-300">
                      ✓ Đã cấp mã tạm: <strong>{rec.issuedTempPassword}</strong>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Audit Log */}
      {canDo(user, "ADMIN_AUDIT") && (
        <div className="hud-card rounded-2xl p-5 space-y-2.5">
          <h2 className="font-display text-lg font-bold text-white">
            Audit Log Hệ thống (Chỉ System Admin)
          </h2>
          {state.auditLogs.slice(0, 12).map((log) => (
            <div key={log.id} className="flex flex-wrap justify-between gap-2 p-2.5 rounded-lg bg-veloce-abyss/70 text-xs">
              <div>
                <span className="font-mono font-bold text-veloce-cyan mr-2">[{log.action}]</span>
                <span className="font-semibold text-white">{log.target}</span>
                <span className="text-veloce-silver ml-1.5">— {log.detail}</span>
              </div>
              <span className="font-mono text-[11px] text-veloce-muted">
                {log.actorName} ({log.actorTier}) · {log.timestamp}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 3. DEPOSITS, DISPUTES & TASKS ==================== */
export function DepositsDisputesTasksView({
  state,
  user,
  section,
}: Props & { section: "DEPOSITS" | "DISPUTES" | "TASKS" }) {
  const [teamId, setTeamId] = useState(state.teams[0]?.id ?? "");
  const [ruleId, setRuleId] = useState(state.penaltyRules[0]?.id ?? "");
  const [penaltyMode, setPenaltyMode] = useState<"PRESET" | "MANUAL">("PRESET");
  const [customAmount, setCustomAmount] = useState<number>(50000);
  const [customReason, setCustomReason] = useState<string>("");
  const [depSearch, setDepSearch] = useState<string>("");
  const [depFilter, setDepFilter] = useState<"ALL" | "UNPAID" | "PENALIZED" | "REFUNDED">("ALL");
  const [depBanner, setDepBanner] = useState<string | null>(null);

  const [dispMatch, setDispMatch] = useState(state.matches[0]?.id ?? "");
  const [dispTeam, setDispTeam] = useState("");
  const [dispDesc, setDispDesc] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskStage, setTaskStage] = useState("LIVE_OPS");
  const [taskAssignee, setTaskAssignee] = useState(user.name);

  if (section === "DEPOSITS") {
    const activeTeamId = state.teams.some((t) => t.id === teamId)
      ? teamId
      : state.teams[0]?.id ?? "";
    const totalRequired = state.teams.reduce((s, t) => s + t.depositRequired, 0);
    const totalIn = state.teams.reduce((s, t) => s + t.depositPaid, 0);
    const totalPen = state.teams.reduce((s, t) => s + t.penaltyTotal, 0);
    const filteredTeams = state.teams.filter((t) => {
      if (depFilter === "UNPAID" && t.depositStatus !== "UNPAID") return false;
      if (depFilter === "PENALIZED" && t.penaltyTotal <= 0) return false;
      if (depFilter === "REFUNDED" && t.depositStatus !== "REFUNDED") return false;
      if (!depSearch.trim()) return true;
      const q = depSearch.toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.shortTag.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q)
      );
    });

    const handleDownloadDeposits = async () => {
      setDepBanner(null);
      try {
        // 1. Native Rust save to Windows Downloads folder (works 100% inside Tauri Desktop!)
        const saved = await apiPost<{ ok: boolean; message: string }>("/api/export/save-local", {
          kind: "deposits",
        });
        if (saved.ok) setDepBanner(`✓ ${saved.message}`);
        // 2. Also trigger standard browser CSV download
        const resp = await fetch(`${getApiBase()}/api/export/deposits.csv`, {
          headers: getAuthHeaders(),
        });
        const text = await resp.text();
        const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "Quyet_Toan_Coc_PEC.csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch {
        setDepBanner("Lỗi khi xuất file CSV quyết toán.");
      }
    };

    const handleApplyPenalty = async () => {
      if (!activeTeamId) return;
      if (penaltyMode === "MANUAL" && (!customReason.trim() || customAmount <= 0)) {
        setDepBanner("Vui lòng nhập số tiền phạt (> 0) và lý do phạt thủ công!");
        return;
      }
      const res = await apiPost<{ ok: boolean; message?: string }>("/api/deposits/penalty", {
        teamId: activeTeamId,
        ruleId: penaltyMode === "PRESET" ? ruleId : undefined,
        customAmount: penaltyMode === "MANUAL" ? customAmount : undefined,
        customReason: penaltyMode === "MANUAL" ? customReason.trim() : undefined,
        actorName: user.name,
      });
      setDepBanner(res.message || "Đã áp dụng trừ cọc!");
      if (penaltyMode === "MANUAL") setCustomReason("");
    };

    return (
      <div className="space-y-5">
        <div className="hud-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <Wallet className="w-6 h-6 text-amber-400" />
              Xử phạt & Quyết toán Tiền cọc ({state.teams.length} đội)
            </h1>
            <p className="text-xs text-veloce-muted mt-1">
              Đồng bộ tự động từ Kê khai giải ({state.config.depositPerTeam.toLocaleString("vi-VN")}đ/đội) &amp; danh sách Upload CSV.
            </p>
          </div>
          <button
            onClick={handleDownloadDeposits}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white text-sm font-bold shadow-glow"
          >
            <Download className="w-4 h-4" /> Xuất file CSV Quyết toán (Lưu Downloads)
          </button>
        </div>

        {/* Synchronized KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="hud-card rounded-xl p-4">
            <div className="text-[11px] font-mono text-veloce-muted uppercase">Cọc dự thu ({state.teams.length} đội)</div>
            <div className="font-display text-xl font-bold text-white mt-1">{totalRequired.toLocaleString("vi-VN")}đ</div>
          </div>
          <div className="hud-card rounded-xl p-4">
            <div className="text-[11px] font-mono text-veloce-muted uppercase">Đã thực thu</div>
            <div className="font-display text-xl font-bold text-veloce-cyan mt-1">{totalIn.toLocaleString("vi-VN")}đ</div>
          </div>
          <div className="hud-card rounded-xl p-4">
            <div className="text-[11px] font-mono text-veloce-muted uppercase">Tổng phạt đã trừ</div>
            <div className="font-display text-xl font-bold text-rose-400 mt-1">-{totalPen.toLocaleString("vi-VN")}đ</div>
          </div>
          <div className="hud-card rounded-xl p-4">
            <div className="text-[11px] font-mono text-veloce-muted uppercase">Thực hoàn cuối giải</div>
            <div className="font-display text-xl font-bold text-emerald-300 mt-1">{Math.max(0, totalIn - totalPen).toLocaleString("vi-VN")}đ</div>
          </div>
        </div>

        {depBanner && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 font-semibold">
            {depBanner}
          </div>
        )}

        {/* Dual Penalty Panel: Preset Rules OR Manual Custom Penalty + Reason */}
        {canDo(user, "PENALTY") && (
          <div className="hud-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono uppercase text-amber-300 font-bold">
                Áp dụng Xử phạt trừ cọc (Mẫu quy định hoặc Thủ công kèm lý do)
              </div>
              <div className="inline-flex rounded-xl bg-veloce-abyss p-1 border border-white/10">
                <button
                  onClick={() => setPenaltyMode("PRESET")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    penaltyMode === "PRESET" ? "bg-veloce-blue text-white" : "text-veloce-silver"
                  }`}
                >
                  Mức phạt mẫu
                </button>
                <button
                  onClick={() => setPenaltyMode("MANUAL")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold ${
                    penaltyMode === "MANUAL" ? "bg-amber-400 text-slate-950" : "text-veloce-silver"
                  }`}
                >
                  Trừ phạt Thủ công + Lý do
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="text-[11px] font-mono text-veloce-muted">Chọn đội vi phạm</label>
                <select
                  value={activeTeamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {state.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · [{t.shortTag}] {t.name}
                    </option>
                  ))}
                </select>
              </div>

              {penaltyMode === "PRESET" ? (
                <div className="lg:col-span-2">
                  <label className="text-[11px] font-mono text-veloce-muted">Mức phạt theo điều lệ</label>
                  <select
                    value={ruleId}
                    onChange={(e) => setRuleId(e.target.value)}
                    className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {state.penaltyRules.map((r) => (
                      <option key={r.id} value={r.id}>
                        -{r.amount.toLocaleString("vi-VN")}đ · {r.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-[11px] font-mono text-veloce-muted">Số tiền trừ (VNĐ)</label>
                    <input
                      type="number"
                      step={10000}
                      min={1000}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(Number(e.target.value))}
                      className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-mono text-veloce-muted">Lý do phạt thủ công *</label>
                    <input
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="vd: Làm hỏng ghế / Tự ý đổi máy thi đấu..."
                      className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                </>
              )}

              <button
                onClick={handleApplyPenalty}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold h-[36px]"
              >
                <Gavel className="w-4 h-4" /> Áp dụng Trừ cọc
              </button>
            </div>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-veloce-card p-1 border border-white/10">
            {(
              [
                { id: "ALL", label: `Tất cả (${state.teams.length})` },
                { id: "UNPAID", label: "Chưa đóng cọc" },
                { id: "PENALIZED", label: "Có bị phạt" },
                { id: "REFUNDED", label: "Đã hoàn cọc" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setDepFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  depFilter === f.id ? "bg-veloce-blue text-white" : "text-veloce-silver"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <input
            value={depSearch}
            onChange={(e) => setDepSearch(e.target.value)}
            placeholder="Tìm tên đội, mã bàn..."
            className="bg-veloce-card border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white"
          />
        </div>

        {/* Full Synchronized Teams Deposit Table */}
        <div className="hud-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-veloce-abyss/80 font-mono uppercase text-veloce-muted border-b border-white/10">
                <tr>
                  <th className="px-4 py-3">Đội tuyển</th>
                  <th className="px-4 py-3">Yêu cầu / Đã thu</th>
                  <th className="px-4 py-3">Trừ phạt</th>
                  <th className="px-4 py-3">Thực hoàn</th>
                  <th className="px-4 py-3 text-right">Thao tác Thu / Hoàn cọc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredTeams.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-semibold text-white">
                      <span className="font-mono text-veloce-cyan mr-2">{t.code}</span>
                      [{t.shortTag}] {t.name}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      <span className={t.depositPaid > 0 ? "text-emerald-300" : "text-rose-300"}>
                        {t.depositPaid.toLocaleString("vi-VN")}đ
                      </span>
                      <span className="text-veloce-muted"> / {t.depositRequired.toLocaleString("vi-VN")}đ</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-rose-400">
                      {t.penaltyTotal > 0 ? `-${t.penaltyTotal.toLocaleString("vi-VN")}đ` : "0đ"}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-300">
                      {Math.max(0, t.depositPaid - t.penaltyTotal).toLocaleString("vi-VN")}đ
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {canDo(user, "PENALTY") && t.depositStatus !== "REFUNDED" && (
                        <button
                          onClick={() =>
                            apiPost("/api/deposits/toggle-paid", {
                              teamId: t.id,
                              paid: t.depositPaid === 0,
                              actorName: user.name,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-veloce-blue text-veloce-silver hover:text-white font-semibold"
                        >
                          {t.depositPaid > 0 ? "Đánh dấu chưa cọc" : "Xác nhận đã thu"}
                        </button>
                      )}
                      {t.depositStatus === "REFUNDED" ? (
                        <span className="text-sky-300 font-mono">✓ Đã hoàn</span>
                      ) : canDo(user, "ADMIN_REFUND") ? (
                        <button
                          onClick={() =>
                            apiPost("/api/deposits/refund", { teamId: t.id, actorName: user.name })
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 font-bold"
                        >
                          Chốt hoàn cọc
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Deposit & Penalty History Log */}
        <div className="hud-card rounded-2xl p-5 space-y-2.5">
          <h2 className="font-display text-base font-bold text-white">
            Lịch sử Trừ phạt &amp; Hoàn cọc ({state.depositLogs.length})
          </h2>
          {state.depositLogs.length === 0 ? (
            <div className="text-xs text-veloce-muted">Chưa có phát sinh trừ phạt hay hoàn cọc.</div>
          ) : (
            <div className="space-y-1.5">
              {state.depositLogs.slice(0, 15).map((dl) => (
                <div key={dl.id} className="flex flex-wrap justify-between gap-2 p-2.5 rounded-xl bg-veloce-abyss/80 text-xs">
                  <div>
                    <span className={`font-mono font-bold mr-2 ${dl.amount < 0 ? "text-rose-400" : "text-emerald-300"}`}>
                      {dl.amount < 0 ? `${dl.amount.toLocaleString("vi-VN")}đ` : `+${dl.amount.toLocaleString("vi-VN")}đ`}
                    </span>
                    <span className="font-semibold text-white">{dl.teamName}</span>
                    <span className="text-veloce-silver ml-1.5">— {dl.reason}</span>
                  </div>
                  <span className="font-mono text-[11px] text-veloce-muted">
                    {dl.createdBy} · {dl.createdAt}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === "DISPUTES") {
    return (
      <div className="space-y-5">
        <div className="hud-card rounded-2xl p-5">
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-rose-400" />
            Khiếu nại & Xử lý Sự cố Hiện trường ({state.disputes.length})
          </h1>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="hud-card rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="font-display font-bold text-white">Gửi báo cáo sự cố mới</h2>
            <select
              value={dispMatch}
              onChange={(e) => setDispMatch(e.target.value)}
              className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
            >
              {state.matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} (Bàn {m.seatCode})
                </option>
              ))}
            </select>
            <input
              value={dispTeam}
              onChange={(e) => setDispTeam(e.target.value)}
              placeholder="Tên đội liên quan..."
              className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={3}
              value={dispDesc}
              onChange={(e) => setDispDesc(e.target.value)}
              placeholder="Mô tả sự cố (mạng, Pause, sai đội hình)..."
              className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
            />
            <button
              onClick={async () => {
                if (!dispDesc.trim()) return;
                await apiPost("/api/disputes", {
                  matchId: dispMatch,
                  teamName: dispTeam || "Đội thi đấu",
                  category: "TECHNICAL",
                  description: dispDesc,
                  reportedBy: `${user.name} (${user.tier})`,
                });
                setDispTeam("");
                setDispDesc("");
              }}
              className="w-full py-2.5 rounded-xl bg-rose-500 text-white font-bold text-sm"
            >
              Gửi phiếu khiếu nại
            </button>
          </div>
          <div className="lg:col-span-2 space-y-3">
            {state.disputes.map((d) => (
              <div key={d.id} className="hud-card rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-veloce-cyan font-bold">
                    {d.matchCode} · {d.teamName}
                  </span>
                  <span className={d.status === "RESOLVED" ? "text-emerald-300" : "text-rose-300"}>
                    {d.status}
                  </span>
                </div>
                <p className="text-sm text-veloce-silver">{d.description}</p>
                {d.status !== "RESOLVED" ? (
                  <button
                    onClick={() =>
                      apiPost(`/api/disputes/${d.id}/resolve`, {
                        resolution: "BTC đã kiểm tra hiện trường và chốt phương án tiếp tục trận đấu.",
                        resolvedBy: `${user.name} (${user.tier})`,
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs"
                  >
                    Chốt xử lý khiếu nại
                  </button>
                ) : (
                  <div className="text-xs text-emerald-300">
                    ✓ {d.resolution} ({d.resolvedBy})
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // TASKS (5 stages)
  return (
    <div className="space-y-5">
      <div className="hud-card rounded-2xl p-5">
        <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
          <CheckSquare className="w-6 h-6 text-emerald-400" />
          Quản lý Đầu công việc Giải đấu (5 Giai đoạn)
        </h1>
      </div>

      <div className="hud-card rounded-2xl p-4 flex flex-wrap gap-2.5">
        <input
          value={taskTitle}
          onChange={(e) => setTaskTitle(e.target.value)}
          placeholder="Nhập đầu công việc mới..."
          className="flex-1 min-w-[220px] bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
        />
        <select
          value={taskStage}
          onChange={(e) => setTaskStage(e.target.value)}
          className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
        >
          <option value="PRE_EVENT">GĐ 1: Chuẩn bị & Form</option>
          <option value="LOCK_DRAW">GĐ 2: Chốt & Bốc thăm</option>
          <option value="CHECKIN_DAY">GĐ 3: Check-in sáng giải</option>
          <option value="LIVE_OPS">GĐ 4: Vận hành trực tiếp</option>
          <option value="POST_EVENT">GĐ 5: Tổng kết & Hoàn cọc</option>
        </select>
        <input
          value={taskAssignee}
          onChange={(e) => setTaskAssignee(e.target.value)}
          placeholder="Người phụ trách"
          className="w-44 bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
        />
        <button
          onClick={async () => {
            if (!taskTitle.trim()) return;
            await apiPost("/api/tasks", {
              id: "",
              title: taskTitle,
              stage: taskStage,
              department: user.department,
              assignee: taskAssignee,
              status: "TODO",
              dueLabel: "Trong giải",
            });
            setTaskTitle("");
          }}
          className="px-4 py-2 rounded-xl bg-veloce-blue text-white font-bold text-xs"
        >
          + Giao việc
        </button>
      </div>

      <div className="space-y-2.5">
        {state.tasks.map((t) => (
          <div
            key={t.id}
            className="hud-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-veloce-blue/25 text-veloce-cyan">
                  {t.stage}
                </span>
                <span className="text-veloce-muted">Phụ trách: {t.assignee}</span>
              </div>
              <div
                className={`text-sm font-semibold mt-1 ${
                  t.status === "DONE" ? "line-through text-veloce-muted" : "text-white"
                }`}
              >
                {t.title}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={t.status}
                onChange={(e) => apiPut(`/api/tasks/${t.id}`, { status: e.target.value })}
                className="bg-veloce-abyss border border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
              >
                <option value="TODO">Chưa làm</option>
                <option value="IN_PROGRESS">Đang làm</option>
                <option value="DONE">Hoàn thành ✓</option>
              </select>
              <button
                onClick={() => apiDelete(`/api/tasks/${t.id}`)}
                className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
