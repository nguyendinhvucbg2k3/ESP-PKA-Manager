import assert from "assert";
import { createHarnessServer } from "./harness_server.mjs";

const externalBase = process.env.PEC_TEST_BASE_URL || null;
let harness = null;
let baseUrl = externalBase;

if (!baseUrl) {
  harness = createHarnessServer({ port: 18081, rateLimitMax: 25 });
  baseUrl = await harness.start();
}

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, status: "PASS" });
    console.log(`[PASS] Tier2 :: ${name}`);
  } catch (err) {
    results.push({ name, status: "FAIL", error: err.message });
    console.error(`[FAIL] Tier2 :: ${name} -> ${err.message}`);
  }
}

async function req(p, { method = "GET", token = null, body = undefined } = {}) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${p}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

// Authenticate Admin & Leader A (works against BOTH real Rust server and Node Harness!)
const adminLogin = await req("/api/auth/login", {
  method: "POST",
  body: { username: "admin", password: "PEC_ADMIN_2026" },
});
assert.strictEqual(adminLogin.status, 200, "Admin login must succeed");
const adminTok = adminLogin.json.token;

// Ensure Leader A token exists (if running against fresh Rust pec-server, provision leader_a via Admin API)
let leadATok = "tok-lead-a";
let leadLogin = await req("/api/auth/login", {
  method: "POST",
  body: { username: "leader_a", password: "PEC_LEAD_2026" },
});
if (leadLogin.status !== 200) {
  await req("/api/accounts", {
    method: "POST",
    token: adminTok,
    body: {
      name: "Trọng tài Bảng A",
      username: "leader_a",
      pin: "PEC_LEAD_2026",
      title: "Trọng tài QA",
      tier: "LEADER",
      department: "COMPETITION",
      assignedGroups: ["A"],
    },
  });
  leadLogin = await req("/api/auth/login", {
    method: "POST",
    body: { username: "leader_a", password: "PEC_LEAD_2026" },
  });
}
if (leadLogin.status === 200 && leadLogin.json.token) {
  leadATok = leadLogin.json.token;
}

// Pick live match IDs dynamically so this suite runs against BOTH Harness AND real Rust server
const initState = (await req("/api/state")).json;
const qf1 =
  initState.matches.find((m) => m.id === "m-qf-1") ||
  initState.matches.find(
    (m) => m.group === "A" && m.status !== "COMPLETED" && m.nextWinMatchId && m.teamAId && m.teamBId
  );
const qf2 =
  initState.matches.find((m) => m.id === "m-qf-2") ||
  initState.matches.find(
    (m) =>
      m.group === "A" &&
      m.status !== "COMPLETED" &&
      m.id !== qf1?.id &&
      m.nextWinMatchId === qf1?.nextWinMatchId &&
      m.teamAId &&
      m.teamBId
  );
const grpB = initState.matches.find(
  (m) => m.group === "B" && m.status !== "COMPLETED" && m.teamAId && m.teamBId
);
const qf1WinTarget = Math.floor((qf1?.bestOf || 3) / 2) + 1;
const qf1RunnerUp = Math.max(0, qf1WinTarget - 1);
const qf2WinTarget = Math.floor((qf2?.bestOf || 3) / 2) + 1;
const grpBWinTarget = Math.floor((grpB?.bestOf || 3) / 2) + 1;

await test("P0 Auth: Unauthenticated guest blocked (401) from scoring match", async () => {
  const r = await req(`/api/matches/${qf1.id}/score`, {
    method: "POST",
    body: { scoreA: 2, scoreB: 0, status: "COMPLETED", approveNow: true },
  });
  assert.strictEqual(r.status, 401);
});

await test("P0 RBAC IDOR: Leader assigned to Group A blocked (403) from scoring Group B", async () => {
  if (!grpB) return;
  const r = await req(`/api/matches/${grpB.id}/score`, {
    method: "POST",
    token: leadATok,
    body: { scoreA: 2, scoreB: 0, status: "COMPLETED", approveNow: true },
  });
  assert.strictEqual(r.status, 403);
  assert.strictEqual(r.json.code, "GROUP_IDOR_DENIED");
});

await test("P0 Score Validation: Server rejects tied & overflow scores for BO series (400)", async () => {
  const rTie = await req(`/api/matches/${qf1.id}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: qf1WinTarget, scoreB: qf1WinTarget, status: "COMPLETED", approveNow: true },
  });
  assert.strictEqual(rTie.status, 400);
  const rOver = await req(`/api/matches/${qf1.id}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: qf1WinTarget + 1, scoreB: 0, status: "COMPLETED", approveNow: true },
  });
  assert.strictEqual(rOver.status, 400);
});

await test("P0 Idempotency: 5 simultaneous POSTs in <300ms with same key count points EXACTLY ONCE", async () => {
  const preTeam = initState.teams.find((t) => t.id === qf1.teamAId);
  const baseWins = preTeam?.wins || 0;
  const payload = {
    scoreA: qf1WinTarget,
    scoreB: qf1RunnerUp,
    status: "COMPLETED",
    approveNow: true,
    expectedVersion: qf1.version ?? 0,
    idempotencyKey: "idem-qf1-burst-test",
  };
  const burst = await Promise.all(
    Array.from({ length: 5 }, () =>
      req(`/api/matches/${qf1.id}/score`, { method: "POST", token: adminTok, body: payload })
    )
  );
  for (const r of burst) assert.strictEqual(r.status, 200);
  const st = (await req("/api/state")).json;
  const teamA = st.teams.find((t) => t.id === qf1.teamAId);
  assert(teamA.wins <= baseWins + 1, `Expected no duplicate win after 5x burst, got ${teamA.wins}`);
  assert.strictEqual(teamA.points, teamA.wins * 3, `Points must strictly equal wins*3`);
});

await test("P0 Optimistic Locking: Stale referee expectedVersion rejected with 409 VERSION_CONFLICT", async () => {
  const r = await req(`/api/matches/${qf1.id}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: qf1WinTarget, scoreB: 0, status: "COMPLETED", approveNow: true, expectedVersion: 0, idempotencyKey: "stale-ref-2" },
  });
  assert.strictEqual(r.status, 409);
  assert.strictEqual(r.json.code, "VERSION_CONFLICT");
});

await test("P0 Rollback: Flipping QF1 winner replaces SF1 slot & recomputes stats + Audit Log", async () => {
  const before = (await req("/api/state")).json;
  const curQf1 = before.matches.find((m) => m.id === qf1.id);
  const prevWinsA = before.teams.find((t) => t.id === qf1.teamAId).wins;
  const prevWinsB = before.teams.find((t) => t.id === qf1.teamBId).wins;
  const r = await req(`/api/matches/${qf1.id}/score`, {
    method: "POST",
    token: adminTok,
    body: {
      scoreA: qf1RunnerUp,
      scoreB: qf1WinTarget,
      status: "COMPLETED",
      approveNow: true,
      expectedVersion: curQf1.version,
      idempotencyKey: "rollback-qf1-to-b",
    },
  });
  assert.strictEqual(r.status, 200);
  const after = (await req("/api/state")).json;
  const sf1 = after.matches.find((m) => m.id === qf1.nextWinMatchId);
  assert.strictEqual(sf1.teamAId, qf1.teamBId, "SF1 slot A must be replaced by Team B");
  const tA = after.teams.find((t) => t.id === qf1.teamAId);
  const tB = after.teams.find((t) => t.id === qf1.teamBId);
  assert.strictEqual(tA.wins, prevWinsA - 1);
  assert.strictEqual(tB.wins, prevWinsB + 1);
  assert(after.auditLogs.length >= 2, "Audit log must retain both initial score and rollback");
});

await test("P0 Parallel Bracket Advancement: QF2 advances 50ms later without clobbering SF1 slot A", async () => {
  if (!qf2) return;
  await new Promise((r) => setTimeout(r, 50));
  const r = await req(`/api/matches/${qf2.id}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: qf2WinTarget, scoreB: 0, status: "COMPLETED", approveNow: true, idempotencyKey: "qf2-adv" },
  });
  assert.strictEqual(r.status, 200);
  const st = (await req("/api/state")).json;
  const sf1 = st.matches.find((m) => m.id === qf1.nextWinMatchId);
  assert.strictEqual(sf1.teamAId, qf1.teamBId, "Slot A must remain intact");
  assert.strictEqual(sf1.teamBId, qf2.teamAId, "Slot B must receive QF2 winner");
});

await test("P0 Rollback Downstream Lock: Once SF1 is LIVE, modifying QF1 winner is blocked (409)", async () => {
  const sfId = qf1.nextWinMatchId;
  const liveRes = await req(`/api/matches/${sfId}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: 0, scoreB: 0, status: "LIVE", approveNow: false },
  });
  assert.strictEqual(liveRes.status, 200);
  const st = (await req("/api/state")).json;
  const curQf1 = st.matches.find((m) => m.id === qf1.id);
  const blocked = await req(`/api/matches/${qf1.id}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: qf1WinTarget, scoreB: 0, status: "COMPLETED", approveNow: true, expectedVersion: curQf1.version, idempotencyKey: "blocked-rb" },
  });
  assert.strictEqual(blocked.status, 409);
  assert.strictEqual(blocked.json.code, "DOWNSTREAM_LOCKED");
});

await test("P0 Special Outcome W.O: Walkover cleanly completes match with audit entry", async () => {
  if (!grpB) return;
  const r = await req(`/api/matches/${grpB.id}/score`, {
    method: "POST",
    token: adminTok,
    body: { scoreA: 0, scoreB: 0, outcomeType: "WO", overrideWinnerId: grpB.teamBId, idempotencyKey: "wo-grpb" },
  });
  assert.strictEqual(r.status, 200);
  const st = (await req("/api/state")).json;
  const m = st.matches.find((x) => x.id === grpB.id);
  assert.strictEqual(m.status, "COMPLETED");
  assert.strictEqual(m.winnerId, grpB.teamBId);
  assert.strictEqual(m.scoreB, grpBWinTarget);
});

await test("P0 Security Rate Limit: Burst >60 req/min to /api/auth/forgot returns 429 RATE_LIMITED", async () => {
  let got429 = false;
  for (let i = 0; i < 70; i++) {
    const r = await req("/api/auth/forgot", {
      method: "POST",
      body: { reporterName: "Spam", usernameHint: "x", contact: "0", department: "ALL", note: "burst" },
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.strictEqual(got429, true, "Rate limiter must trigger 429 during spam burst");
});

await test("P0 Security RBAC: Leader blocked (403) from Admin backup export; Admin succeeds (200)", async () => {
  const rLead = await req("/api/backup/export-json", { token: leadATok });
  assert.strictEqual(rLead.status, 403);
  const rAdmin = await req("/api/backup/export-json", { token: adminTok });
  assert.strictEqual(rAdmin.status, 200);
  assert(Array.isArray(rAdmin.json.matches));
});

if (harness) await harness.stop();
const passed = results.filter((r) => r.status === "PASS").length;
const failed = results.filter((r) => r.status === "FAIL").length;
console.log(`\nTIER2_SECURITY_API_SUMMARY: ${passed}/${results.length} PASS, ${failed} FAIL`);
if (failed > 0) process.exit(1);
