import React, { useState } from "react";
import { Crosshair, Ban, CheckCircle2, RotateCcw, Tv, Shield, Sword } from "lucide-react";
import { Account, AppState, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";
import { LiveStatusPill, TacticalOptic } from "./fragma/TacticalGlass";
import { getFormatDefinition } from "../engine/tournamentRules";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
}

export function ValorantVetoView({ state, user, obsMode = false }: Props) {
  const { openExternal } = useExternalLink();
  const veto = state.valorantVeto;
  const canOps = canDo(user, "OPS_CORE");
  const activeFmt = getFormatDefinition("VALORANT", state.config.format);
  const ruleset = { ...activeFmt.defaultRuleset, ...(state.config.rulesetConfig || {}) };
  const [teamA, setTeamA] = useState(veto.teamAName);
  const [teamB, setTeamB] = useState(veto.teamBName);
  const [bestOf, setBestOf] = useState(veto.bestOf);

  const activeTurnName = veto.currentTurn === "A" ? veto.teamAName : veto.teamBName;

  const act = (
    mapName: string,
    action: "BAN" | "PICK" | "SET_SIDE",
    sidePick?: "ATTACK" | "DEFENSE"
  ) => {
    if (obsMode || !canOps) return;
    apiPost("/api/valorant/veto/action", { mapName, action, sidePick });
  };

  const resetVeto = () => {
    apiPost("/api/valorant/veto/init", {
      matchCode: veto.matchCode,
      bestOf,
      teamAName: teamA,
      teamBName: teamB,
    });
  };

  return (
    <div className={obsMode ? "p-6" : "space-y-5"}>
      {!obsMode && (
        <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <TacticalOptic accent="rgba(255, 70, 85, 0.24)" />
          <div className="relative space-y-1.5">
            <div className="text-[11px] font-mono font-bold text-[#FF4655] uppercase tracking-[0.2em]">
              VALORANT · {activeFmt.shortName} · RIOT ID (NAME#TAG)
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
              <Crosshair className="w-6 h-6 text-[#FF4655]" />
              Cấm / Chọn Bản đồ (Map Veto · BO{veto.bestOf})
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <LiveStatusPill
                tone="rose"
                label="Ưu tiên Veto:"
                value={
                  ruleset.valVetoPriority === "SKIRMISH_1V1"
                    ? "1v1 Skirmish (FT5, tắt kỹ năng)"
                    : "Hạt giống / Tung đồng xu"
                }
              />
              <LiveStatusPill
                tone="neutral"
                label="Timeout:"
                value={`${ruleset.valTacTimeoutReg ?? 2}×${ruleset.valTacTimeoutSec ?? 60}s + ${
                  ruleset.valTacTimeoutOt ?? 1
                } OT`}
              />
              {ruleset.valUpperDoubleBan && (
                <LiveStatusPill tone="amber" value="Upper 2-Ban (BO5 GF)" />
              )}
              {ruleset.valAllowChronobreak && (
                <LiveStatusPill tone="emerald" value="Chronobreak Ready" />
              )}
            </div>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openExternal(`${getApiBase()}/obs/veto`, "OBS VALORANT Map Veto Live")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FF4655]/18 hover:bg-[#FF4655]/28 border border-[#FF4655]/45 text-rose-100 text-xs font-bold transition"
            >
              <Tv className="w-4 h-4" /> Mở OBS Map Veto
            </button>
          </div>
        </section>
      )}

      {/* Setup bar (Desktop only) */}
      {!obsMode && (
        <div className="hud-card rounded-2xl p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[160px]">
            <label className="block text-[10px] font-mono font-semibold uppercase tracking-wider text-veloce-muted mb-1">
              Đội A (Seed cao hơn)
            </label>
            <input
              value={teamA}
              onChange={(e) => setTeamA(e.target.value)}
              className="tactical-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="block text-[10px] font-mono font-semibold uppercase tracking-wider text-veloce-muted mb-1">
              Đội B
            </label>
            <input
              value={teamB}
              onChange={(e) => setTeamB(e.target.value)}
              className="tactical-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono font-semibold uppercase tracking-wider text-veloce-muted mb-1">
              Thể thức
            </label>
            <div className="inline-flex p-1 rounded-xl bg-black/40 border border-white/10">
              {[1, 3, 5].map((bo) => (
                <button
                  key={bo}
                  type="button"
                  onClick={() => setBestOf(bo)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                    bestOf === bo
                      ? "bg-[#FF4655] text-white shadow"
                      : "text-veloce-muted hover:text-white"
                  }`}
                >
                  BO{bo}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={resetVeto}
            className="tactical-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Khởi tạo / Reset Veto
          </button>
        </div>
      )}

      {/* Turn Banner */}
      <div className="hud-card rounded-2xl px-5 py-4 border-[#FF4655]/35 flex flex-wrap items-center justify-between gap-3">
        <div className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-3">
          <span className="text-sky-300">{veto.teamAName}</span>
          <span className="px-2 py-0.5 rounded-md bg-[#FF4655]/20 border border-[#FF4655]/40 text-xs font-mono text-rose-200">
            VS
          </span>
          <span className="text-amber-300">{veto.teamBName}</span>
        </div>
        <LiveStatusPill
          tone="rose"
          pulse
          label="LƯỢT HIỆN TẠI:"
          value={`${activeTurnName} (BO${veto.bestOf})`}
        />
      </div>

      {/* 7-Map Visual Veto Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        {veto.maps.map((m) => {
          const isBanned = m.status === "BANNED";
          const isPicked = m.status === "PICKED";
          const isDecider = m.status === "DECIDER";

          return (
            <div
              key={m.name}
              className={`relative rounded-2xl p-4 flex flex-col justify-between min-h-[224px] border backdrop-blur-md transition-all duration-200 overflow-hidden ${
                isBanned
                  ? "bg-black/55 border-rose-500/25 opacity-55"
                  : isPicked
                  ? "bg-gradient-to-b from-emerald-500/18 via-[#0B1D2C]/90 to-[#060E1B]/95 border-emerald-400/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_12px_28px_-10px_rgba(16,185,129,0.35)]"
                  : isDecider
                  ? "bg-gradient-to-b from-amber-400/20 via-[#1A1610]/90 to-[#080E1A]/95 border-amber-400/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_12px_28px_-10px_rgba(245,158,11,0.35)]"
                  : "hud-card hover:border-white/25 hover:-translate-y-0.5"
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold tracking-wider ${
                      isBanned
                        ? "bg-rose-500/20 border border-rose-400/30 text-rose-300"
                        : isPicked
                        ? "bg-emerald-400 text-slate-950"
                        : isDecider
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/10 text-veloce-silver"
                    }`}
                  >
                    {m.status}
                  </span>
                  {m.order && (
                    <span className="text-veloce-muted font-bold tabular-nums">
                      #{m.order}
                    </span>
                  )}
                </div>

                <h3
                  className={`font-display text-2xl font-bold mt-3.5 uppercase tracking-wider ${
                    isBanned ? "text-veloce-muted line-through decoration-rose-400/70" : "text-white"
                  }`}
                >
                  {m.name}
                </h3>

                {m.actedBy && (
                  <div className="text-[11px] font-mono text-veloce-silver mt-1.5 truncate">
                    Bởi: <span className="text-white font-semibold">{m.actedBy}</span>
                  </div>
                )}

                {m.sidePick && (
                  <div
                    className={`mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold ${
                      m.sidePick === "ATTACK"
                        ? "bg-[#FF4655]/20 border-[#FF4655]/45 text-rose-200"
                        : "bg-sky-500/20 border-sky-400/45 text-sky-200"
                    }`}
                  >
                    {m.sidePick === "ATTACK" ? (
                      <Sword className="w-3 h-3" />
                    ) : (
                      <Shield className="w-3 h-3" />
                    )}
                    {m.sidePick}
                  </div>
                )}
              </div>

              {!obsMode && canOps && (
                <div className="pt-4 space-y-1.5">
                  {m.status === "AVAILABLE" ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => act(m.name, "BAN")}
                        className="py-1.5 rounded-xl bg-rose-500/20 hover:bg-[#FF4655] border border-rose-400/35 text-rose-200 hover:text-white text-xs font-bold flex items-center justify-center gap-1 transition active:scale-[0.97]"
                      >
                        <Ban className="w-3 h-3" /> BAN
                      </button>
                      <button
                        type="button"
                        onClick={() => act(m.name, "PICK")}
                        className="py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-400 border border-emerald-400/35 text-emerald-200 hover:text-slate-950 text-xs font-bold flex items-center justify-center gap-1 transition active:scale-[0.97]"
                      >
                        <CheckCircle2 className="w-3 h-3" /> PICK
                      </button>
                    </div>
                  ) : (
                    (isPicked || isDecider) && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => act(m.name, "SET_SIDE", "ATTACK")}
                          className={`py-1.5 rounded-xl text-[10px] font-mono font-bold border transition ${
                            m.sidePick === "ATTACK"
                              ? "bg-[#FF4655] text-white border-[#FF4655]"
                              : "bg-white/5 hover:bg-white/12 text-veloce-silver border-white/10"
                          }`}
                        >
                          ATK
                        </button>
                        <button
                          type="button"
                          onClick={() => act(m.name, "SET_SIDE", "DEFENSE")}
                          className={`py-1.5 rounded-xl text-[10px] font-mono font-bold border transition ${
                            m.sidePick === "DEFENSE"
                              ? "bg-sky-400 text-slate-950 border-sky-300"
                              : "bg-white/5 hover:bg-white/12 text-veloce-silver border-white/10"
                          }`}
                        >
                          DEF
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
