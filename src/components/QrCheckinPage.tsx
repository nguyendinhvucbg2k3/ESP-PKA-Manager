import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  Wifi,
  ScanLine,
  ArrowLeft,
} from "lucide-react";
import { apiGet, apiPost } from "../api";
import { Team } from "../types";
import { TacticalLoader, TacticalOptic } from "./fragma/TacticalGlass";

interface LookupResult {
  ok: boolean;
  sigValid?: boolean;
  team?: Team;
  seatLabel?: string;
  clientIp: string;
  ipStatus: "VENUE_VERIFIED" | "LEADER_4G" | "SUSPICIOUS";
  strictBlocked?: boolean;
  message: string;
}

function playBeep(success: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = success ? 880 : 280;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close();
    }, success ? 140 : 260);
  } catch {
    // Ignore audio context block
  }
}

export function QrCheckinPage() {
  const [leaderName, setLeaderName] = useState(
    () => localStorage.getItem("veo_leader_name") || "Leader Check-in"
  );
  const [manualCode, setManualCode] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [presentIds, setPresentIds] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null);

  const performLookup = async (raw: string) => {
    let token = raw.trim();
    let sig = "";
    try {
      if (token.startsWith("http")) {
        const u = new URL(token);
        token = u.searchParams.get("token") || token;
        sig = u.searchParams.get("sig") || "";
      }
    } catch {
      // keep raw
    }
    if (!token) return;

    try {
      const res = await apiGet<LookupResult>(
        `/api/checkin/lookup?token=${encodeURIComponent(token)}&sig=${encodeURIComponent(
          sig
        )}&leader_name=${encodeURIComponent(leaderName)}`
      );
      setLookup(res);
      if (res.ok && res.team) {
        // Pre-tick all MAIN players for < 3 second confirmation
        setPresentIds(
          res.team.roster.filter((p) => p.role === "MAIN").map((p) => p.id)
        );
        playBeep(true);
      } else {
        playBeep(false);
      }
    } catch {
      setBanner({ ok: false, text: "Không kết nối được máy chủ PEC Cloud. Vui lòng kiểm tra mạng!" });
    }
  };

  // Auto-lookup if opened via native phone camera deep-link (/checkin?token=...&sig=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) {
      const sig = params.get("sig") || "";
      performLookup(
        sig ? `${window.location.origin}/checkin?token=${token}&sig=${sig}` : token
      );
    }
    return () => {
      scannerRef.current?.stop().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCamera = async () => {
    setBanner(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const qr = new Html5Qrcode("veo-mobile-qr");
      scannerRef.current = qr;
      setCameraOn(true);
      await qr.start(
        { facingMode: "environment" },
        { fps: 12, qrbox: { width: 230, height: 230 } },
        (decoded) => {
          qr.stop().catch(() => {});
          setCameraOn(false);
          performLookup(decoded);
        },
        () => {}
      );
    } catch {
      setCameraOn(false);
      setBanner({
        ok: false,
        text: "Trình duyệt cần HTTPS (bật Cổng 4G Cloudflare Tunnel trong App Rust) để mở Camera. Bạn vẫn có thể nhập mã bàn (vd: A1) bên dưới!",
      });
    }
  };

  const confirmCheckIn = async () => {
    if (!lookup?.team) return;
    setConfirming(true);
    try {
      const res = await apiPost<{ ok: boolean; message: string; clientIp?: string }>(
        "/api/checkin/confirm",
        {
          teamId: lookup.team.id,
          presentPlayerIds: presentIds,
          checkedInBy: leaderName,
          leaderAuthenticated: true,
        }
      );
      if (res.ok) {
        playBeep(true);
        setBanner({
          ok: true,
          text: `✓ ĐÃ CHECK-IN [${lookup.team.shortTag}] · ${lookup.seatLabel} · IP: ${res.clientIp}`,
        });
        setLookup(null);
        setManualCode("");
      } else {
        playBeep(false);
        setBanner({ ok: false, text: res.message });
      }
    } finally {
      setConfirming(false);
    }
  };

  const togglePlayer = (id: string) => {
    setPresentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="min-h-screen max-w-md mx-auto p-4 space-y-4">
      {/* Compact Frosted Header */}
      <header className="hud-card-active rounded-2xl px-4 py-3 flex items-center justify-between overflow-hidden">
        <TacticalOptic accent="rgba(16, 185, 129, 0.22)" />
        <div className="relative flex items-center gap-2.5">
          <img
            src="/pec-logo.png"
            alt="PEC"
            className="w-9 h-9 rounded-xl border border-white/15 shadow-glow"
          />
          <div>
            <div className="text-[10px] font-mono font-bold tracking-[0.16em] text-veloce-cyan uppercase">
              PEC QR CHECK-IN · WI-FI & 4G
            </div>
            <div className="font-display font-bold text-base text-white">
              Quét QR Xác nhận Nhanh
            </div>
          </div>
        </div>
        <a
          href="/"
          aria-label="Quay về trang chính"
          className="relative p-2 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-veloce-silver transition"
        >
          <ArrowLeft className="w-4 h-4" />
        </a>
      </header>

      {/* Leader Name (1-time) */}
      <div className="hud-card rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
        <span className="font-mono text-veloce-muted shrink-0">Người trực:</span>
        <input
          value={leaderName}
          onChange={(e) => {
            setLeaderName(e.target.value);
            localStorage.setItem("veo_leader_name", e.target.value);
          }}
          className="tactical-input flex-1 rounded-xl px-3 py-1.5 text-xs"
        />
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-semibold border backdrop-blur-md ${
            banner.ok
              ? "bg-emerald-500/18 border-emerald-400/45 text-emerald-200"
              : "bg-rose-500/18 border-rose-400/45 text-rose-200"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* ULTRA-SIMPLE 1-FORM CONFIRMATION MODAL */}
      {lookup?.team ? (
        <div className="hud-card-active rounded-3xl p-5 space-y-4 overflow-hidden">
          <TacticalOptic accent="rgba(16, 185, 129, 0.2)" />
          {/* 1. Team + Seat + Deposit */}
          <div className="relative flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-mono text-veloce-cyan font-bold">
                {lookup.seatLabel} · BẢNG {lookup.team.group}
              </div>
              <h2 className="font-display text-2xl font-bold text-white leading-tight mt-0.5">
                [{lookup.team.shortTag}] {lookup.team.name}
              </h2>
              <div className="text-xs text-veloce-muted mt-0.5">
                {lookup.team.faculty ? `${lookup.team.faculty} · ` : ""}ĐT: {lookup.team.captainPhone}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-xl text-[11px] font-mono font-bold shrink-0 border ${
                lookup.team.depositStatus === "UNPAID"
                  ? "bg-rose-500/20 border-rose-400/40 text-rose-200"
                  : "bg-emerald-500/18 border-emerald-400/40 text-emerald-200"
              }`}
            >
              {lookup.team.depositStatus === "UNPAID" ? "CHƯA CỌC" : "ĐÃ CỌC ✓"}
            </span>
          </div>

          {lookup.team.checkedIn && (
            <div className="relative p-3 rounded-xl bg-amber-500/18 border border-amber-400/45 text-xs text-amber-200 font-semibold">
              ⚠ Đội này đã Check-in lúc {lookup.team.checkedInAt} bởi {lookup.team.checkedInBy}.
            </div>
          )}

          {/* 2. Fast 5+2 Checklist (Pre-ticked MAIN) */}
          <div className="relative space-y-1.5">
            <div className="text-[11px] font-mono uppercase text-veloce-muted tabular-nums">
              Xác nhận thành viên có mặt ({presentIds.length}/{lookup.team.roster.length})
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {lookup.team.roster.map((p) => {
                const ticked = presentIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePlayer(p.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition active:scale-[0.99] ${
                      ticked
                        ? "bg-emerald-500/15 border-emerald-400/45 text-white"
                        : "bg-black/40 border-white/10 text-veloce-muted"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono mr-1.5 px-1.5 py-0.5 rounded-md bg-white/10">
                        {p.role === "MAIN" ? "CHÍNH" : "DỰ BỊ"}
                      </span>
                      <span className="text-xs font-bold">{p.ign}</span>
                      <span className="text-[11px] text-veloce-muted ml-1.5">
                        ({p.uid || p.name})
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold">
                      {ticked ? "✓" : "○"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Venue IP Status Badge */}
          <div
            className={`relative px-3.5 py-2.5 rounded-xl text-xs font-mono flex items-center justify-between border ${
              lookup.ipStatus === "VENUE_VERIFIED"
                ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                : lookup.ipStatus === "LEADER_4G"
                ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                : "bg-rose-500/20 border-rose-400/45 text-rose-200"
            }`}
          >
            <span className="flex items-center gap-1.5">
              {lookup.ipStatus === "VENUE_VERIFIED" ? (
                <ShieldCheck className="w-4 h-4" />
              ) : lookup.ipStatus === "LEADER_4G" ? (
                <Wifi className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
              {lookup.ipStatus === "VENUE_VERIFIED"
                ? "IP Hội trường hợp lệ"
                : lookup.ipStatus === "LEADER_4G"
                ? "Mạng 4G Leader"
                : "Cảnh báo IP lạ"}
            </span>
            <span className="tabular-nums">{lookup.clientIp}</span>
          </div>

          {/* 4. ONE BIG CONFIRM BUTTON */}
          <div className="relative flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setLookup(null)}
              className="px-4 py-3.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs font-bold text-veloce-silver transition"
            >
              Quét lại
            </button>
            <button
              type="button"
              disabled={confirming || lookup.strictBlocked}
              onClick={confirmCheckIn}
              className="flex-1 py-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-base font-bold flex items-center justify-center gap-2 shadow-lg transition active:scale-[0.98] disabled:opacity-40"
            >
              {confirming ? (
                <TacticalLoader size={18} label="Đang lưu..." compact />
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  <span>XÁC NHẬN CHECK-IN</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        /* Camera Scanner + Fast Manual Code Box */
        <div className="hud-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="rounded-2xl overflow-hidden bg-black/45 border border-white/10 p-3 text-center">
            <div id="veo-mobile-qr" className="w-full" />
            {!cameraOn && (
              <button
                type="button"
                onClick={startCamera}
                className="tactical-btn-primary w-full py-4 rounded-xl font-display font-bold text-base flex items-center justify-center gap-2"
              >
                <Camera className="w-5 h-5" />
                Mở Camera Quét Mã QR
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-mono text-veloce-muted uppercase flex items-center gap-1.5">
              <ScanLine className="w-3.5 h-3.5 text-veloce-cyan" />
              Hoặc gõ nhanh mã bàn / mã đội (vd: A1, B3, D2)
            </div>
            <div className="flex gap-2">
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && performLookup(manualCode)}
                placeholder="A1 hoặc PEC-LQ-..."
                className="tactical-input flex-1 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => performLookup(manualCode)}
                className="tactical-btn-primary px-5 py-2.5 rounded-xl font-bold text-sm"
              >
                Tìm
              </button>
            </div>
          </div>

          {lookup && !lookup.ok && (
            <div className="p-3 rounded-xl bg-rose-500/18 border border-rose-400/40 text-xs text-rose-200">
              {lookup.message}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
