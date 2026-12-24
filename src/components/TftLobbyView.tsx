import React, { useState } from "react";
import { Crown, Flame, Shuffle, CheckCircle2, RotateCcw, Tv } from "lucide-react";
import { Account, AppState, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";
import { LiveStatusPill, TacticalOptic } from "./fragma/TacticalGlass";
import { getFormatDefinition, sortTftPlayersOfficial } from "../engine/tournamentRules";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
}

export function TftLobbyView({ state, user, obsMode = false }: Props) {
  const { openExternal } = useExternalLink();
  const tft = state.tft;
  const canOps = canDo(user, "OPS_CORE");
  const activeFmt = getFormatDefinition("TFT", state.config.format);
  const ruleset = { ...activeFmt.defaultRuleset, ...(state.config.rulesetConfig || {}) };
  const sortedPlayers = sortTftPlayersOfficial(tft.players);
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
        <div className="hud-card-active max-w-3xl mx-auto rounded-3xl border-amber-400/50 p-6 space-y-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
            <div className="flex items-center gap-3">
              <img
                src="/pec-logo.png"
                alt="PEC"
                className="w-10 h-10 rounded-xl border border-white/15"
              />
              <div>
                <div className="text-[11px] font-mono font-bold tracking-[0.18em] text-amber-300 uppercase">
                  TFT RIOT SCORING (8→1) · VÁN {tft.currentRound}
                </div>
                <h1 className="font-display text-2xl font-bold text-white">
                  BẢNG XẾP HẠNG ĐẤU TRƯỜNG CHÂN LÝ
                </h1>
              </div>
            </div>
            {tft.checkmateEnabled && (
              <LiveStatusPill
                tone="amber"
                pulse
                icon={<Flame className="w-3.5 h-3.5 text-amber-300" />}
                value={`CHECKMATE ${tft.checkmateThreshold}Đ`}
              />
            )}
          </div>

          <div className="space-y-1.5">
            {sortedPlayers.slice(0, 8).map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between px-4 py-2.5 rounded-2xl border ${
                  p.isChampion
                    ? "bg-amber-400/20 border-amber-400/70"
                    : p.checkmateEligible
                    ? "bg-rose-500/18 border-rose-400/60"
                    : "bg-black/35 border-white/10"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-7 h-7 rounded-lg font-display font-bold flex items-center justify-center text-xs ${
                      idx === 0
                        ? "bg-amber-400 text-slate-950"
                        : "bg-amber-400/15 border border-amber-400/30 text-amber-200"
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-white text-sm flex items-center gap-2">
                      {p.riotId}
                      {p.isChampion && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-mono font-bold">
                          VÔ ĐỊCH
                        </span>
                      )}
                      {!p.isChampion && p.checkmateEligible && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
                          CHECKMATE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-veloce-muted">
                      {p.name}
                      {p.faculty?.trim() ? ` · ${p.faculty}` : ""}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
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
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <TacticalOptic accent="rgba(245, 158, 11, 0.22)" />

        <div className="relative space-y-1.5">
          <div className="text-[11px] font-mono font-bold text-amber-300 uppercase tracking-[0.2em]">
            TFT · {activeFmt.shortName} · RIOT 6-STEP TIE-BREAKER
          </div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Crown className="w-6 h-6 text-amber-400" />
            Quản lý Lobby 8 người · Ván {tft.currentRound}
          </h1>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <LiveStatusPill
              tone="amber"
              label="Thang điểm:"
              value={ruleset.tftScoringScale === "LEGACY_10_0" ? "10→0" : "8-7-6-5-4-3-2-1"}
            />
            <LiveStatusPill
              tone="neutral"
              label="Reseed:"
              value={`${ruleset.tftReseedMode || "SWISS_RESEED"} (mỗi ${ruleset.tftReseedInterval ?? 2} ván)`}
            />
            <LiveStatusPill
              tone="rose"
              label="Giới hạn:"
              value={`Max ${ruleset.tftCheckmateMaxGames ?? 8} ván`}
            />
            {ruleset.tftConditionalFinals && (
              <LiveStatusPill tone="emerald" value="Regional Finals Điều kiện kép" />
            )}
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-amber-400/12 border border-amber-400/35 text-xs text-amber-200 font-semibold cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={!canOps}
              checked={tft.checkmateEnabled}
              onChange={(e) =>
                apiPost("/api/tft/config", { checkmateEnabled: e.target.checked })
              }
              className="accent-amber-400"
            />
            <Flame className="w-4 h-4 text-amber-400" />
            <span>Checkmate ({tft.checkmateThreshold}đ)</span>
          </label>

          <button
            type="button"
            disabled={!canOps}
            onClick={() => apiPost("/api/tft/reseed")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shadow-lg transition disabled:opacity-40 active:scale-[0.98]"
          >
            <Shuffle className="w-4 h-4" /> Reseed Ván {tft.currentRound + 1}
          </button>

          <button
            type="button"
            onClick={() => openExternal(`${getApiBase()}/obs/tft`, "OBS Bảng Xếp Hạng TFT")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-sky-200 text-xs font-bold border border-white/12 transition"
          >
            <Tv className="w-4 h-4" /> Mở OBS BXH TFT
          </button>

          <button
            type="button"
            disabled={!canOps}
            onClick={() => apiPost("/api/tft/config", { resetAll: true })}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-rose-500/25 border border-white/10 text-veloce-silver hover:text-rose-200 transition"
            title="Reset điểm TFT"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </section>

      {!obsMode && tft.players.length !== state.config.maxTeams && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-400/45 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-100">
            <strong className="text-amber-200">⚠ Xung đột quy mô TFT:</strong> Thiết lập Giải là{" "}
            <strong>{state.config.maxTeams} kỳ thủ</strong>, nhưng hiện có{" "}
            <strong>{tft.players.length} kỳ thủ</strong> ({tft.lobbies.length} Lobby).
          </div>
          {canDo(user, "SETUP_DRAW") && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  apiPost("/api/tft/players/sync-count", {
                    mode: "SYNC_EXACT",
                    targetCount: state.config.maxTeams,
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:brightness-110"
              >
                {tft.players.length > state.config.maxTeams
                  ? `Cắt về đúng ${state.config.maxTeams} kỳ thủ`
                  : `Thêm Slot TBD đủ ${state.config.maxTeams} kỳ thủ`}
              </button>
              <button
                type="button"
                onClick={() =>
                  apiPost("/api/tft/players/sync-count", { mode: "ADOPT_ACTUAL" })
                }
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs"
              >
                Đổi Thiết lập thành {tft.players.length} kỳ thủ
              </button>
            </div>
          )}
        </div>
      )}

      {msg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 font-semibold">
          {msg}
        </div>
      )}

      {/* Lobbies Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {tft.lobbies.map((lobby) => {
          const draft = lobby.submitted ? lobby.placements : drafts[lobby.id] || {};
          const filledCount = Object.keys(draft).length;

          return (
            <div
              key={lobby.id}
              className="hud-card rounded-3xl p-5 space-y-3.5 border-t-2 border-t-amber-400/70"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    {lobby.name}
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/35 border border-white/10 text-amber-300 tabular-nums">
                      {filledCount}/8
                    </span>
                  </h2>
                  <div className="text-[11px] font-mono text-veloce-muted mt-0.5">
                    {lobby.submitted ? "✓ Đã chốt điểm ván này" : "Chọn thứ hạng 1 → 8 (tự chống trùng)"}
                  </div>
                </div>
                {!lobby.submitted && canOps && (
                  <button
                    type="button"
                    onClick={() => autoFillDemoRanks(lobby.id, lobby.playerIds)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-mono text-sky-300 transition"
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
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-black/35 border border-white/[0.08] hover:border-white/15 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{p.riotId}</span>
                          <span className="text-[10px] font-mono text-amber-300 tabular-nums">
                            ({p.totalPoints}đ)
                          </span>
                          {p.checkmateEligible && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-mono font-bold">
                              CHECKMATE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-veloce-muted">
                          {p.name}
                          {p.faculty ? ` · ${p.faculty}` : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
                          <button
                            key={r}
                            type="button"
                            disabled={lobby.submitted || !canOps}
                            onClick={() => setRank(lobby.id, pid, r)}
                            className={`w-7 h-7 rounded-lg font-mono text-xs font-bold transition active:scale-95 ${
                              chosenRank === r
                                ? r === 1
                                  ? "bg-amber-400 text-slate-950 shadow"
                                  : r <= 4
                                  ? "bg-emerald-400 text-slate-950 shadow"
                                  : "bg-sky-500 text-white shadow"
                                : "bg-white/[0.05] text-veloce-muted hover:bg-white/15 hover:text-white"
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
                  type="button"
                  onClick={() => submitLobby(lobby.id)}
                  className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
                >
                  <CheckCircle2 className="w-4 h-4" /> Chốt điểm {lobby.name} (Cộng 8→1đ)
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Overall TFT Standings Table (Riot Tie-breakers + Cut Line Top 8 + Checkmate Bar) */}
      <div className="hud-card rounded-3xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-white/10 bg-gradient-to-r from-amber-500/15 via-transparent to-transparent flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-400" />
            Bảng Xếp Hạng Tổng TFT ({tft.players.length} Tuyển thủ)
          </div>
          <div className="text-[11px] font-mono text-veloce-silver">
            Cut Line: <strong className="text-emerald-300">Top 8 vào Chung kết</strong> · Tie-breaker: Điểm → Top 1 → Top 4
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/35 font-mono uppercase text-veloce-muted border-b border-white/10">
              <tr>
                <th className="px-4 py-3">Hạng</th>
                <th className="px-4 py-3">Riot ID & Tuyển thủ</th>
                <th className="px-4 py-3">Lịch sử từng ván</th>
                <th className="px-4 py-3">Top 1 / Top 4</th>
                {tft.checkmateEnabled && <th className="px-4 py-3">Tiến độ Checkmate</th>}
                <th className="px-4 py-3 text-right">Tổng điểm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {sortedPlayers.map((p, idx) => {
                const isCutLine = idx === 7 && sortedPlayers.length > 8;
                const isTop8 = idx < 8;
                const pct = Math.min(
                  100,
                  Math.round((p.totalPoints / Math.max(1, tft.checkmateThreshold)) * 100)
                );
                return (
                  <tr
                    key={p.id}
                    className={`transition-colors hover:bg-white/[0.04] ${
                      p.isChampion
                        ? "bg-amber-400/15"
                        : p.checkmateEligible
                        ? "bg-rose-500/10"
                        : isTop8
                        ? "bg-amber-400/[0.03]"
                        : "opacity-75"
                    } ${isCutLine ? "border-b-2 border-b-emerald-400/70" : ""}`}
                  >
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex w-7 h-7 rounded-lg font-display font-bold items-center justify-center tabular-nums ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : isTop8
                            ? "bg-amber-400/18 border border-amber-400/30 text-amber-200"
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
                          <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-mono font-bold">
                            VÔ ĐỊCH CHECKMATE
                          </span>
                        )}
                        {!p.isChampion && p.checkmateEligible && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
                            CHECKMATE
                          </span>
                        )}
                        {isTop8 && !p.isChampion && !p.checkmateEligible && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">
                            TOP 8
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-veloce-muted">
                        {p.name}
                        {p.faculty?.trim() ? ` · ${p.faculty}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1 font-mono">
                        {p.placements.length > 0 ? (
                          p.placements.map((x, rIdx) => (
                            <span
                              key={rIdx}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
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
                    <td className="px-4 py-2.5 font-mono text-emerald-300 font-bold tabular-nums">
                      {p.top1Count} / {p.top4Count}
                    </td>
                    {tft.checkmateEnabled && (
                      <td className="px-4 py-2.5 w-36">
                        <div className="w-full h-2 rounded-full bg-black/50 border border-white/10 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              p.checkmateEligible
                                ? "bg-gradient-to-r from-rose-500 to-amber-400"
                                : "bg-gradient-to-r from-amber-400 to-sky-400"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[10px] font-mono text-veloce-muted mt-0.5 tabular-nums">
                          {p.totalPoints}/{tft.checkmateThreshold}đ
                        </div>
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right font-display text-lg font-bold text-amber-300 tabular-nums">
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
