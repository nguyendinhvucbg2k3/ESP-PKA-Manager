import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  MapPin,
  DoorOpen,
  Monitor,
  QrCode,
  ShieldCheck,
  ShieldAlert,
  Wifi,
  X,
  ExternalLink,
  Printer,
} from "lucide-react";
import { Account, AppState, Seat, Team, canDo } from "../types";
import { apiPost, buildQrCheckinUrl, getApiBase } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";
import { TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  user: Account;
}

export function SeatingMapView({ state, user }: Props) {
  const [hall, setHall] = useState<"HT1" | "HT2">("HT1");
  const [selected, setSelected] = useState<Seat | null>(null);
  const canOps = canDo(user, "OPS_CORE");

  const hallSeats = state.seats.filter((s) => s.hall === hall);
  const leftZone = hall === "HT1" ? "A" : "C";
  const rightZone = hall === "HT1" ? "B" : "D";
  const getTeam = (id?: string) => state.teams.find((t) => t.id === id);

  const renderSeat = (seat: Seat) => {
    const t = getTeam(seat.teamId);
    const borderCls =
      seat.groupZone === "A"
        ? "border-l-sky-400"
        : seat.groupZone === "B"
        ? "border-l-amber-400"
        : seat.groupZone === "C"
        ? "border-l-rose-400"
        : "border-l-emerald-400";
    return (
      <button
        key={seat.id}
        type="button"
        onClick={() => setSelected(seat)}
        className={`w-full text-left p-2.5 rounded-xl border border-white/10 border-l-4 ${borderCls} backdrop-blur-md transition hover:-translate-y-0.5 ${
          seat.status === "ISSUE"
            ? "bg-rose-950/45 border-rose-500/45"
            : seat.status === "PLAYING"
            ? "bg-amber-950/30 border-amber-400/40"
            : seat.status === "READY"
            ? "bg-emerald-950/35 border-emerald-400/40"
            : "bg-black/35 hover:border-white/25"
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="font-bold text-veloce-cyan">{seat.code}</span>
          <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] text-veloce-frost">
            {seat.status}
          </span>
        </div>
        <div className="text-xs font-semibold text-white truncate mt-1">
          {t ? `[${t.shortTag}] ${t.name}` : "Bàn trống"}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-wrap items-center justify-between gap-4">
        <TacticalOptic accent="rgba(56, 189, 248, 0.22)" />
        <div className="relative space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-sky-300">
            VENUE SEATING MAP · REALTIME CHECK-IN SYNC
          </div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <MapPin className="w-6 h-6 text-sky-400" />
            Sơ đồ Chỗ ngồi Hội trường ({hall})
          </h1>
          <p className="text-xs text-veloce-silver">
            Tự động chuyển xanh (READY) ngay khi Leader quét QR Check-in trên điện thoại (Wi-Fi hoặc 4G).
          </p>
        </div>

        <div className="relative inline-flex rounded-xl bg-black/40 p-1 border border-white/10">
          {(["HT1", "HT2"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHall(h)}
              className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                hall === h
                  ? "bg-[var(--accent-primary)] text-white shadow"
                  : "text-veloce-muted hover:text-white"
              }`}
            >
              {h} ({h === "HT1" ? "Bảng A & B" : "Bảng C & D"})
            </button>
          ))}
        </div>
      </section>

      <div className="hud-card rounded-3xl p-5 space-y-5">
        <div className="py-2.5 rounded-xl bg-veloce-blue/20 border border-veloce-cyan/40 text-center font-display text-sm font-bold tracking-widest flex items-center justify-center gap-2">
          <Monitor className="w-4 h-4 text-veloce-cyan" />
          SÂN KHẤU CHÍNH & MÀN HÌNH LED ({hall})
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <div className="font-display font-bold text-sm text-veloce-cyan">
              KHU BẢNG {leftZone}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {hallSeats.filter((s) => s.groupZone === leftZone).map(renderSeat)}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-display font-bold text-sm text-amber-300">
              KHU BẢNG {rightZone}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {hallSeats.filter((s) => s.groupZone === rightZone).map(renderSeat)}
            </div>
          </div>
        </div>

        <div className="flex justify-center">
          <div className="px-8 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-display font-bold flex items-center gap-2">
            <DoorOpen className="w-4 h-4" />
            CỬA RA VÀO & BÀN QUÉT QR CHECK-IN
          </div>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="hud-card-active rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                Bàn {selected.code} ({selected.hall})
              </h3>
              <button onClick={() => setSelected(null)} className="p-1.5 text-veloce-silver">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-mono text-veloce-muted uppercase">Đội ngồi</label>
              <select
                disabled={!canOps}
                value={selected.teamId ?? ""}
                onChange={async (e) => {
                  const val = e.target.value;
                  await apiPost(`/api/seats/${selected.id}`, {
                    teamId: val || undefined,
                    clearTeam: !val,
                  });
                  setSelected({ ...selected, teamId: val || undefined });
                }}
                className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="">— Để trống —</option>
                {state.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.shortTag}] {t.name} (Bảng {t.group})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(["EMPTY", "ASSIGNED", "READY", "PLAYING", "ISSUE"] as const).map((st) => (
                <button
                  key={st}
                  disabled={!canOps}
                  onClick={async () => {
                    await apiPost(`/api/seats/${selected.id}`, { status: st });
                    setSelected({ ...selected, status: st });
                  }}
                  className={`py-2 rounded-lg text-xs font-mono font-bold border ${
                    selected.status === st
                      ? "bg-veloce-blue text-white border-veloce-cyan"
                      : "bg-veloce-abyss border-white/10 text-veloce-silver"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TeamsAndQrAuditView({ state }: Props) {
  const { openExternal } = useExternalLink();
  const [qrTeam, setQrTeam] = useState<Team | null>(null);
  const [search, setSearch] = useState("");

  const filtered = state.teams.filter(
    (t) =>
      !search.trim() ||
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.shortTag.toLowerCase().includes(search.toLowerCase()) ||
      t.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-wrap items-center justify-between gap-4">
        <TacticalOptic accent="rgba(16, 185, 129, 0.2)" />
        <div className="relative space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-emerald-300">
            TEAMS ROSTER · QR CHECK-IN · VENUE IP AUDIT
          </div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <QrCode className="w-6 h-6 text-emerald-400" />
            Đội tuyển, Thẻ QR Check-in (5+2) & Lịch sử IP nơi thi đấu
          </h1>
          <p className="text-xs text-veloce-silver">
            Đã Check-in:{" "}
            <span className="text-emerald-300 font-mono font-bold tabular-nums">
              {state.teams.filter((t) => t.checkedIn).length}/{state.teams.length} đội
            </span>{" "}
            · Mã QR chứa Deep-Link HTTPS có chữ ký bảo mật.
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm đội / mã bàn..."
            className="tactical-input rounded-xl px-3.5 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => openExternal(`${getApiBase()}/checkin`, "Cổng Quét QR Check-in")}
            className="tactical-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold"
          >
            <ExternalLink className="w-4 h-4" /> Mở Cổng Quét QR
          </button>
        </div>
      </section>

      {/* Teams Table */}
      <div className="hud-card rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/35 font-mono uppercase text-veloce-muted border-b border-white/10">
              <tr>
                <th className="px-4 py-3">Mã</th>
                <th className="px-4 py-3">Đội tuyển & Khoa</th>
                <th className="px-4 py-3">Check-in</th>
                <th className="px-4 py-3">Địa chỉ IP Check-in</th>
                <th className="px-4 py-3 text-right">Thẻ QR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-white/[0.03]">
                  <td className="px-4 py-3 font-mono font-bold text-veloce-cyan">{t.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-white">
                      [{t.shortTag}] {t.name}
                    </div>
                    <div className="text-[11px] text-veloce-muted">
                      {t.faculty?.trim() ? `${t.faculty} · ` : ""}Bảng {t.group} · ĐT: {t.captainPhone}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {t.checkedIn ? (
                      <span className="text-emerald-300 font-bold">✓ {t.checkedInAt}</span>
                    ) : (
                      <span className="text-veloce-muted">Chưa đến</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {t.checkedInIp ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          t.checkedInIpStatus === "VENUE_VERIFIED"
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : t.checkedInIpStatus === "LEADER_4G"
                            ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                            : "bg-rose-500/20 border-rose-500/40 text-rose-200"
                        }`}
                      >
                        {t.checkedInIpStatus === "VENUE_VERIFIED" ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : t.checkedInIpStatus === "LEADER_4G" ? (
                          <Wifi className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        )}
                        {t.checkedInIp}
                      </span>
                    ) : (
                      <span className="text-veloce-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setQrTeam(t)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-veloce-blue/25 hover:bg-veloce-blue text-veloce-cyan hover:text-white font-semibold transition"
                    >
                      <QrCode className="w-3.5 h-3.5" /> Xem Thẻ QR
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Check-in IP Audit Log */}
      <div className="hud-card rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-lg font-bold text-white">
          Nhật ký Quét QR & Kiểm tra IP tại Nơi Thi đấu (SQLite)
        </h2>
        <div className="space-y-2">
          {state.checkinLogs.slice(0, 10).map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-veloce-abyss/80 border border-white/5 text-xs font-mono"
            >
              <div>
                <span className="text-veloce-cyan font-bold mr-2">{log.timestamp}</span>
                <span className="text-white font-semibold">{log.teamName}</span>
                <span className="text-veloce-muted ml-2">
                  ({log.mainPresent} chính + {log.subPresent} dự bị · Quét bởi {log.checkedInBy})
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded border ${
                  log.ipStatus === "VENUE_VERIFIED"
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : log.ipStatus === "LEADER_4G"
                    ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                    : "bg-rose-500/20 border-rose-500/40 text-rose-200"
                }`}
              >
                {log.ipStatus} · {log.clientIp}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Team QR Card Modal */}
      {qrTeam && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0A1529] border border-veloce-cyan/50 shadow-2xl rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-veloce-cyan">
                  THẺ QR CHECK-IN CÓ CHỮ KÝ · BÀN {qrTeam.code}
                </div>
                <h3 className="font-display text-xl font-bold text-white">
                  [{qrTeam.shortTag}] {qrTeam.name}
                </h3>
              </div>
              <button onClick={() => setQrTeam(null)} className="p-1.5 text-veloce-silver">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white text-slate-950 rounded-2xl p-5 flex flex-col items-center">
              <QRCodeSVG
                value={buildQrCheckinUrl(state.network, qrTeam.qrToken, qrTeam.qrSig)}
                size={200}
                level="M"
              />
              <div className="mt-3 font-mono text-xs font-bold">{qrTeam.qrToken}</div>
              <div className="text-[10px] font-mono text-slate-500 break-all text-center mt-1">
                {buildQrCheckinUrl(state.network, qrTeam.qrToken, qrTeam.qrSig)}
              </div>
            </div>

            <div className="flex justify-between items-center gap-2">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold text-white"
              >
                <Printer className="w-4 h-4" /> In Thẻ QR
              </button>
              <button
                onClick={() =>
                  openExternal(
                    buildQrCheckinUrl(state.network, qrTeam.qrToken, qrTeam.qrSig),
                    `Form Check-in QR [${qrTeam.shortTag}]`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold"
              >
                <ExternalLink className="w-4 h-4" /> Test Form Check-in ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
