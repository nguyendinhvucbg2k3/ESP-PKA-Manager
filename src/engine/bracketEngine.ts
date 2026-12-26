/**
 * Pure Deterministic Bracket Engine & Series Score Validator
 * Mirrors Rust backend (`src-tauri/src/importer.rs` & `src-tauri/src/server.rs`)
 * so Tier-1 Unit Tests can verify odd-team Bye seeding, Double Elim routing, and BO1/3/5/7 rules.
 */
import { MatchNode } from "../types";

/**
 * Generates standard tournament fold seeding order for power-of-two bracket sizes (4, 8, 16, 32, 64).
 * Ensures Seed #1 vs Seed #N, Seed #2 vs Seed #(N-1) so Byes go strictly to Seed 1..B with ZERO Bye-vs-Bye pairs.
 */
export function generateSeedOrder(bracketSize: number): number[] {
  if (bracketSize <= 1) return [1];
  let order = [1, 2];
  let size = 2;
  while (size < bracketSize) {
    const nextSize = size * 2;
    const next: number[] = [];
    for (const seed of order) {
      next.push(seed, nextSize + 1 - seed);
    }
    order = next;
    size = nextSize;
  }
  return order;
}

/**
 * Builds Single or Double Elimination bracket for any odd/even team count (2..64, e.g. 19, 27, 30 in 32-bracket).
 */
export function buildSeededElimWithByes(
  seededTeamIds: string[],
  doubleElim = true,
  defaultBo = 3
): MatchNode[] {
  const n = seededTeamIds.length;
  if (n < 2) return [];
  let bracketSize = 2;
  while (bracketSize < n && bracketSize < 64) bracketSize *= 2;
  const totalUbRounds = Math.round(Math.log2(bracketSize));
  const seedOrder = generateSeedOrder(bracketSize);
  const bo = Math.max(1, Math.min(7, defaultBo));

  const nodes: MatchNode[] = [];

  for (let r = 1; r <= totalUbRounds; r++) {
    const matchCount = bracketSize >> r;
    for (let s = 0; s < matchCount; s++) {
      const id = `elim-u${r}-${s + 1}`;
      const code = `UB-R${r}-M${s + 1}`;
      const nextWinMatchId =
        r < totalUbRounds
          ? `elim-u${r + 1}-${Math.floor(s / 2) + 1}`
          : doubleElim
          ? "elim-gf"
          : undefined;
      const nextWinSlot: "A" | "B" | undefined =
        r < totalUbRounds ? (s % 2 === 0 ? "A" : "B") : doubleElim ? "A" : undefined;

      let nextLoseMatchId: string | undefined;
      let nextLoseSlot: "A" | "B" | undefined;
      if (doubleElim) {
        const lbR = r === 1 ? 1 : (r - 1) * 2;
        const lbSlotIdx = r === 1 ? Math.floor(s / 2) : Math.max(0, matchCount - 1 - s);
        nextLoseMatchId = `elim-l${lbR}-${lbSlotIdx + 1}`;
        nextLoseSlot = r === 1 ? (s % 2 === 0 ? "A" : "B") : "A";
      }

      let teamAId: string | undefined;
      let teamBId: string | undefined;
      if (r === 1) {
        teamAId = seededTeamIds[seedOrder[s * 2] - 1];
        teamBId = seededTeamIds[seedOrder[s * 2 + 1] - 1];
      }

      const isByeA = r === 1 && Boolean(teamAId) && !teamBId;
      const isByeB = r === 1 && Boolean(teamBId) && !teamAId;
      const isBye = isByeA || isByeB;

      nodes.push({
        id,
        code,
        group: "PLAYOFFS",
        bracketSide: !doubleElim && r === totalUbRounds ? "GRAND_FINAL" : "UPPER",
        round: r,
        slotIndex: s,
        roundLabel: isBye ? "Miễn đấu (BYE)" : `Vòng ${r} Nhánh Thắng`,
        teamAId,
        teamBId,
        scoreA: 0,
        scoreB: 0,
        bestOf: bo,
        status: isBye ? "COMPLETED" : "SCHEDULED",
        scheduledTime: "PLAYOFFS",
        winnerId: isByeA ? teamAId : isByeB ? teamBId : undefined,
        nextWinMatchId,
        nextWinSlot,
        nextLoseMatchId,
        nextLoseSlot,
        version: 0,
        outcomeType: isBye ? "BYE" : "NORMAL",
      });
    }
  }

  // Propagate Round 1 Bye winners immediately into Round 2
  const byId = new Map(nodes.map((m) => [m.id, m]));
  for (const m of nodes) {
    if (m.round === 1 && m.outcomeType === "BYE" && m.winnerId && m.nextWinMatchId) {
      const target = byId.get(m.nextWinMatchId);
      if (target) {
        if (m.nextWinSlot === "A") target.teamAId = m.winnerId;
        else target.teamBId = m.winnerId;
      }
    }
  }

  if (doubleElim) {
    nodes.push({
      id: "elim-gf",
      code: "GF-01",
      group: "PLAYOFFS",
      bracketSide: "GRAND_FINAL",
      round: totalUbRounds + 1,
      slotIndex: 0,
      roundLabel: "Chung kết Tổng",
      scoreA: 0,
      scoreB: 0,
      bestOf: Math.max(bo, 5),
      status: "SCHEDULED",
      scheduledTime: "PLAYOFFS",
      version: 0,
      outcomeType: "NORMAL",
    });
  }

  return nodes;
}

/**
 * Validates BO1/BO3/BO5/BO7 series scores (rejects negative, tied completion, or exceeding winTarget).
 */
export function validateSeriesScore(
  bestOf: number,
  scoreA: number,
  scoreB: number,
  isCompleted: boolean,
  outcomeType: "NORMAL" | "WO" | "DQ" = "NORMAL"
): { ok: true } | { ok: false; message: string } {
  if (outcomeType === "WO" || outcomeType === "DQ") return { ok: true };
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
    return { ok: false, message: "Tỉ số không được là số âm hoặc số thập phân." };
  }
  const bo = Math.max(1, bestOf);
  const winTarget = Math.floor(bo / 2) + 1;
  if (scoreA > winTarget || scoreB > winTarget) {
    return {
      ok: false,
      message: `Tỉ số không hợp lệ (${scoreA}-${scoreB}): thể thức BO${bo} chỉ tối đa ${winTarget} ván thắng.`,
    };
  }
  if (scoreA + scoreB > bo) {
    return {
      ok: false,
      message: `Tổng số ván (${scoreA + scoreB}) vượt quá giới hạn thể thức BO${bo}.`,
    };
  }
  if (isCompleted) {
    if (scoreA === scoreB) {
      return {
        ok: false,
        message: `Không thể chốt kết thúc với tỉ số hòa (${scoreA}-${scoreB}) trong thể thức BO${bo}.`,
      };
    }
    if (Math.max(scoreA, scoreB) !== winTarget) {
      return {
        ok: false,
        message: `Để chốt trận BO${bo}, đội thắng phải đạt đúng ${winTarget} ván (hiện tại ${scoreA}-${scoreB}).`,
      };
    }
  }
  return { ok: true };
}
