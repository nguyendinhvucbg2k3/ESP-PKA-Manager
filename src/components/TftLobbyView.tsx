import React, { useState } from "react";
import { Crown, Flame, Shuffle, CheckCircle2, RotateCcw, Tv } from "lucide-react";
import { Account, AppState, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
}

export function TftLobbyView({ state, user, obsMode = false }: Props) {
  const { openExternal } = useExternalLink();
  const tft = state.tft;
  const canOps = canDo(user, "OPS_CORE");
  // Local draft placements per lobby: lobbyId -> { playerId -> rank 1..8 }
  const [drafts, setDrafts] = useState<Record<string, Record<string, number>>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const getPlayer = (id: string) => tft.players.find((p) => p.id === id);

  const setRank = (lobbyId: string, playerId: string, rank: number) => {
    setDrafts((prev) => {
      const current = { ...(prev[lobbyId] || {}) };
      // Prevent duplicate rank in same lobby: swap or clear existing owner of this rank
      for (const [k, v] of Object.entries(current)) {
        if (v === rank && k !== playerId) delete current[k];
      }
      current[playerId] = rank;
      return { ...prev, [lobbyId]: current };
    });
  };

  const autoFillDemoRanks = (lobbyId: string, playerIds: string[]) => {
    const map: Record<string, number> = {};
    playerIds.forEach((pid, idx) => {
      map[pid] = idx + 1;
    });
    setDrafts((prev) => ({ ...prev, [lobbyId]: map }));
  };

  const submitLobby = async (lobbyId: string) => {
    const placements = drafts[lobbyId] || {};
    if (Object.keys(placements).length < 8) {
      setMsg("Vui lòng chọn đủ hạng từ 1 đến 8 cho cả 8 tuyển thủ trong Lobby!");
      return;
    }
    const res = await apiPost<{ ok: boolean; message: string }>("/api/tft/submit-lobby", {
      lobbyId,
      placements,
    });
    setMsg(res.message);
  };

  // OBS Leaderboard Mode
  if (obsMode) {
    return (
      <div className="min-h-screen p-6 bg-transparent">
        <div className="max-w-3xl mx-auto rounded-2xl bg-[#060D1A]/94 border-2 border-purple-400/60 p-6 shadow-glow-strong space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-3">
              <img src="/pec-logo.png" alt="PEC" className="w-9 h-9" />
              <div>
                <div className="text-[11px] font-mono text-purple-300 uppercase">
                  TFT RIOT SCORING (8→1) · VÁN {tft.currentRound}
                </div>
                <h1 className="font-display text-2xl font-bold text-amber-400">
                  BẢNG XẾP HẠNG ĐẤU TRƯỜNG CHÂN LÝ (TFT)
                </h1>
              </div>
            </div>
            {tft.checkmateEnabled && (
              <span className="px-3 py-1 rounded-full bg-amber-400 text-slate-950 font-mono text-xs font-bold flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" /> CHECKMATE {tft.checkmateThreshold}Đ
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            {tft.players.slice(0, 8).map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between px-4 py-2.5 rounded-xl border ${
                  p.isChampion
                    ? "bg-amber-400/25 border-amber-400"
                    : p.checkmateEligible
                    ? "bg-rose-500/20 border-rose-400"
                    : "bg-veloce-card/85 border-white/10"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-7 h-7 rounded-lg bg-purple-500/30 text-purple-200 font-display font-bold flex items-center justify-center">
                    #{idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-white text-sm flex items-center gap-2">
                      {p.riotId}
                      {p.isChampion && (
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-bold">
                          VÔ ĐỊCH
                        </span>
                      )}
                      {!p.isChampion && p.checkmateEligible && (
                        <span className="px-2 py-0.5 rounded bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
                          CHECKMATE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-veloce-muted">
                      {p.name}{p.faculty?.trim() ? ` · ${p.faculty}` : ""}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono">
                  <span className="text-xl font-bold text-amber-300">{p.totalPoints}đ</span>
                  <span className="text-xs text-veloce-muted ml-2">
                    ({p.top1Count} Top1 · {p.top4Count} Top4)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="hud-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-purple-300 uppercase tracking-widest">
            ĐẤU TRƯỜNG CHÂN LÝ (TFT) · CHUẨN RIOT ESPORTS (8-7-6-5-4-3-2-1)
          </div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2 mt-0.5">
            <Crown className="w-6 h-6 text-amber-400" />
            Quản lý Lobby 8 người · Ván {tft.currentRound}
          </h1>
          <p className="text-xs text-veloce-muted mt-1">
            Chạm chọn hạng 1→8 cho từng tuyển thủ (tự chống trùng hạng) → Tự động cộng điểm, Reseed Snake Draft và xét luật Checkmate 20 điểm!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-xs text-amber-200 font-semibold cursor-pointer">
            <input
              type="checkbox"
              disabled={!canOps}
              checked={tft.checkmateEnabled}
              onChange={(e) =>
                apiPost("/api/tft/config", { checkmateEnabled: e.target.checked })
              }
            />
            <Flame className="w-4 h-4 text-amber-400" />
            Bật Luật Checkmate ({tft.checkmateThreshold}đ)
          </label>

          <button
            disabled={!canOps}
            onClick={() => apiPost("/api/tft/reseed")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-glow disabled:opacity-40"
          >
            <Shuffle className="w-4 h-4" /> Xếp lại Lobby (Reseed Ván {tft.currentRound + 1})
          </button>

          <button
            onClick={() => openExternal(`${getApiBase()}/obs/tft`, "OBS Bảng Xếp Hạng TFT")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 text-veloce-cyan text-xs font-bold border border-veloce-cyan/30"
          >
            <Tv className="w-4 h-4" /> Mở OBS BXH TFT
          </button>

          <button
            disabled={!canOps}
            onClick={() => apiPost("/api/tft/config", { resetAll: true })}
            className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/25 text-veloce-silver"
            title="Reset điểm TFT"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 font-semibold">
          {msg}
        </div>
      )}

      {/* Lobbies Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {tft.lobbies.map((lobby) => {
          const draft = lobby.submitted ? lobby.placements : drafts[lobby.id] || {};
          return (
            <div key={lobby.id} className="hud-card rounded-2xl p-5 space-y-3 border-t-4 border-t-purple-400">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">{lobby.name}</h2>
                  <div className="text-[11px] font-mono text-veloce-muted">
                    {lobby.submitted ? "✓ Đã chốt điểm ván này" : "Chọn thứ hạng 1 → 8"}
                  </div>
                </div>
                {!lobby.submitted && canOps && (
                  <button
                    onClick={() => autoFillDemoRanks(lobby.id, lobby.playerIds)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-mono text-veloce-cyan hover:bg-white/15"
                  >
                    Điền nhanh 1→8
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {lobby.playerIds.map((pid) => {
                  const p = getPlayer(pid);
                  if (!p) return null;
                  const chosenRank = draft[pid];
                  return (
                    <div
                      key={pid}
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-veloce-abyss/80 border border-white/10"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{p.riotId}</span>
                          <span className="text-[10px] font-mono text-amber-300">
                            ({p.totalPoints}đ)
                          </span>
                          {p.checkmateEligible && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-mono font-bold">
                              CHECKMATE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-veloce-muted">
                          {p.name}{p.faculty ? ` · ${p.faculty}` : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
                          <button
                            key={r}
                            disabled={lobby.submitted || !canOps}
                            onClick={() => setRank(lobby.id, pid, r)}
                            className={`w-7 h-7 rounded-lg font-mono text-xs font-bold transition ${
                              chosenRank === r
                                ? r === 1
                                  ? "bg-amber-400 text-slate-950"
                                  : r <= 4
                                  ? "bg-emerald-500 text-slate-950"
                                  : "bg-veloce-blue text-white"
                                : "bg-white/5 text-veloce-muted hover:bg-white/15"
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!lobby.submitted && canOps && (
                <button
                  onClick={() => submitLobby(lobby.id)}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Chốt điểm {lobby.name} (Cộng 8→1đ)
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Overall TFT Standings Table (Riot Tie-breakers + Cut Line Top 8 + Checkmate Bar) */}
      <div className="rounded-2xl overflow-hidden border border-purple-400/40 bg-[#0A1024]/95">
        <div className="p-4 border-b border-white/10 bg-gradient-to-r from-purple-600/25 via-[#14102B] to-[#081022] flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-400" />
            Bảng Xếp Hạng Tổng TFT ({tft.players.length} Tuyển thủ)
          </div>
          <div className="text-[11px] font-mono text-purple-200">
            Cut Line: <strong className="text-emerald-300">Top 8 vào Chung kết</strong> · Tie-breaker: Điểm → Top 1 → Top 4
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-veloce-abyss/80 font-mono uppercase text-veloce-muted border-b border-white/10">
              <tr>
                <th className="px-4 py-3">Hạng</th>
                <th className="px-4 py-3">Riot ID & Tuyển thủ</th>
                <th className="px-4 py-3">Lịch sử từng ván</th>
                <th className="px-4 py-3">Top 1 / Top 4</th>
                {tft.checkmateEnabled && <th className="px-4 py-3">Tiến độ Checkmate</th>}
                <th className="px-4 py-3 text-right">Tổng điểm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {tft.players.map((p, idx) => {
                const isCutLine = idx === 7 && tft.players.length > 8;
                const isTop8 = idx < 8;
                const pct = Math.min(100, Math.round((p.totalPoints / Math.max(1, tft.checkmateThreshold)) * 100));
                return (
                  <tr
                    key={p.id}
                    className={`${
                      p.isChampion
                        ? "bg-amber-400/20"
                        : p.checkmateEligible
                        ? "bg-rose-500/10"
                        : isTop8
                        ? "bg-purple-500/[0.05]"
                        : "opacity-75"
                    } ${isCutLine ? "border-b-2 border-b-emerald-400/70" : ""}`}
                  >
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex w-7 h-7 rounded-lg font-display font-bold items-center justify-center ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : isTop8
                            ? "bg-purple-500/30 text-purple-200"
                            : "bg-white/5 text-veloce-muted"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-white flex items-center gap-2">
                        {p.riotId}
                        {p.isChampion && (
                          <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-bold">
                            VÔ ĐỊCH CHECKMATE
                          </span>
                        )}
                        {!p.isChampion && p.checkmateEligible && (
                          <span className="px-2 py-0.5 rounded bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
                            CHECKMATE
                          </span>
                        )}
                        {isTop8 && !p.isChampion && !p.checkmateEligible && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">
                            TOP 8
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-veloce-muted">
                        {p.name}{p.faculty?.trim() ? ` · ${p.faculty}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1 font-mono">
                        {p.placements.length > 0 ? (
                          p.placements.map((x, rIdx) => (
                            <span
                              key={rIdx}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                x === 1
                                  ? "bg-amber-400 text-slate-950"
                                  : x <= 4
                                  ? "bg-emerald-500/25 text-emerald-300"
                                  : "bg-white/10 text-veloce-silver"
                              }`}
                            >
                              V{rIdx + 1}: #{x}
                            </span>
                          ))
                        ) : (
                          <span className="text-veloce-muted">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-emerald-300 font-bold">
                      {p.top1Count} / {p.top4Count}
                    </td>
                    {tft.checkmateEnabled && (
                      <td className="px-4 py-2.5 w-36">
                        <div className="w-full h-2 rounded-full bg-veloce-abyss border border-white/10 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              p.checkmateEligible
                                ? "bg-gradient-to-r from-rose-500 to-amber-400"
                                : "bg-gradient-to-r from-purple-500 to-veloce-cyan"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[10px] font-mono text-veloce-muted mt-0.5">
                          {p.totalPoints}/{tft.checkmateThreshold}đ
                        </div>
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right font-display text-lg font-bold text-amber-300">
                      {p.totalPoints}đ
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
