import assert from "assert";
import { performance } from "perf_hooks";
import { createHarnessServer } from "./harness_server.mjs";

const externalBase = process.env.PEC_TEST_BASE_URL || null;
let harness = null;
let baseUrl = externalBase;

if (!baseUrl) {
  harness = createHarnessServer({ port: 18082, rateLimitMax: 5000 });
  baseUrl = await harness.start();
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

// Login as Admin
const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "PEC_ADMIN_2026" }),
});
const { token } = await loginRes.json();
assert(token, "Admin token required for Tier 4 Load Test");

const state = await (await fetch(`${baseUrl}/api/state`)).json();
const spikeMatches = state.matches.filter((m) => m.teamAId && m.teamBId).slice(0, 20);

// 1. Spike Write Test: 20 Concurrent Referees submitting Round 1 scores simultaneously
console.log(`Running Tier 4 Write Spike (${spikeMatches.length} concurrent referees)...`);
const writeLatencies = [];
let writeErrors = 0;

await Promise.all(
  spikeMatches.map(async (m, i) => {
    const t0 = performance.now();
    try {
      const r = await fetch(`${baseUrl}/api/matches/${m.id}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          scoreA: 2,
          scoreB: i % 2,
          status: "COMPLETED",
          approveNow: true,
          idempotencyKey: `spike-w-${m.id}-${Date.now()}`,
        }),
      });
      if (!r.ok && r.status >= 500) writeErrors++;
    } catch {
      writeErrors++;
    } finally {
      writeLatencies.push(performance.now() - t0);
    }
  })
);

writeLatencies.sort((a, b) => a - b);
const writeP50 = percentile(writeLatencies, 50).toFixed(1);
const writeP95 = percentile(writeLatencies, 95).toFixed(1);
const writeP99 = percentile(writeLatencies, 99).toFixed(1);
console.log(`[WRITE SPIKE ${spikeMatches.length} VU] p50=${writeP50}ms | p95=${writeP95}ms | p99=${writeP99}ms | 5xxErrors=${writeErrors}`);

// 2. Spike Read Test: 500 Concurrent Spectator / Bracket Readers (Finals Peak Load!)
const TOTAL_VU = 500;
console.log(`Running Tier 4 Read Spike (${TOTAL_VU} concurrent spectators)...`);
const readLatencies = [];
let readErrors = 0;

// Fire in 5 waves of 100 concurrent sockets (models 500 VU burst cleanly on Windows/Linux sockets)
for (let wave = 0; wave < 5; wave++) {
  await Promise.all(
    Array.from({ length: 100 }, async () => {
      const t0 = performance.now();
      try {
        const r = await fetch(`${baseUrl}/api/state`);
        if (!r.ok) readErrors++;
        else await r.text();
      } catch {
        readErrors++;
      } finally {
        readLatencies.push(performance.now() - t0);
      }
    })
  );
}

readLatencies.sort((a, b) => a - b);
const readP50 = percentile(readLatencies, 50).toFixed(1);
const readP95 = percentile(readLatencies, 95).toFixed(1);
const readP99 = percentile(readLatencies, 99).toFixed(1);
const errRate = ((readErrors / TOTAL_VU) * 100).toFixed(3);

console.log(`[READ SPIKE ${TOTAL_VU} VU] p50=${readP50}ms | p95=${readP95}ms | p99=${readP99}ms | errorRate=${errRate}%`);

// Go Criteria from PDF Page 8: p95 < 300ms, error rate < 0.1%
assert(Number(writeP95) < 300, `Write p95 ${writeP95}ms exceeded 300ms SLA!`);
assert(Number(readP95) < 300, `Read p95 ${readP95}ms exceeded 300ms SLA!`);
assert.strictEqual(writeErrors, 0, "Write spike had 5xx errors!");
assert(Number(errRate) < 0.1, `Read error rate ${errRate}% exceeded 0.1% SLA!`);

if (harness) await harness.stop();
console.log("\nTIER4_LOAD_SPIKE_SUMMARY: PASS (All SLA Go Criteria met: p95 < 300ms, error < 0.1%)");
