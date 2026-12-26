import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  GitBranch,
  RotateCcw,
  Shuffle,
  Trophy,
  X,
} from "lucide-react";
import { AppState, Team } from "../types";
import { apiPost } from "../api";
import { getGameTheme } from "../theme";
import { computeStandings } from "./FormatCompetitionView";
import { TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  onClose: () => void;
  onAdvanced: () => void;
}

/**
 * Computes recommended Playoff seeding order (pairs: [0 vs 1], [2 vs 3], [4 vs 5], [6 vs 7])
 * from live Stage 1 standings:
 * - Multi-group (e.g. A, B, C, D): Cross-group seeding (A1 vs B2, B1 vs A2, C1 vs D2, D1 vs C2)
 * - Single-pool / Swiss: Classic bracket seeding (#1 vs #8, #4 vs #5, #2 vs #7, #3 vs #6)
 */
function buildAutoSeededTeamIds(
  state: AppState,
  count: 4 | 8,
  playoffFormat: "DE" | "SE" | "PAGE_DE"
): string[] {
  const stage1Matches = state.matches.filter((m) => m.group !== "PLAYOFFS");
  const isVal = state.config.discipline.toUpperCase() === "VALORANT";
  const format = (state.config.format || "DE").toUpperCase();
  const isSwiss = format === "SWISS" || format === "SWISS_TO_DE";
  const groupCount = isSwiss ? 1 : Math.max(1, Math.min(8, state.config.groupCount || 1));

  if (groupCount >= 2) {
    const groups = Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i));
    const perGroup = Math.max(1, Math.ceil(count / groupCount));
    const byGroup: Team[][] = groups.map((g) => {
      const gMatches = stage1Matches.filter((m) => m.group === g);
      return computeStandings(state.teams, gMatches, g, isVal)
        .slice(0, perGroup)
        .map((r) => r.team);
    });

    // Cross-group pairing so same-group teams cannot meet in Round 1
    const paired: string[] = [];
    if (groupCount === 2 && count === 4 && byGroup[0].length >= 2 && byGroup[1].length >= 2) {
      if (playoffFormat === "PAGE_DE") {
        // #1A vs #1B in Upper Final, #2A vs #2B in Lower R1
        paired.push(byGroup[0][0].id, byGroup[1][0].id, byGroup[0][1].id, byGroup[1][1].id);
      } else {
        // A1 vs B2, B1 vs A2
        paired.push(byGroup[0][0].id, byGroup[1][1].id, byGroup[1][0].id, byGroup[0][1].id);
      }
      return paired;
    }

    if (groupCount === 4 && count === 8) {
      // A1 vs B2, C1 vs D2, B1 vs A2, D1 vs C2
      const pick = (gIdx: number, rankIdx: number) => byGroup[gIdx]?.[rankIdx]?.id;
      const order = [
        pick(0, 0), pick(1, 1),
        pick(2, 0), pick(3, 1),
        pick(1, 0), pick(0, 1),
        pick(3, 0), pick(2, 1),
      ].filter((x): x is string => Boolean(x));
      if (order.length >= 4) return order.slice(0, count);
    }

    // Generic multi-group cross interleave: take #1s then #2s crossed
    const flat: string[] = [];
    for (let r = 0; r < perGroup; r++) {
      for (let g = 0; g < byGroup.length; g++) {
        const t = byGroup[g]?.[r];
        if (t && !flat.includes(t.id)) flat.push(t.id);
      }
    }
    return flat.slice(0, count);
  }

  // Single pool (Swiss or 1-group RR/DE)
  const overall = computeStandings(state.teams, stage1Matches, undefined, isVal)
    .slice(0, count)
    .map((r) => r.team.id);

  if (overall.length >= 8 && count === 8) {
    // Bracket seeding: 1v8, 4v5, 2v7, 3v6
    return [
      overall[0], overall[7],
      overall[3], overall[4],
      overall[1], overall[6],
      overall[2], overall[5],
    ];
  }
  if (overall.length >= 4 && count === 4) {
    if (playoffFormat === "PAGE_DE") {
      // #1 vs #2 (Upper Final), #3 vs #4 (Lower R1)
      return [overall[0], overall[1], overall[2], overall[3]];
    }
    // 1v4, 2v3
    return [overall[0], overall[3], overall[1], overall[2]];
  }
  return overall;
}

export function AdvancePlayoffsModal({ state, onClose, onAdvanced }: Props) {
  const theme = getGameTheme(state.config.discipline);
  const isAoV = theme.id === "LIEN_QUAN";
  const format = (state.config.format || "DE").toUpperCase();

  const defaultCount: 4 | 8 = state.teams.length >= 8 ? 8 : 4;
  const defaultPlayoffFmt: "DE" | "SE" | "PAGE_DE" =
    format === "RR_TO_SE" || format === "SE" ? "SE" : "DE";

  const [qualCount, setQualCount] = useState<4 | 8>(defaultCount);
  const [playoffFormat, setPlayoffFormat] = useState<"DE" | "SE" | "PAGE_DE">(defaultPlayoffFmt);
  const [defaultBo, setDefaultBo] = useState<number>(isAoV ? 5 : 3);
  const [finalBo, setFinalBo] = useState<number>(isAoV ? 7 : 5);
  const [seededIds, setSeededIds] = useState<string[]>(() =>
    buildAutoSeededTeamIds(state, defaultCount, defaultPlayoffFmt)
  );
  const [swapSlot, setSwapSlot] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const stage1Matches = useMemo(
    () => state.matches.filter((m) => m.group !== "PLAYOFFS"),
    [state.matches]
  );
  const unfinishedCount = useMemo(
    () => stage1Matches.filter((m) => m.status !== "COMPLETED").length,
    [stage1Matches]
  );

  const teamMap = useMemo(() => {
    const map = new Map<string, Team>();
    for (const t of state.teams) map.set(t.id, t);
    return map;
  }, [state.teams]);

  const getTeam = (id: string) => teamMap.get(id);

  const recalcSeeds = (nextCount: 4 | 8, nextFmt: "DE" | "SE" | "PAGE_DE") => {
    setQualCount(nextCount);
    setPlayoffFormat(nextFmt);
    setSeededIds(buildAutoSeededTeamIds(state, nextCount, nextFmt));
    setSwapSlot(null);
  };

  const handleSlotClick = (idx: number) => {
    if (swapSlot === null) {
      setSwapSlot(idx);
      return;
    }
    if (swapSlot === idx) {
      setSwapSlot(null);
      return;
    }
    setSeededIds((prev) => {
      const next = [...prev];
      const tmp = next[swapSlot];
      next[swapSlot] = next[idx];
      next[idx] = tmp;
      return next;
    });
    setSwapSlot(null);
  };

  const handleShuffleSeeds = () => {
    setSeededIds((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    setSwapSlot(null);
  };

  const handleConfirm = async () => {
    if (seededIds.length < 2) return;
    setSaving(true);
    setErrMsg(null);
    try {
      const res = await apiPost<{ ok?: boolean; message?: string }>(
        "/api/bracket/advance-playoffs",
        {
          teamIds: seededIds,
          playoffFormat,
          defaultBo,
          finalBo,
        }
      );
      if (res && res.ok === false) {
        setErrMsg(res.message || "Không thể khởi tạo nhánh Playoffs (kiểm tra quyền truy cập).");
        return;
      }
      React.startTransition(() => {
        onAdvanced();
        onClose();
      });
    } catch (e) {
      setErrMsg(`Lỗi kết nối máy chủ: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const matchupPairs = [];
  for (let i = 0; i < seededIds.length; i += 2) {
    matchupPairs.push({
      idxA: i,
      idxB: i + 1,
      teamA: getTeam(seededIds[i]),
      teamB: seededIds[i + 1] ? getTeam(seededIds[i + 1]) : undefined,
      label:
        playoffFormat === "PAGE_DE" && qualCount === 4
          ? i === 0
            ? "Chung kết Nhánh Thắng (#1 vs #2)"
            : "Vòng 1 Nhánh Thua (#3 vs #4)"
          : qualCount === 4
          ? `Bán kết ${i / 2 + 1}`
          : `Tứ kết ${i / 2 + 1}`,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
    >
      <div className="hud-card-active rounded-3xl max-w-2xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <TacticalOptic accent={theme.opticAccent} />

        {/* Header */}
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <div className={`text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 ${theme.accentText}`}>
              <Trophy className="w-3.5 h-3.5" /> CHUYỂN GIAI ĐOẠN · VÒNG BẢNG → PLAYOFFS
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              Chốt Danh sách &amp; Khởi tạo Nhánh Playoffs
            </h2>
            <p className="text-xs text-veloce-silver mt-1">
              Toàn bộ kết quả &amp; BXH Vòng bảng sẽ được <strong>giữ nguyên</strong> để tra cứu. Chọn thể thức và kiểm tra cặp đấu Playoffs trước khi xác nhận.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-veloce-silver"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errMsg && (
          <div className="relative p-3 rounded-2xl bg-rose-500/15 border border-rose-400/45 text-xs text-rose-200 font-semibold">
            ⚠ {errMsg}
          </div>
        )}

        {/* Early Transition Warning (Flexible as requested) */}
        {unfinishedCount > 0 && (
          <div className="relative p-3 rounded-2xl bg-amber-500/12 border border-amber-400/45 flex items-start gap-2.5 text-xs text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-amber-200">
                Lưu ý: Còn {unfinishedCount}/{stage1Matches.length} trận Vòng bảng chưa hoàn tất.
              </strong>{" "}
              Bạn vẫn có thể chuyển sang Playoffs ngay bây giờ dựa trên BXH hiện tại (phù hợp khi có đội bỏ cuộc hoặc BTC muốn xếp cặp sớm).
            </div>
          </div>
        )}

        {/* Playoff Configuration Controls */}
        <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-black/35 border border-white/10">
          <div className="space-y-1.5">
            <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
              Số đội đi tiếp Playoffs
            </label>
            <div className="grid grid-cols-2 gap-2">
              {([4, 8] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={state.teams.length < n}
                  onClick={() =>
                    recalcSeeds(n, n === 8 && playoffFormat === "PAGE_DE" ? "DE" : playoffFormat)
                  }
                  className={`py-2 rounded-xl text-xs font-mono font-bold border transition-colors disabled:opacity-35 ${
                    qualCount === n
                      ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-white"
                      : "bg-white/5 border-white/10 text-veloce-silver hover:text-white"
                  }`}
                >
                  Top {n} đội
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
              Thể thức Nhánh Playoffs
            </label>
            <select
              value={playoffFormat}
              onChange={(e) =>
                recalcSeeds(qualCount, e.target.value as "DE" | "SE" | "PAGE_DE")
              }
              className="tactical-input w-full px-3 py-2 rounded-xl text-xs font-semibold"
            >
              <option value="DE">Nhánh Thắng – Thua (DE)</option>
              {qualCount === 4 && (
                <option value="PAGE_DE">ĐTDV Page Playoff (Top 4)</option>
              )}
              <option value="SE">Loại Trực Tiếp (SE)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
              BO Vòng Playoffs (TK / BK)
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[3, 5, 7].map((bo) => (
                <button
                  key={bo}
                  type="button"
                  onClick={() => setDefaultBo(bo)}
                  className={`py-1.5 rounded-lg text-xs font-mono font-bold border ${
                    defaultBo === bo
                      ? "bg-amber-400/20 border-amber-400/50 text-amber-200"
                      : "bg-white/5 border-white/10 text-veloce-muted"
                  }`}
                >
                  BO{bo}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
              BO Chung kết Tổng
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {[5, 7].map((bo) => (
                <button
                  key={bo}
                  type="button"
                  onClick={() => setFinalBo(bo)}
                  className={`py-1.5 rounded-lg text-xs font-mono font-bold border ${
                    finalBo === bo
                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                      : "bg-white/5 border-white/10 text-veloce-muted"
                  }`}
                >
                  BO{bo}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Seeding & Matchup Preview */}
        <div className="relative space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-mono font-bold uppercase text-white flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              Xem trước Phân cặp Vòng 1 Playoffs (Bấm 2 đội để hoán đổi)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleShuffleSeeds}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] text-veloce-silver"
              >
                <Shuffle className="w-3 h-3" /> Đảo ngẫu nhiên
              </button>
              <button
                type="button"
                onClick={() => recalcSeeds(qualCount, playoffFormat)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-[11px] text-veloce-silver"
              >
                <RotateCcw className="w-3 h-3" /> Chuẩn BXH
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {matchupPairs.map((pair, mIdx) => (
              <div
                key={mIdx}
                className="p-3 rounded-2xl bg-black/40 border border-white/10 space-y-1.5"
              >
                <div className="text-[10px] font-mono text-amber-300 font-bold uppercase">
                  {pair.label} · BO{defaultBo}
                </div>
                {[
                  { idx: pair.idxA, team: pair.teamA },
                  { idx: pair.idxB, team: pair.teamB },
                ].map(({ idx, team }) => {
                  const isSelected = swapSlot === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotClick(idx)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left text-xs transition-colors ${
                        isSelected
                          ? "bg-amber-400/20 border-amber-300 text-white"
                          : "bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-veloce-frost"
                      }`}
                    >
                      <span className="truncate font-semibold">
                        <span className="font-mono text-[10px] text-veloce-muted mr-1.5">
                          #{idx + 1}
                        </span>
                        {team ? `[${team.shortTag}] ${team.name}` : "TBD"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-veloce-muted shrink-0">
                        {team ? `Bảng ${team.group}` : ""}
                        <ArrowLeftRight className="w-3 h-3 text-sky-400" />
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="relative flex flex-wrap justify-end gap-2 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/12 text-xs text-veloce-silver font-semibold"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving || seededIds.length < 2}
            onClick={handleConfirm}
            className="tactical-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-45"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? "Đang dựng nhánh Playoffs..." : `Xác nhận & Dựng nhánh Playoffs (Top ${qualCount})`}
          </button>
        </div>
      </div>
    </div>
  );
}
