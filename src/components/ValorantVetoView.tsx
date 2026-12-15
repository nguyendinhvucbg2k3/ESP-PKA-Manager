import React, { useState } from "react";
import { Crosshair, Ban, CheckCircle2, RotateCcw, Tv, Shield, Sword } from "lucide-react";
import { Account, AppState, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
}

export function ValorantVetoView({ state, user, obsMode = false }: Props) {
  const { openExternal } = useExternalLink();
  const veto = state.valorantVeto;
  const canOps = canDo(user, "OPS_CORE");
  const [teamA, setTeamA] = useState(veto.teamAName);
  const [teamB, setTeamB] = useState(veto.teamBName);
  const [bestOf, setBestOf] = useState(veto.bestOf);

  const activeTurnName = veto.currentTurn === "A" ? veto.teamAName : veto.teamBName;

  const act = (mapName: string, action: "BAN" | "PICK" | "SET_SIDE", sidePick?: "ATTACK" | "DEFENSE") => {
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
        <div className="hud-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-rose-400 uppercase tracking-widest">
              VALORANT TOURNAMENT MODULE · RIOT ID (NAME#TAG)
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2 mt-0.5">
              <Crosshair className="w-6 h-6 text-rose-400" />
              Cấm / Chọn Bản đồ (Map Veto · BO{veto.bestOf})
            </h1>
            <p className="text-xs text-veloce-muted mt-1">
              Mọi thao tác BAN / PICK / Chọn phe Attack-Defense đồng bộ tức thì sang OBS Overlay (<code className="text-rose-300 font-mono">/obs/veto</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => openExternal(`${getApiBase()}/obs/veto`, "OBS VALORANT Map Veto Live")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-bold"
            >
              <Tv className="w-4 h-4" /> Mở OBS Map Veto
            </button>
          </div>
        </div>
      )}

      {/* Setup bar (Desktop only) */}
      {!obsMode && (
        <div className="hud-card rounded-2xl p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[160px]">
            <label className="text-[11px] font-mono text-veloce-muted">Đội A</label>
            <input
              value={teamA}
              onChange={(e) => setTeamA(e.target.value)}
              className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="text-[11px] font-mono text-veloce-muted">Đội B</label>
            <input
              value={teamB}
              onChange={(e) => setTeamB(e.target.value)}
              className="mt-1 w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>
          <select
            value={bestOf}
            onChange={(e) => setBestOf(Number(e.target.value))}
            className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white"
          >
            <option value={1}>BO1</option>
            <option value={3}>BO3</option>
            <option value={5}>BO5</option>
          </select>
          <button
            onClick={resetVeto}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-veloce-blue text-white text-xs font-bold"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Khởi tạo / Reset Veto
          </button>
        </div>
      )}

      {/* Turn Banner */}
      <div className="p-4 rounded-2xl bg-[#0B1D3A]/95 border border-rose-500/40 flex flex-wrap items-center justify-between gap-3">
        <div className="font-display text-lg font-bold text-white">
          <span className="text-veloce-cyan">{veto.teamAName}</span>
          <span className="mx-3 text-rose-400">VS</span>
          <span className="text-amber-300">{veto.teamBName}</span>
        </div>
        <div className="px-3.5 py-1.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-xs font-mono text-rose-200 font-bold">
          LƯỢT HIỆN TẠI: {activeTurnName} (BO{veto.bestOf})
        </div>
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
              className={`rounded-2xl p-4 flex flex-col justify-between min-h-[210px] border transition ${
                isBanned
                  ? "bg-slate-950/80 border-rose-500/40 opacity-55"
                  : isPicked
                  ? "bg-emerald-950/50 border-emerald-400 shadow-glow"
                  : isDecider
                  ? "bg-amber-950/50 border-amber-400 shadow-glow"
                  : "bg-[#0D1E3B]/92 border-white/15 hover:border-veloce-cyan"
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span
                    className={`px-2 py-0.5 rounded font-bold ${
                      isBanned
                        ? "bg-rose-500/25 text-rose-300"
                        : isPicked
                        ? "bg-emerald-500 text-slate-950"
                        : isDecider
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/10 text-veloce-silver"
                    }`}
                  >
                    {m.status}
                  </span>
                  {m.order && <span className="text-veloce-muted">#{m.order}</span>}
                </div>
                <h3 className="font-display text-2xl font-bold text-white mt-3 uppercase tracking-wider">
                  {m.name}
                </h3>
                {m.actedBy && (
                  <div className="text-[11px] font-mono text-veloce-silver mt-1 truncate">
                    Bởi: {m.actedBy}
                  </div>
                )}
                {m.sidePick && (
                  <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-veloce-blue/30 text-veloce-cyan text-[11px] font-mono font-bold">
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
                <div className="pt-3 space-y-1.5">
                  {m.status === "AVAILABLE" ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => act(m.name, "BAN")}
                        className="py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500 text-rose-200 hover:text-white text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <Ban className="w-3 h-3" /> BAN
                      </button>
                      <button
                        onClick={() => act(m.name, "PICK")}
                        className="py-1.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500 text-emerald-200 hover:text-slate-950 text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" /> PICK
                      </button>
                    </div>
                  ) : (isPicked || isDecider) && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => act(m.name, "SET_SIDE", "ATTACK")}
                        className={`py-1 rounded-lg text-[10px] font-mono font-bold border ${
                          m.sidePick === "ATTACK"
                            ? "bg-rose-500 text-white border-rose-400"
                            : "bg-white/5 text-veloce-silver border-white/10"
                        }`}
                      >
                        ATK
                      </button>
                      <button
                        onClick={() => act(m.name, "SET_SIDE", "DEFENSE")}
                        className={`py-1 rounded-lg text-[10px] font-mono font-bold border ${
                          m.sidePick === "DEFENSE"
                            ? "bg-veloce-cyan text-slate-950 border-veloce-cyan"
                            : "bg-white/5 text-veloce-silver border-white/10"
                        }`}
                      >
                        DEF
                      </button>
                    </div>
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
