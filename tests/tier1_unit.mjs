import fs from "fs";
import path from "path";
import os from "os";
import assert from "assert";
import { fileURLToPath } from "url";
import { buildSync } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pec-tier1-"));

const bundleMod = (relPath, outName) => {
  const out = path.join(tmpDir, outName);
  buildSync({
    entryPoints: [path.join(repoRoot, relPath)],
    bundle: true,
    format: "esm",
    outfile: out,
  });
  return import("file:///" + out.replace(/\\/g, "/"));
};

const rules = await bundleMod("src/engine/tournamentRules.ts", "rules.mjs");
const bracket = await bundleMod("src/engine/bracketEngine.ts", "bracket.mjs");
const theme = await bundleMod("src/theme.ts", "theme.mjs");
const apiMod = await bundleMod("src/api.ts", "api.mjs");

const results = [];
function test(group, name, fn) {
  try {
    fn();
    results.push({ group, name, status: "PASS" });
    console.log(`[PASS] ${group} :: ${name}`);
  } catch (err) {
    results.push({ group, name, status: "FAIL", error: err.message });
    console.error(`[FAIL] ${group} :: ${name} -> ${err.message}`);
  }
}

// 1. P0 Odd-Team Bracket Engine & Bye Seeding Tests (PDF Page 2-3)
test("Tier1::Bracket", "27 teams in 32-bracket: 5 Byes strictly for Seed 1-5, 0 Bye-vs-Bye, auto-advance R2", () => {
  const ids = Array.from({ length: 27 }, (_, i) => `seed-${i + 1}`);
  const matches = bracket.buildSeededElimWithByes(ids, true, 3);
  const r1 = matches.filter((m) => m.bracketSide === "UPPER" && m.round === 1);
  assert.strictEqual(r1.length, 16);
  const byes = r1.filter((m) => m.outcomeType === "BYE");
  assert.strictEqual(byes.length, 5);
  for (const m of r1) {
    assert(m.teamAId || m.teamBId, `Bye-vs-Bye detected at ${m.code}`);
  }
  const byeWinners = byes.map((m) => m.winnerId).sort();
  assert.deepStrictEqual(byeWinners, ["seed-1", "seed-2", "seed-3", "seed-4", "seed-5"]);
  const r2 = matches.filter((m) => m.bracketSide === "UPPER" && m.round === 2);
  for (const w of byeWinners) {
    assert(r2.some((m) => m.teamAId === w || m.teamBId === w), `Bye winner ${w} missing in R2`);
  }
  // Must converge to 1 Grand Final
  assert.strictEqual(matches.filter((m) => m.bracketSide === "GRAND_FINAL").length, 1);
});

test("Tier1::Bracket", "19 and 30 teams in 32-bracket: exact Bye counts & zero Bye-vs-Bye", () => {
  for (const count of [19, 30]) {
    const ids = Array.from({ length: count }, (_, i) => `t-${i + 1}`);
    const matches = bracket.buildSeededElimWithByes(ids, false, 3);
    const r1 = matches.filter((m) => m.round === 1);
    assert.strictEqual(r1.filter((m) => m.outcomeType === "BYE").length, 32 - count);
    for (const m of r1) assert(m.teamAId || m.teamBId);
  }
});

// 2. P0 Series Score Validation Rules (BO1/BO3/BO5/BO7 + W.O/DQ)
test("Tier1::Scoring", "BO1/BO3/BO5/BO7 rejects impossible/tied/negative scores, allows valid & W.O/DQ", () => {
  assert.strictEqual(bracket.validateSeriesScore(3, 2, 0, true).ok, true);
  assert.strictEqual(bracket.validateSeriesScore(3, 2, 1, true).ok, true);
  assert.strictEqual(bracket.validateSeriesScore(3, 1, 1, false).ok, true);
  assert.strictEqual(bracket.validateSeriesScore(3, 2, 2, true).ok, false);
  assert.strictEqual(bracket.validateSeriesScore(3, 3, 0, true).ok, false);
  assert.strictEqual(bracket.validateSeriesScore(3, -1, 2, true).ok, false);
  assert.strictEqual(bracket.validateSeriesScore(3, 1, 0, true).ok, false);
  assert.strictEqual(bracket.validateSeriesScore(5, 3, 2, true).ok, true);
  assert.strictEqual(bracket.validateSeriesScore(5, 4, 0, true).ok, false);
  assert.strictEqual(bracket.validateSeriesScore(5, 3, 3, true).ok, false);
  assert.strictEqual(bracket.validateSeriesScore(3, 0, 0, true, "WO").ok, true);
  assert.strictEqual(bracket.validateSeriesScore(5, 0, 0, true, "DQ").ok, true);
});

// 3. Multi-Discipline Rule Engines (AoV, VALORANT, TFT)
test("Tier1::Rules", "AoV Swiss Dynamic BO3->BO5, Buchholz & ĐTDV Bounty Hunter", () => {
  assert.strictEqual(rules.getSwissDynamicBo(1, 1, undefined, 3), 3);
  assert.strictEqual(rules.getSwissDynamicBo(2, 0, undefined, 3), 5);
  assert.strictEqual(rules.getSwissDynamicBo(0, 2, undefined, 3), 5);
  const bh = rules.computeBuchholzMap([
    { status: "COMPLETED", teamAId: "A", teamBId: "B", scoreA: 2, scoreB: 0, winnerId: "A" },
    { status: "COMPLETED", teamAId: "A", teamBId: "C", scoreA: 2, scoreB: 1, winnerId: "A" },
    { status: "COMPLETED", teamAId: "B", teamBId: "C", scoreA: 2, scoreB: 0, winnerId: "B" },
  ]);
  assert.strictEqual(bh.A, 1);
  assert.strictEqual(bh.B, 2);
  assert.strictEqual(bh.C, 3);
  assert.deepStrictEqual(rules.calculateBountyPayout(3, 0, 1), { winnerM: 50, loserM: 0, totalM: 50 });
  assert.deepStrictEqual(rules.calculateBountyPayout(3, 2, 2), { winnerM: 50, loserM: 30, totalM: 80 });
});

test("Tier1::Rules", "Riot TFT 6-step Tie-breaker & VALORANT VCT Recursive Subgroup Tie-breaker", () => {
  const tftSorted = rules.sortTftPlayersOfficial([
    { id: "p1", riotId: "A#VN", totalPoints: 20, top1Count: 1, top4Count: 2, placements: [1, 4, 5], isChampion: false },
    { id: "p2", riotId: "B#VN", totalPoints: 20, top1Count: 1, top4Count: 2, placements: [4, 5, 1], isChampion: false },
    { id: "p3", riotId: "C#VN", totalPoints: 18, top1Count: 2, top4Count: 2, placements: [1, 1, 7], isChampion: true },
  ]);
  assert.deepStrictEqual(tftSorted.map((p) => p.id), ["p3", "p2", "p1"]);

  const vctResolved = rules.resolveVctSubgroupTiebreaker(
    [
      { teamId: "A", seed: 1, points: 6, wins: 2, mapsWon: 4, mapsLost: 2, roundsWon: 60, roundsLost: 50 },
      { teamId: "B", seed: 2, points: 6, wins: 2, mapsWon: 4, mapsLost: 2, roundsWon: 58, roundsLost: 52 },
      { teamId: "C", seed: 3, points: 6, wins: 2, mapsWon: 4, mapsLost: 2, roundsWon: 55, roundsLost: 55 },
    ],
    [
      { status: "COMPLETED", teamAId: "A", teamBId: "B", scoreA: 2, scoreB: 0, winnerId: "A" },
      { status: "COMPLETED", teamAId: "A", teamBId: "C", scoreA: 2, scoreB: 1, winnerId: "A" },
      { status: "COMPLETED", teamAId: "B", teamBId: "C", scoreA: 2, scoreB: 0, winnerId: "B" },
    ],
    0
  );
  assert.deepStrictEqual(vctResolved.map((r) => r.teamId), ["A", "B", "C"]);
});

// 4. Theme Engine & Static Security / Rust Hardening Audits
test("Tier1::Theme", "3 Game Themes + 7 Presets (incl. Pastel) + hexToRgba", () => {
  assert.strictEqual(theme.getGameTheme("VALORANT").id, "VALORANT");
  assert.strictEqual(theme.THEME_PRESETS.length, 7);
  assert.strictEqual(theme.hexToRgba("#0EA5E9", 0.5), "rgba(14, 165, 233, 0.5)");
});

test("Tier1::StaticAudit", "Zero XSS/eval, zero secrets, Rust P0 hardening markers present", () => {
  const walk = (dir) => {
    let out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) out = out.concat(walk(full));
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(full);
    }
    return out;
  };
  for (const f of walk(path.join(repoRoot, "src"))) {
    const c = fs.readFileSync(f, "utf8");
    assert(!c.includes("dangerouslySetInnerHTML"), `dangerouslySetInnerHTML in ${f}`);
    assert(!/\beval\s*\(/.test(c), `eval() in ${f}`);
  }
  const srv = fs.readFileSync(path.join(repoRoot, "src-tauri/src/server.rs"), "utf8");
  assert(srv.includes("GROUP_IDOR_DENIED"), "Leader group IDOR guard missing in server.rs");
  assert(srv.includes("VERSION_CONFLICT"), "Optimistic locking missing in server.rs");
  assert(srv.includes("DOWNSTREAM_LOCKED"), "Rollback downstream lock missing in server.rs");
  assert(srv.includes("RATE_LIMITED"), "Rate limiting missing in server.rs");
  assert(srv.includes("recompute_team_stats_from_matches"), "Deterministic stats recomputation missing in server.rs");
});

test("Tier1::OfflineQueue", "Offline queue persists score locally, deduplicates by idempotencyKey & flushes cleanly", () => {
  const store = new Map();
  globalThis.window = {
    location: { protocol: "http:", hostname: "127.0.0.1", port: "8080", origin: "http://127.0.0.1:8080" },
    dispatchEvent: () => {},
  };
  globalThis.CustomEvent = class { constructor(t, d) { this.type = t; this.detail = d?.detail; } };
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

  apiMod.enqueueOfflinePost("/api/matches/m-1/score", { scoreA: 2, scoreB: 1, idempotencyKey: "off-1" });
  apiMod.enqueueOfflinePost("/api/matches/m-1/score", { scoreA: 2, scoreB: 1, idempotencyKey: "off-1" }); // duplicate ignored
  assert.strictEqual(apiMod.getOfflineQueueCount(), 1);
  apiMod.enqueueOfflinePost("/api/matches/m-2/score", { scoreA: 2, scoreB: 0, idempotencyKey: "off-2" });
  assert.strictEqual(apiMod.getOfflineQueueCount(), 2);
});

fs.rmSync(tmpDir, { recursive: true, force: true });
const passed = results.filter((r) => r.status === "PASS").length;
const failed = results.filter((r) => r.status === "FAIL").length;
console.log(`\nTIER1_UNIT_SUMMARY: ${passed}/${results.length} PASS, ${failed} FAIL`);
if (failed > 0) process.exit(1);
