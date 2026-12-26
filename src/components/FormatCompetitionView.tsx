import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Crosshair,
  Lock,
  Play,
  Plus,
  ShieldAlert,
  Shuffle,
  Swords,
  Table2,
  Trash2,
  Trophy,
  Tv,
  X,
} from "lucide-react";
import { Account, AppState, MapScore, MatchNode, Team, canDo } from "../types";
import { apiDelete, apiPost, enqueueOfflinePost, getApiBase } from "../api";
import { FORMAT_META, VALORANT_MAPS, getGameTheme } from "../theme";
import { TreeBracketView } from "./TreeBracketView";
import { AdvancePlayoffsModal } from "./AdvancePlayoffsModal";
import { useExternalLink } from "./ExternalLinkGuard";
import { LiveStatusPill, TacticalOptic } from "./fragma/TacticalGlass";
import {
  calculateBountyPayout,
  computeBuchholzMap,
  getFormatDefinition,
  resolveVctSubgroupTiebreaker,
} from "../engine/tournamentRules";
import { validateSeriesScore } from "../engine/bracketEngine";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
  standingsOnly?: boolean;
}

interface StandingRow {
  teamId: string;
  seed: number;
  team: Team;
  played: number;
  wins: number;
  losses: number;
  mapsWon: number;
  mapsLost: number;
  roundsWon: number;
  roundsLost: number;
  points: number;
  buchholz: number;
}

/** Computes game-specific standings (MOBA game diff, Swiss Buchholz, and VALORANT VCT recursive subgroup tie-breaker) */
export function computeStandings(
  teams: Team[],
  matches: MatchNode[],
  filterGroup?: string,
  useSubgroupTiebreaker = false
): StandingRow[] {
  const relevantTeams = filterGroup
    ? teams.filter((t) => t.group === filterGroup)
    : teams;
  const buchholzMap = computeBuchholzMap(matches);
  const map = new Map<string, StandingRow>();
  for (const t of relevantTeams) {
    map.set(t.id, {
      teamId: t.id,
      seed: t.seed,
      team: t,
      played: 0,
      wins: 0,
      losses: 0,
      mapsWon: 0,
      mapsLost: 0,
      roundsWon: 0,
      roundsLost: 0,
      points: 0,
      buchholz: buchholzMap[t.id] || 0,
    });
  }

  for (const m of matches) {
    if (m.status !== "COMPLETED" || !m.teamAId || !m.teamBId) continue;
    const rowA = map.get(m.teamAId);
    const rowB = map.get(m.teamBId);
    if (!rowA || !rowB) continue;

    rowA.played += 1;
    rowB.played += 1;
    rowA.mapsWon += m.scoreA;
    rowA.mapsLost += m.scoreB;
    rowB.mapsWon += m.scoreB;
    rowB.mapsLost += m.scoreA;

    if (m.mapScores && m.mapScores.length > 0) {
      for (const ms of m.mapScores) {
        rowA.roundsWon += ms.scoreA;
        rowA.roundsLost += ms.scoreB;
        rowB.roundsWon += ms.scoreB;
        rowB.roundsLost += ms.scoreA;
      }
    }

    if (m.winnerId === m.teamAId || m.scoreA > m.scoreB) {
      rowA.wins += 1;
      rowA.points += 3;
      rowB.losses += 1;
    } else if (m.winnerId === m.teamBId || m.scoreB > m.scoreA) {
      rowB.wins += 1;
      rowB.points += 3;
      rowA.losses += 1;
    }
  }

  const allRows = Array.from(map.values());

  if (useSubgroupTiebreaker) {
    // Group by primary match points, then apply recursive VCT subgroup tie-breaker within each tied bucket
    const byPoints = new Map<number, StandingRow[]>();
    for (const r of allRows) {
      byPoints.set(r.points, [...(byPoints.get(r.points) || []), r]);
    }
    const keys = Array.from(byPoints.keys()).sort((a, b) => b - a);
    const resolved: StandingRow[] = [];
    for (const k of keys) {
      resolved.push(...resolveVctSubgroupTiebreaker(byPoints.get(k)!, matches, 0));
    }
    return resolved;
  }

  return allRows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    const rdDiffB = b.roundsWon - b.roundsLost;
    const rdDiffA = a.roundsWon - a.roundsLost;
    if (rdDiffB !== rdDiffA) return rdDiffB - rdDiffA;
    const mapDiffB = b.mapsWon - b.mapsLost;
    const mapDiffA = a.mapsWon - a.mapsLost;
    if (mapDiffB !== mapDiffA) return mapDiffB - mapDiffA;
    return a.team.seed - b.team.seed;
  });
}

/* ==================== GAME-SPECIFIC MATCH SCORE MODAL ==================== */
interface ScoreModalProps {
  match: MatchNode;
  state: AppState;
  user: Account | null;
  onClose: () => void;
}

export function GameScoreModal({ match, state, user, onClose }: ScoreModalProps) {
  const theme = getGameTheme(state.config.discipline);
  const isVal = theme.id === "VALORANT";
  const tA = state.teams.find((t) => t.id === match.teamAId);
  const tB = state.teams.find((t) => t.id === match.teamBId);

  // Pre-seed VALORANT maps from existing mapScores OR active Map Veto picked maps
  const initialMaps = useMemo<MapScore[]>(() => {
    if (match.mapScores && match.mapScores.length > 0) return match.mapScores;
    if (!isVal) return [];
    const vetoPicked = state.valorantVeto.maps
      .filter((m) => m.status === "PICKED" || m.status === "DECIDER")
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    if (vetoPicked.length > 0) {
      return vetoPicked.slice(0, match.bestOf).map((m) => ({
        mapName: m.name,
        scoreA: 0,
        scoreB: 0,
        sideA: m.sidePick === "DEFENSE" ? "DEF" : "ATK",
      }));
    }
    return Array.from({ length: Math.min(match.bestOf, 3) }, (_, i) => ({
      mapName: VALORANT_MAPS[i % VALORANT_MAPS.length],
      scoreA: 0,
      scoreB: 0,
      sideA: i % 2 === 0 ? "ATK" : "DEF",
    }));
  }, [match, isVal, state.valorantVeto.maps]);

  const [scoreA, setScoreA] = useState<number>(match.scoreA);
  const [scoreB, setScoreB] = useState<number>(match.scoreB);
  const [mapScores, setMapScores] = useState<MapScore[]>(initialMaps);
  const [pickedHeroesA, setPickedHeroesA] = useState<string[]>(match.pickedHeroesA || []);
  const [pickedHeroesB, setPickedHeroesB] = useState<string[]>(match.pickedHeroesB || []);
  const [heroInputA, setHeroInputA] = useState("");
  const [heroInputB, setHeroInputB] = useState("");
  const [incidentNote, setIncidentNote] = useState("");
  const [incidentBusy, setIncidentBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scoreErr, setScoreErr] = useState<string | null>(null);
  const [offlineQueuedMsg, setOfflineQueuedMsg] = useState<string | null>(null);

  const matchIncidents = useMemo(
    () => (state.incidentLogs || []).filter((inc) => inc.matchId === match.id),
    [state.incidentLogs, match.id]
  );

  const addHeroLock = (side: "A" | "B") => {
    const raw = (side === "A" ? heroInputA : heroInputB).trim();
    if (!raw) return;
    const names = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (side === "A") {
      setPickedHeroesA((prev) => Array.from(new Set([...prev, ...names])));
      setHeroInputA("");
    } else {
      setPickedHeroesB((prev) => Array.from(new Set([...prev, ...names])));
      setHeroInputB("");
    }
  };

  const logIncident = async (
    incidentType: "TAC_TIMEOUT" | "TECH_PAUSE" | "CHRONOBREAK" | "REMAKE"
  ) => {
    setIncidentBusy(true);
    try {
      const defaultLabels: Record<typeof incidentType, string> = {
        TAC_TIMEOUT: "Tạm dừng chiến thuật (Tactical Timeout)",
        TECH_PAUSE: "Tạm dừng kỹ thuật (Technical Pause)",
        CHRONOBREAK: "Tua ngược trạng thái (Chronobreak)",
        REMAKE: "Đấu lại ván (Remake)",
      };
      await apiPost("/api/incidents", {
        matchId: match.id,
        matchCode: match.code,
        incidentType,
        detail: incidentNote.trim() || defaultLabels[incidentType],
        actorName: user?.name || "Trọng tài",
      });
      setIncidentNote("");
    } finally {
      setIncidentBusy(false);
    }
  };

  const recalcSeriesFromMaps = (nextMaps: MapScore[]) => {
    setMapScores(nextMaps);
    if (isVal) {
      let wA = 0;
      let wB = 0;
      for (const ms of nextMaps) {
        if (ms.scoreA > ms.scoreB && ms.scoreA >= 13) wA += 1;
        else if (ms.scoreB > ms.scoreA && ms.scoreB >= 13) wB += 1;
      }
      setScoreA(wA);
      setScoreB(wB);
    }
  };

  const submitScore = async (
    status: "LIVE" | "COMPLETED",
    approveNow: boolean,
    outcomeType: "NORMAL" | "WO" | "DQ" = "NORMAL",
    overrideWinnerId?: string
  ) => {
    if (saving) return;
    setScoreErr(null);
    setOfflineQueuedMsg(null);

    const isFinal = approveNow || status === "COMPLETED";
    if (outcomeType === "NORMAL") {
      const check = validateSeriesScore(match.bestOf, scoreA, scoreB, isFinal, "NORMAL");
      if (!check.ok) {
        setScoreErr(check.message);
        return;
      }
    } else {
      const label = outcomeType === "WO" ? "Xử thắng Walkover (W.O)" : "Truất quyền thi đấu (DQ)";
      const targetTeam = overrideWinnerId === match.teamAId ? tA : tB;
      if (
        !window.confirm(
          `Xác nhận ${label} cho đội ${targetTeam ? `[${targetTeam.shortTag}] ${targetTeam.name}` : "được chọn"}? Hành động này sẽ chốt trận ngay và ghi Audit Log.`
        )
      ) {
        return;
      }
    }

    const idempotencyKey = `score-${match.id}-v${match.version ?? 0}-${scoreA}-${scoreB}-${status}-${outcomeType}-${overrideWinnerId || "none"}`;
    const payload: Record<string, unknown> = {
      scoreA,
      scoreB,
      status,
      approveNow,
      actorName: user?.name || "BTC",
      mapScores: isVal ? mapScores : undefined,
      pickedHeroesA: !isVal ? pickedHeroesA : undefined,
      pickedHeroesB: !isVal ? pickedHeroesB : undefined,
      expectedVersion: match.version ?? 0,
      idempotencyKey,
      outcomeType,
      overrideWinnerId,
    };

    setSaving(true);
    try {
      const res = await apiPost<{ ok?: boolean; message?: string }>(
        `/api/matches/${match.id}/score`,
        payload
      );
      if (res && res.ok === false) {
        setScoreErr(res.message || "Không thể lưu kết quả trận đấu.");
        return;
      }
      onClose();
    } catch {
      // Network dropped / Offline -> persist locally with idempotencyKey so zero data loss!
      enqueueOfflinePost(`/api/matches/${match.id}/score`, payload);
      setOfflineQueuedMsg(
        "Mất kết nối mạng! Kết quả đã được lưu tạm an toàn trên thiết bị và sẽ tự đồng bộ ngay khi có mạng trở lại (không trùng điểm)."
      );
    } finally {
      setSaving(false);
    }
  };

  const winTarget = Math.ceil(match.bestOf / 2);
  const ruleset = state.config.rulesetConfig || {};
  const bounty =
    !isVal && ruleset.bountyHunterEnabled
      ? calculateBountyPayout(scoreA, scoreB, ruleset.bountyLeg || 1)
      : null;
  const isGame7Unlock =
    !isVal && match.bestOf >= 7 && scoreA === 3 && scoreB === 3 && (ruleset.globalBanPick ?? true);
  const hasOvertimeMap =
    isVal && mapScores.some((ms) => ms.scoreA >= 12 && ms.scoreB >= 12);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="hud-card-active rounded-3xl max-w-xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <TacticalOptic accent={theme.opticAccent} />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <div className={`text-[11px] font-mono uppercase tracking-wider font-bold ${theme.accentText}`}>
              {theme.shortName} · {match.code} · {match.roundLabel} · BO{match.bestOf}
            </div>
            <h3 className="font-display text-xl font-bold text-white mt-0.5">
              {isVal
                ? "Nhập tỉ số Round từng Map (VALORANT VCT)"
                : "Nhập tỉ số Ván đấu (Liên Quân Mobile)"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-veloce-silver transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dynamic Format Rules Context Bar */}
        <div className="relative flex flex-wrap items-center gap-1.5">
          {!isVal && (ruleset.globalBanPick ?? true) && (
            <LiveStatusPill
              tone={isGame7Unlock ? "amber" : "accent"}
              pulse={isGame7Unlock}
              value={
                isGame7Unlock
                  ? "VÁN 7 (3-3): MỞ KHÓA NORMAL BAN-PICK!"
                  : "Global Ban-Pick · Khóa tướng theo từng đội"
              }
            />
          )}
          {bounty && (
            <LiveStatusPill
              tone="emerald"
              label="Bounty Hunter:"
              value={`Thắng +${bounty.winnerM}M · Thua +${bounty.loserM}M VNĐ`}
            />
          )}
          {isVal && (
            <LiveStatusPill
              tone={hasOvertimeMap ? "amber" : "rose"}
              pulse={hasOvertimeMap}
              label={hasOvertimeMap ? "OT 12-12 RESET:" : "Timeout:"}
              value={
                hasOvertimeMap
                  ? `Reg=0 · OT ${ruleset.valTacTimeoutOt ?? 1}×${ruleset.valTacTimeoutSec ?? 60}s`
                  : `${ruleset.valTacTimeoutReg ?? 2}×${ruleset.valTacTimeoutSec ?? 60}s + ${ruleset.valTacTimeoutOt ?? 1} OT`
              }
            />
          )}
        </div>

        {/* Validation / Conflict / Offline Feedback Banners */}
        {scoreErr && (
          <div
            role="alert"
            className="relative p-3 rounded-2xl bg-rose-500/15 border border-rose-400/45 text-xs text-rose-200 font-semibold"
          >
            ⚠ {scoreErr}
          </div>
        )}
        {offlineQueuedMsg && (
          <div
            role="status"
            className="relative p-3 rounded-2xl bg-amber-500/15 border border-amber-400/45 text-xs text-amber-200 font-semibold"
          >
            📡 {offlineQueuedMsg}
          </div>
        )}

        {/* Series Scoreboard Header (Touch targets strictly >= 44x44px even at 360px mobile!) */}
        <div className="relative grid grid-cols-1 sm:grid-cols-11 gap-3 sm:gap-2 items-center p-4 rounded-2xl bg-black/40 border border-white/10">
          <div className="sm:col-span-5 text-center space-y-1.5">
            <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${theme.sideACls}`}>
              {theme.sideALabel}
            </span>
            <div className="font-display text-base font-bold text-white truncate">
              {tA ? `[${tA.shortTag}] ${tA.name}` : "Chờ đội A"}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                aria-label="Giảm điểm Đội A"
                disabled={saving}
                onClick={() => {
                  setScoreErr(null);
                  setScoreA(Math.max(0, scoreA - 1));
                }}
                className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white text-lg font-bold disabled:opacity-45"
              >
                -
              </button>
              <span className={`font-display text-4xl font-bold w-10 tabular-nums ${theme.scoreText}`}>
                {scoreA}
              </span>
              <button
                type="button"
                aria-label="Tăng điểm Đội A"
                disabled={saving}
                onClick={() => {
                  setScoreErr(null);
                  setScoreA(Math.min(winTarget, scoreA + 1));
                }}
                className={`w-11 h-11 rounded-xl ${theme.accentBg} text-white text-lg font-bold cute-keep-white disabled:opacity-45`}
              >
                +
              </button>
            </div>
            {/* Visual BO pips */}
            <div className="flex items-center justify-center gap-1.5 pt-1">
              {Array.from({ length: winTarget }).map((_, i) => (
                <span
                  key={i}
                  className={`w-3 h-3 rounded-full border ${
                    i < scoreA
                      ? isVal
                        ? "bg-[#FF4655] border-rose-300"
                        : "bg-amber-400 border-amber-200"
                      : "bg-white/5 border-white/20"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="sm:col-span-1 text-center font-display text-xl font-bold text-veloce-muted">
            VS
          </div>

          <div className="sm:col-span-5 text-center space-y-1.5">
            <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${theme.sideBCls}`}>
              {theme.sideBLabel}
            </span>
            <div className="font-display text-base font-bold text-white truncate">
              {tB ? `[${tB.shortTag}] ${tB.name}` : "Chờ đội B"}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                aria-label="Giảm điểm Đội B"
                disabled={saving}
                onClick={() => {
                  setScoreErr(null);
                  setScoreB(Math.max(0, scoreB - 1));
                }}
                className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white text-lg font-bold disabled:opacity-45"
              >
                -
              </button>
              <span className={`font-display text-4xl font-bold w-10 tabular-nums ${theme.scoreText}`}>
                {scoreB}
              </span>
              <button
                type="button"
                aria-label="Tăng điểm Đội B"
                disabled={saving}
                onClick={() => {
                  setScoreErr(null);
                  setScoreB(Math.min(winTarget, scoreB + 1));
                }}
                className={`w-11 h-11 rounded-xl ${theme.accentBg} text-white text-lg font-bold cute-keep-white disabled:opacity-45`}
              >
                +
              </button>
            </div>
            <div className="flex items-center justify-center gap-1.5 pt-1">
              {Array.from({ length: winTarget }).map((_, i) => (
                <span
                  key={i}
                  className={`w-3 h-3 rounded-full border ${
                    i < scoreB
                      ? isVal
                        ? "bg-[#FF4655] border-rose-300"
                        : "bg-amber-400 border-amber-200"
                      : "bg-white/5 border-white/20"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* VALORANT Map-by-Map Round Score Editor */}
        {isVal && (
          <div className="space-y-2.5 p-4 rounded-2xl bg-[#111927] border border-[#FF4655]/30">
            <div className="flex items-center justify-between">
              <div className="text-xs font-mono font-bold text-rose-200 flex items-center gap-1.5">
                <Crosshair className="w-3.5 h-3.5 text-[#FF4655]" />
                CHI TIẾT ROUND TỪNG MAP (Tự động cộng Series khi ≥ 13 round)
              </div>
              {mapScores.length < 5 && (
                <button
                  onClick={() =>
                    recalcSeriesFromMaps([
                      ...mapScores,
                      {
                        mapName: VALORANT_MAPS[mapScores.length % VALORANT_MAPS.length],
                        scoreA: 0,
                        scoreB: 0,
                        sideA: "ATK",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FF4655]/20 hover:bg-[#FF4655]/35 text-[11px] text-rose-200 font-bold"
                >
                  <Plus className="w-3 h-3" /> Thêm Map
                </button>
              )}
            </div>

            <div className="space-y-2">
              {mapScores.map((ms, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center bg-veloce-abyss/90 p-2 rounded-xl border border-white/10"
                >
                  <span className="col-span-2 text-[11px] font-mono text-veloce-muted pl-1">
                    Map {idx + 1}
                  </span>
                  <select
                    value={ms.mapName}
                    onChange={(e) => {
                      const next = [...mapScores];
                      next[idx] = { ...ms, mapName: e.target.value };
                      recalcSeriesFromMaps(next);
                    }}
                    className="col-span-4 bg-[#0A1324] border border-white/15 rounded-lg px-2 py-1 text-xs font-mono text-white"
                  >
                    {VALORANT_MAPS.map((mn) => (
                      <option key={mn} value={mn}>
                        {mn}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={ms.scoreA}
                    onChange={(e) => {
                      const next = [...mapScores];
                      next[idx] = { ...ms, scoreA: Math.max(0, Number(e.target.value)) };
                      recalcSeriesFromMaps(next);
                    }}
                    className="col-span-2 bg-[#0A1324] border border-white/15 rounded-lg px-2 py-1 text-center font-mono text-sm font-bold text-rose-200"
                    title="Round Đội A"
                  />
                  <span className="col-span-1 text-center font-mono text-veloce-muted">-</span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={ms.scoreB}
                    onChange={(e) => {
                      const next = [...mapScores];
                      next[idx] = { ...ms, scoreB: Math.max(0, Number(e.target.value)) };
                      recalcSeriesFromMaps(next);
                    }}
                    className="col-span-2 bg-[#0A1324] border border-white/15 rounded-lg px-2 py-1 text-center font-mono text-sm font-bold text-cyan-200"
                    title="Round Đội B"
                  />
                  <button
                    onClick={() => recalcSeriesFromMaps(mapScores.filter((_, i) => i !== idx))}
                    className="col-span-1 p-1 text-veloce-muted hover:text-rose-400 flex justify-center"
                    title="Xóa map"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AoV Global Ban-Pick Hero Lock Tracker */}
        {!isVal && (ruleset.globalBanPick ?? true) && (
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-black/35 border border-amber-400/25">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-mono font-bold text-amber-200 flex items-center gap-1.5 uppercase tracking-wider">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                Global Ban-Pick · Tướng đã khóa theo đội
              </div>
              {isGame7Unlock && (
                <span className="px-2 py-0.5 rounded bg-amber-400/25 text-amber-200 text-[10px] font-mono font-bold">
                  VÁN 7 · RESET TOÀN BỘ
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Team A Locked Heroes */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono text-sky-300 font-bold">
                  {tA?.shortTag || "Đội A"} ({pickedHeroesA.length} tướng)
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={heroInputA}
                    onChange={(e) => setHeroInputA(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addHeroLock("A");
                      }
                    }}
                    placeholder="VD: Murad, Liliana..."
                    className="flex-1 bg-[#0A1324] border border-white/15 rounded-lg px-2 py-1 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => addHeroLock("A")}
                    className="px-2 py-1 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 text-xs font-bold"
                  >
                    +
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {pickedHeroesA.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-[10px] font-mono text-sky-200"
                    >
                      {h}
                      <button
                        type="button"
                        onClick={() => setPickedHeroesA((prev) => prev.filter((x) => x !== h))}
                        className="hover:text-rose-300"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Team B Locked Heroes */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono text-rose-300 font-bold">
                  {tB?.shortTag || "Đội B"} ({pickedHeroesB.length} tướng)
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={heroInputB}
                    onChange={(e) => setHeroInputB(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addHeroLock("B");
                      }
                    }}
                    placeholder="VD: Florentino, Elsu..."
                    className="flex-1 bg-[#0A1324] border border-white/15 rounded-lg px-2 py-1 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => addHeroLock("B")}
                    className="px-2 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 text-xs font-bold"
                  >
                    +
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {pickedHeroesB.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-400/30 text-[10px] font-mono text-rose-200"
                    >
                      {h}
                      <button
                        type="button"
                        onClick={() => setPickedHeroesB((prev) => prev.filter((x) => x !== h))}
                        className="hover:text-rose-300"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Referee Incident & Chronobreak Logger */}
        <div className="space-y-2 p-3.5 rounded-2xl bg-black/35 border border-white/10">
          <div className="text-[11px] font-mono font-bold text-veloce-silver flex items-center gap-1.5 uppercase tracking-wider">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            Nhật ký Trọng tài (Timeout · Tech Pause · Chronobreak · Remake)
          </div>
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={incidentNote}
              onChange={(e) => setIncidentNote(e.target.value)}
              placeholder="Ghi chú nhanh (VD: Đội A xin Tac Timeout phút 12...)"
              className="flex-1 min-w-[180px] bg-[#0A1324] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            {(
              [
                ["TAC_TIMEOUT", "Tac Timeout", "bg-sky-500/20 text-sky-200 border-sky-400/30"],
                ["TECH_PAUSE", "Tech Pause", "bg-amber-500/20 text-amber-200 border-amber-400/30"],
                ["CHRONOBREAK", "Chronobreak", "bg-purple-500/20 text-purple-200 border-purple-400/30"],
                ["REMAKE", "Remake", "bg-rose-500/20 text-rose-200 border-rose-400/30"],
              ] as const
            ).map(([code, lbl, cls]) => (
              <button
                key={code}
                type="button"
                disabled={incidentBusy}
                onClick={() => logIncident(code)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition hover:brightness-125 disabled:opacity-40 ${cls}`}
              >
                + {lbl}
              </button>
            ))}
          </div>
          {matchIncidents.length > 0 && (
            <div className="max-h-24 overflow-y-auto space-y-1 pt-1">
              {matchIncidents.slice(0, 5).map((inc) => (
                <div
                  key={inc.id}
                  className="flex items-center justify-between gap-2 text-[11px] font-mono bg-white/[0.04] px-2.5 py-1 rounded-lg border border-white/[0.06]"
                >
                  <span className="text-amber-300 font-bold shrink-0">[{inc.incidentType}]</span>
                  <span className="text-veloce-frost truncate flex-1">{inc.detail}</span>
                  <span className="text-veloce-muted shrink-0">{inc.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Special Outcomes: Walkover (W.O) & Disqualification (DQ) */}
        {match.teamAId && match.teamBId && (
          <div className="relative flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-black/30 border border-white/10">
            <span className="text-[11px] font-mono font-bold text-veloce-muted uppercase">
              Xử lý đặc biệt (W.O / DQ):
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => submitScore("COMPLETED", true, "WO", match.teamAId)}
                className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-[11px] font-bold disabled:opacity-40"
              >
                W.O {tA?.shortTag || "Đội A"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitScore("COMPLETED", true, "WO", match.teamBId)}
                className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-[11px] font-bold disabled:opacity-40"
              >
                W.O {tB?.shortTag || "Đội B"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitScore("COMPLETED", true, "DQ", match.teamBId)}
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[11px] font-bold disabled:opacity-40"
              >
                DQ {tA?.shortTag || "Đội A"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitScore("COMPLETED", true, "DQ", match.teamAId)}
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[11px] font-bold disabled:opacity-40"
              >
                DQ {tB?.shortTag || "Đội B"}
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons (Mobile touch-friendly >= 44px height) */}
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={saving}
            onClick={() => submitScore("LIVE", false)}
            className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-200 text-xs font-bold disabled:opacity-45"
          >
            <Play className="w-3.5 h-3.5" /> {saving ? "Đang lưu..." : "Đang thi đấu (LIVE trên OBS)"}
          </button>
          <button
            type="button"
            disabled={saving || scoreA === scoreB}
            onClick={() => submitScore("COMPLETED", true)}
            className={`inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl ${theme.accentBg} hover:opacity-90 text-white cute-keep-white text-xs font-bold shadow-glow disabled:opacity-40`}
          >
            <CheckCircle2 className="w-4 h-4" />{" "}
            {saving ? "Đang chốt..." : "Chốt tỉ số & Cập nhật Bảng/Nhánh"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== UNIFIED GAME x FORMAT VIEW ==================== */
export const FormatCompetitionView = React.memo(function FormatCompetitionView({
  state,
  user,
  obsMode = false,
  standingsOnly = false,
}: Props) {
  const { openExternal } = useExternalLink();
  const format = (state.config.format || "DE").toUpperCase();
  const theme = getGameTheme(state.config.discipline);
  const isVal = theme.id === "VALORANT";
  const canOperate = canDo(user, "OPS_CORE");
  const activeFmt = useMemo(
    () => getFormatDefinition(state.config.discipline, state.config.format),
    [state.config.discipline, state.config.format]
  );
  const ruleset = useMemo(
    () => ({ ...activeFmt.defaultRuleset, ...(state.config.rulesetConfig || {}) }),
    [activeFmt.defaultRuleset, state.config.rulesetConfig]
  );

  const [group, setGroup] = useState<string>(state.led.activeBracketGroup || "A");
  const [editing, setEditing] = useState<MatchNode | null>(null);
  const [swissMsg, setSwissMsg] = useState<string | null>(null);
  const [syncingRoster, setSyncingRoster] = useState(false);
  const [stageView, setStageView] = useState<"STAGE1" | "PLAYOFFS">(
    state.led.activeBracketGroup === "PLAYOFFS" ? "PLAYOFFS" : "STAGE1"
  );
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);

  // Memoized O(1) team lookup & stage partition (ALL hooks strictly before any early return!)
  const teamMap = useMemo(() => {
    const m = new Map<string, Team>();
    for (const t of state.teams) m.set(t.id, t);
    return m;
  }, [state.teams]);

  const { stage1MatchesAll, stage1DoneAll, playoffMatchesAll, playoffDoneAll } = useMemo(() => {
    const s1: MatchNode[] = [];
    const po: MatchNode[] = [];
    let s1Done = 0;
    let poDone = 0;
    for (const m of state.matches) {
      if (m.group === "PLAYOFFS") {
        if (m.id !== "m-grand-final") {
          po.push(m);
          if (m.status === "COMPLETED") poDone += 1;
        }
      } else {
        s1.push(m);
        if (m.status === "COMPLETED") s1Done += 1;
      }
    }
    return {
      stage1MatchesAll: s1,
      stage1DoneAll: s1Done,
      playoffMatchesAll: po,
      playoffDoneAll: poDone,
    };
  }, [state.matches]);

  const hasPlayoffs = playoffMatchesAll.length > 0;
  const canManagePlayoffs = canDo(user, "SETUP_DRAW");

  const isRoundRobinFormat =
    format === "RR" ||
    format === "ROUND_ROBIN" ||
    format === "RR_TO_SE" ||
    format === "RR_TO_DE" ||
    format === "BOUNTY_RR";
  const isSwiss = format === "SWISS" || format === "SWISS_TO_DE";
  const isPlayoffsActive = !standingsOnly && stageView === "PLAYOFFS" && hasPlayoffs;
  const isTreeOnlyStage1 = !standingsOnly && !isRoundRobinFormat && !isSwiss;

  const groups = useMemo(
    () =>
      Array.from({ length: Math.min(8, Math.max(1, state.config.groupCount)) }, (_, i) =>
        String.fromCharCode(65 + i)
      ),
    [state.config.groupCount]
  );

  const safeGroup = groups.includes(group) ? group : groups[0] || "A";
  const activeGroup = obsMode
    ? state.led.activeBracketGroup && state.led.activeBracketGroup !== "PLAYOFFS"
      ? state.led.activeBracketGroup
      : "A"
    : safeGroup;

  // Skip heavy Stage-1 table computations while viewing Playoffs or Tree-only formats
  const needsTableData = !isPlayoffsActive && !isTreeOnlyStage1;

  const scopedMatches = useMemo(() => {
    if (!needsTableData) return [];
    if (isSwiss) return state.matches.filter((m) => m.bracketSide === "SWISS");
    return state.matches.filter((m) => m.group === activeGroup);
  }, [needsTableData, state.matches, isSwiss, activeGroup]);

  const standings = useMemo(() => {
    if (!needsTableData) return [];
    return computeStandings(
      state.teams,
      scopedMatches,
      isSwiss ? undefined : activeGroup,
      isVal && (ruleset.valSubgroupTiebreaker ?? true)
    );
  }, [
    needsTableData,
    state.teams,
    scopedMatches,
    isSwiss,
    activeGroup,
    isVal,
    ruleset.valSubgroupTiebreaker,
  ]);

  const rounds = useMemo(() => {
    if (!needsTableData) return [];
    const map = new Map<number, MatchNode[]>();
    for (const m of scopedMatches) {
      const arr = map.get(m.round) || [];
      arr.push(m);
      map.set(m.round, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [needsTableData, scopedMatches]);

  // Swiss record buckets (3-0, 2-0, 2-1, 1-1, 1-2, 0-2, 0-3)
  const swissBuckets = useMemo(() => {
    if (!needsTableData || !isSwiss) return [];
    const grouped = new Map<string, StandingRow[]>();
    for (const r of standings) {
      const key = `${r.wins}-${r.losses}`;
      const arr = grouped.get(key) || [];
      arr.push(r);
      grouped.set(key, arr);
    }
    return Array.from(grouped.entries()).sort((a, b) => {
      const [wa, la] = a[0].split("-").map(Number);
      const [wb, lb] = b[0].split("-").map(Number);
      return wb - wa || la - lb;
    });
  }, [needsTableData, isSwiss, standings]);

  const getTeam = (id?: string) => (id ? teamMap.get(id) : undefined);

  const stageSwitcherBar = !obsMode && !standingsOnly ? (
    <div className="hud-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex rounded-xl bg-black/45 p-1 border border-white/10">
        <button
          type="button"
          onClick={() => setStageView("STAGE1")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 ${
            stageView === "STAGE1"
              ? "bg-[var(--accent-primary)] text-white shadow"
              : "text-veloce-silver hover:text-white"
          }`}
        >
          <span>Giai đoạn 1 · Vòng Bảng</span>
          <span className="px-1.5 py-0.5 rounded bg-black/30 text-[10px] font-mono">
            {stage1DoneAll}/{stage1MatchesAll.length}
          </span>
        </button>
        <button
          type="button"
          disabled={!hasPlayoffs}
          onClick={() => setStageView("PLAYOFFS")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 disabled:opacity-45 ${
            stageView === "PLAYOFFS" && hasPlayoffs
              ? "bg-amber-400 text-slate-950 font-bold shadow"
              : "text-veloce-silver hover:text-white"
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>Giai đoạn 2 · Playoffs</span>
          <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono">
            {hasPlayoffs ? `${playoffDoneAll}/${playoffMatchesAll.length}` : "Chưa mở"}
          </span>
        </button>
      </div>

      {canManagePlayoffs && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAdvanceModalOpen(true)}
            className="tactical-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold"
          >
            <Trophy className="w-3.5 h-3.5" />
            {hasPlayoffs ? "Xếp lại nhánh Playoffs" : "Chốt Vòng bảng → Chuyển Playoffs"}
          </button>
          {hasPlayoffs && (
            <button
              type="button"
              onClick={async () => {
                if (
                  !window.confirm(
                    "Đặt lại nhánh Playoffs? (Toàn bộ kết quả Vòng bảng vẫn được giữ nguyên)"
                  )
                ) {
                  return;
                }
                await apiDelete("/api/bracket/playoffs");
                setStageView("STAGE1");
              }}
              className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-xs font-semibold"
            >
              Đặt lại Playoffs
            </button>
          )}
        </div>
      )}
    </div>
  ) : null;

  const hasTeamConflict = !obsMode && state.teams.length !== state.config.maxTeams;
  const conflictBanner = hasTeamConflict ? (
    <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-400/45 flex flex-wrap items-center justify-between gap-3">
      <div className="text-xs text-amber-100">
        <strong className="text-amber-200">
          ⚠ Xung đột quy mô ({theme.shortName}):
        </strong>{" "}
        Thiết lập Giải là <strong>{state.config.maxTeams} đội</strong>, nhưng Vận hành đang có{" "}
        <strong>{state.teams.length} đội</strong>.
      </div>
      {canDo(user, "SETUP_DRAW") && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncingRoster}
            onClick={async () => {
              setSyncingRoster(true);
              try {
                await apiPost("/api/teams/sync-count", {
                  mode: "SYNC_EXACT",
                  targetCount: state.config.maxTeams,
                });
              } finally {
                setSyncingRoster(false);
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:brightness-110 disabled:opacity-50"
          >
            {state.teams.length > state.config.maxTeams
              ? `Cắt về đúng ${state.config.maxTeams} đội`
              : `Thêm Slot TBD đủ ${state.config.maxTeams} đội`}
          </button>
          <button
            type="button"
            disabled={syncingRoster}
            onClick={async () => {
              setSyncingRoster(true);
              try {
                await apiPost("/api/teams/sync-count", { mode: "ADOPT_ACTUAL" });
              } finally {
                setSyncingRoster(false);
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs disabled:opacity-50"
          >
            Đổi Thiết lập thành {state.teams.length} đội
          </button>
        </div>
      )}
    </div>
  ) : null;

  // Dedicated Stage 2: Playoffs view (preserving Stage 1 results!)
  if (isPlayoffsActive) {
    return (
      <div className="space-y-4">
        {conflictBanner}
        {stageSwitcherBar}
        <TreeBracketView state={state} user={user} obsMode={obsMode} forcedGroup="PLAYOFFS" />
        {advanceModalOpen && (
          <AdvancePlayoffsModal
            state={state}
            onClose={() => setAdvanceModalOpen(false)}
            onAdvanced={() => setStageView("PLAYOFFS")}
          />
        )}
      </div>
    );
  }

  // For SE / DE / GSL / TRIPLE_ELIM when NOT in standingsOnly mode, delegate to the game-themed SVG TreeBracketView
  if (isTreeOnlyStage1) {
    return (
      <div className="space-y-4">
        {conflictBanner}
        {stageSwitcherBar}
        <TreeBracketView state={state} user={user} obsMode={obsMode} />
        {advanceModalOpen && (
          <AdvancePlayoffsModal
            state={state}
            onClose={() => setAdvanceModalOpen(false)}
            onAdvanced={() => setStageView("PLAYOFFS")}
          />
        )}
      </div>
    );
  }

  const qualifyCut = isSwiss ? Math.ceil(standings.length / 2) : ruleset.advancePerGroup ?? 2;
  const fmtInfo = FORMAT_META[format] || {
    code: activeFmt.code,
    name: activeFmt.name,
    short: activeFmt.shortName,
    desc: activeFmt.summary,
  };

  return (
    <div className="space-y-5">
      {conflictBanner}
      {stageSwitcherBar}
      {/* Header (hidden in OBS mode) */}
      {!obsMode && (
        <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-wrap items-center justify-between gap-4">
          <TacticalOptic accent={theme.opticAccent} />
          <div className="relative space-y-1.5">
            <div className={`text-[11px] font-mono uppercase tracking-[0.2em] font-bold ${theme.accentText}`}>
              {theme.fullName} · {fmtInfo.short}
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
              {isSwiss ? (
                <Shuffle className={`w-6 h-6 ${theme.accentText}`} />
              ) : (
                <Table2 className={`w-6 h-6 ${theme.accentText}`} />
              )}
              {isSwiss
                ? "Bảng đấu Thụy Sĩ (Swiss System)"
                : `Vòng bảng Tính điểm — Bảng ${activeGroup}`}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {theme.id === "LIEN_QUAN" && (ruleset.globalBanPick ?? true) && (
                <LiveStatusPill
                  tone="accent"
                  value={`Global BP (${ruleset.game7Mode === "ULTIMATE_BATTLE" ? "V7 Chọn mù" : "V7 Normal BP"})`}
                />
              )}
              {isSwiss && (
                <LiveStatusPill
                  tone="amber"
                  value={`Buchholz TB · ${ruleset.swissWinsToQualify ?? 3}W/${ruleset.swissLossesToEliminate ?? 3}L · Quyết định BO${ruleset.swissDeciderBo ?? 5}`}
                />
              )}
              {ruleset.bountyHunterEnabled && (
                <LiveStatusPill
                  tone="emerald"
                  value={`Bounty Hunter (${ruleset.bountyLeg === 2 ? "80M Lượt về" : "50M Lượt đi"})`}
                />
              )}
              {isVal && (ruleset.valSubgroupTiebreaker ?? true) && (
                <LiveStatusPill tone="rose" value="VCT Subgroup Recursive Tie-breaker" />
              )}
            </div>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            {!isSwiss && (
              <div className="inline-flex rounded-xl bg-black/40 p-1 border border-white/10">
                {groups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroup(g)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                      activeGroup === g
                        ? "bg-[var(--accent-primary)] text-white shadow"
                        : "text-veloce-muted hover:text-white"
                    }`}
                  >
                    Bảng {g}
                  </button>
                ))}
              </div>
            )}

            {isSwiss && canOperate && (
              <button
                type="button"
                onClick={async () => {
                  const res = await apiPost<{ ok: boolean; message: string }>(
                    "/api/bracket/swiss-next"
                  );
                  setSwissMsg(res.message);
                }}
                className="tactical-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold"
              >
                <Shuffle className="w-4 h-4" /> Sinh Vòng Swiss tiếp theo
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                openExternal(`${getApiBase()}/obs/standings`, "OBS Bảng Xếp Hạng Live")
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs font-bold text-white transition"
            >
              <Tv className="w-4 h-4" /> Mở OBS Bảng Xếp Hạng
            </button>
          </div>
        </section>
      )}

      {swissMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 font-semibold">
          {swissMsg}
        </div>
      )}

      {/* SWISS RECORD BUCKETS (Only for SWISS format) */}
      {isSwiss && swissBuckets.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {swissBuckets.map(([rec, rows]) => {
            const [w, l] = rec.split("-").map(Number);
            const isQual = w >= 3;
            const isElim = l >= 3;
            return (
              <div
                key={rec}
                className={`rounded-2xl p-3.5 border space-y-2 transition-colors ${
                  isQual
                    ? "bg-emerald-950/40 border-emerald-400/50"
                    : isElim
                    ? "bg-rose-950/40 border-rose-500/45"
                    : "hud-card"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-lg font-bold text-white tabular-nums">{rec}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md font-bold ${
                      isQual
                        ? "bg-emerald-400 text-slate-950"
                        : isElim
                        ? "bg-rose-500 text-white"
                        : "bg-white/10 text-veloce-silver"
                    }`}
                  >
                    {isQual ? "ĐI TIẾP" : isElim ? "BỊ LOẠI" : `${rows.length} đội`}
                  </span>
                </div>
                <div className="space-y-1">
                  {rows.map((r) => (
                    <div
                      key={r.team.id}
                      className="px-2 py-1 rounded-lg bg-black/40 border border-white/[0.06] text-[11px] font-semibold text-white truncate"
                    >
                      [{r.team.shortTag}] {r.team.name}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* GAME-SPECIFIC STANDINGS TABLE */}
      <div className="hud-card rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 bg-gradient-to-r from-[var(--accent-soft)] via-transparent to-transparent flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-lg font-bold text-white">
            <Trophy className={`w-5 h-5 ${theme.accentText}`} />
            {isSwiss
              ? `BẢNG TỔNG SẮP SWISS — ${theme.shortName}`
              : `BẢNG XẾP HẠNG BẢNG ${activeGroup} — ${theme.shortName}`}
          </div>
          <span className="text-[11px] font-mono text-emerald-300 font-semibold">
            Top {qualifyCut} vào vòng trong
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/35 font-mono uppercase text-veloce-muted border-b border-white/10">
              <tr>
                <th className="px-4 py-3 w-14 text-center">#</th>
                <th className="px-4 py-3">Đội tuyển</th>
                <th className="px-3 py-3 text-center">Trận</th>
                <th className="px-3 py-3 text-center">Thắng - Bại</th>
                <th className="px-3 py-3 text-center">
                  {isVal ? "Map (W-L)" : "Ván (W-L)"}
                </th>
                <th className="px-3 py-3 text-center">
                  {isVal ? "Hiệu số Round" : "Hiệu số Ván"}
                </th>
                <th className="px-4 py-3 text-right">Điểm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {standings.map((r, idx) => {
                const isTop = idx < qualifyCut;
                const mapDiff = r.mapsWon - r.mapsLost;
                const roundDiff = r.roundsWon - r.roundsLost;
                const primaryDiff = isVal ? roundDiff : mapDiff;
                return (
                  <tr
                    key={r.team.id}
                    className={`transition ${
                      isTop
                        ? "bg-emerald-500/[0.06] hover:bg-emerald-500/[0.11]"
                        : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex w-7 h-7 rounded-lg font-display font-bold items-center justify-center ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : isTop
                            ? "bg-emerald-500/25 text-emerald-300 border border-emerald-400/40"
                            : "bg-white/5 text-veloce-silver"
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span>
                          [{r.team.shortTag}] {r.team.name}
                        </span>
                        {isTop && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">
                            ĐI TIẾP
                          </span>
                        )}
                      </div>
                      {r.team.faculty?.trim() && (
                        <div className="text-[11px] text-veloce-muted">{r.team.faculty}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-veloce-silver">
                      {r.played}
                    </td>
                    <td className="px-3 py-3 text-center font-mono font-bold">
                      <span className="text-emerald-300">{r.wins}</span>
                      <span className="text-veloce-muted mx-1">-</span>
                      <span className="text-rose-300">{r.losses}</span>
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-veloce-silver">
                      {r.mapsWon} - {r.mapsLost}
                    </td>
                    <td className="px-3 py-3 text-center font-mono font-bold">
                      <span
                        className={
                          primaryDiff > 0
                            ? "text-emerald-300"
                            : primaryDiff < 0
                            ? "text-rose-300"
                            : "text-veloce-muted"
                        }
                      >
                        {primaryDiff > 0 ? `+${primaryDiff}` : primaryDiff}
                      </span>
                    </td>
                    <td className={`px-4 py-3 text-right font-display text-lg font-bold ${theme.scoreText}`}>
                      {r.points}đ
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ROUND-BY-ROUND MATCH CARDS (hidden in standingsOnly OBS mode) */}
      {!standingsOnly && (
        <div className="space-y-4">
          {rounds.map(([roundNum, rMatches]) => (
            <div key={roundNum} className="space-y-2.5">
              <div
                className={
                  obsMode
                    ? "inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#0B1930]/95 border border-white/15"
                    : "flex items-center gap-2"
                }
              >
                <Swords className={`w-4 h-4 ${theme.accentText}`} />
                <h2 className="font-display text-base font-bold text-white uppercase">
                  Vòng {roundNum} ({rMatches.length} trận)
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {rMatches.map((m) => {
                  const tA = getTeam(m.teamAId);
                  const tB = getTeam(m.teamBId);
                  const isLive = m.status === "LIVE";
                  const isDone = m.status === "COMPLETED";
                  return (
                    <div
                      key={m.id}
                      onClick={() => !obsMode && canOperate && setEditing(m)}
                      className={`rounded-2xl p-3.5 border transition space-y-2 ${
                        !obsMode && canOperate ? "cursor-pointer" : ""
                      } ${
                        isLive
                          ? "bg-emerald-950/35 border-emerald-400 shadow-glow"
                          : isDone
                          ? `bg-[#0B172B]/95 ${theme.accentBorder}`
                          : `bg-[#0B172B]/85 border-white/10 hover:${theme.accentBorder}`
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className={`font-bold ${theme.accentText}`}>
                          {m.code} · {m.scheduledTime}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            isLive
                              ? "bg-emerald-500 text-slate-950"
                              : isDone
                              ? "bg-white/15 text-white"
                              : "bg-white/5 text-veloce-silver"
                          }`}
                        >
                          {isLive ? "LIVE" : isDone ? "DONE" : `BO${m.bestOf}`}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs ${
                            m.winnerId === m.teamAId
                              ? "bg-emerald-500/20 text-emerald-200 font-bold"
                              : "bg-veloce-abyss/80 text-white"
                          }`}
                        >
                          <span className="truncate">
                            {tA ? `[${tA.shortTag}] ${tA.name}` : "Chờ đội..."}
                          </span>
                          <span className={`font-mono font-bold text-sm ml-2 ${theme.scoreText}`}>
                            {m.scoreA}
                          </span>
                        </div>
                        <div
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs ${
                            m.winnerId === m.teamBId
                              ? "bg-emerald-500/20 text-emerald-200 font-bold"
                              : "bg-veloce-abyss/80 text-white"
                          }`}
                        >
                          <span className="truncate">
                            {tB ? `[${tB.shortTag}] ${tB.name}` : "Chờ đội..."}
                          </span>
                          <span className={`font-mono font-bold text-sm ml-2 ${theme.scoreText}`}>
                            {m.scoreB}
                          </span>
                        </div>
                      </div>

                      {/* VALORANT Map Round Score Pills */}
                      {isVal && m.mapScores && m.mapScores.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {m.mapScores.map((ms, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded bg-[#FF4655]/15 border border-[#FF4655]/35 text-[10px] font-mono text-rose-200"
                            >
                              {ms.mapName} {ms.scoreA}-{ms.scoreB}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <GameScoreModal
          match={editing}
          state={state}
          user={user}
          onClose={() => setEditing(null)}
        />
      )}

      {advanceModalOpen && (
        <AdvancePlayoffsModal
          state={state}
          onClose={() => setAdvanceModalOpen(false)}
          onAdvanced={() => setStageView("PLAYOFFS")}
        />
      )}
    </div>
  );
});
