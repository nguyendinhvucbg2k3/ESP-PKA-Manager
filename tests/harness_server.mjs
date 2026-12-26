import http from "http";
import crypto from "crypto";
import fs from "fs";
import path from "path";

export function createHarnessServer({ port = 8080, distDir = null, rateLimitMax = 60 } = {}) {
  const wsClients = new Set();
  const rateLimits = new Map();
  let readCount = 0;
  let writeCount = 0;

  function checkRateLimit(key, limit = rateLimitMax) {
    const now = Date.now();
    const cutoff = now - 60_000;
    const arr = (rateLimits.get(key) || []).filter((t) => t > cutoff);
    if (arr.length >= limit) {
      rateLimits.set(key, arr);
      return false;
    }
    arr.push(now);
    rateLimits.set(key, arr);
    return true;
  }

  function sendWsFrame(socket, text) {
    const payload = Buffer.from(text, "utf8");
    const len = payload.length;
    let header;
    if (len < 126) header = Buffer.from([0x81, len]);
    else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      socket.write(Buffer.concat([header, payload]));
    } catch {}
  }

  const teams = Array.from({ length: 8 }, (_, i) => ({
    id: `team-${i + 1}`,
    code: `PEC-0${i + 1}`,
    name:
      i === 0
        ? "Đội Tuyển Điện Tử ĐH Phenikaa [VN]" // 34 chars Vietnamese with diacritics & [TAG] for OBS 1080p edge-case!
        : `Đội Tuyển Phenikaa ${i + 1}`,
    shortTag: `PK${i + 1}`,
    faculty: i % 2 === 0 ? "CNTT" : "Kinh Tế",
    group: i < 4 ? "A" : "B",
    seed: i + 1,
    captainName: `Đội trưởng ${i + 1}`,
    captainPhone: `098765432${i}`,
    qrToken: `QR-${i + 1}`,
    qrSig: `SIG-${i + 1}`,
    checkedIn: i < 6,
    seatId: `seat-${i + 1}`,
    depositPaid: 200000,
    depositRequired: 200000,
    penaltyTotal: 0,
    depositStatus: "PAID",
    wins: 0,
    losses: 0,
    points: 0,
    roster: [],
  }));

  const matches = [
    // Group A & B Quarterfinals -> Semifinal -> Grand Final for Rollback / Concurrency / IDOR tests
    {
      id: "m-qf-1",
      code: "QF-01",
      group: "A",
      bracketSide: "UPPER",
      round: 1,
      slotIndex: 0,
      roundLabel: "Tứ kết 1",
      teamAId: "team-1",
      teamBId: "team-2",
      scoreA: 0,
      scoreB: 0,
      bestOf: 3,
      status: "SCHEDULED",
      seatCode: "HT1-01",
      scheduledTime: "09:00",
      nextWinMatchId: "m-sf-1",
      nextWinSlot: "A",
      version: 0,
    },
    {
      id: "m-qf-2",
      code: "QF-02",
      group: "A",
      bracketSide: "UPPER",
      round: 1,
      slotIndex: 1,
      roundLabel: "Tứ kết 2",
      teamAId: "team-3",
      teamBId: "team-4",
      scoreA: 0,
      scoreB: 0,
      bestOf: 3,
      status: "SCHEDULED",
      seatCode: "HT1-02",
      scheduledTime: "09:00",
      nextWinMatchId: "m-sf-1",
      nextWinSlot: "B",
      version: 0,
    },
    {
      id: "m-sf-1",
      code: "SF-01",
      group: "A",
      bracketSide: "UPPER",
      round: 2,
      slotIndex: 0,
      roundLabel: "Bán kết 1",
      teamAId: undefined,
      teamBId: undefined,
      scoreA: 0,
      scoreB: 0,
      bestOf: 3,
      status: "SCHEDULED",
      seatCode: "MAIN STAGE",
      scheduledTime: "10:30",
      version: 0,
    },
    {
      id: "m-grp-b-1",
      code: "B-01",
      group: "B",
      bracketSide: "UPPER",
      round: 1,
      slotIndex: 0,
      roundLabel: "Bảng B · Trận 1",
      teamAId: "team-5",
      teamBId: "team-6",
      scoreA: 0,
      scoreB: 0,
      bestOf: 3,
      status: "SCHEDULED",
      seatCode: "HT2-01",
      scheduledTime: "09:00",
      version: 0,
    },
  ];
  // Add 16 extra independent matches for 20-referee concurrent write spike test
  for (let k = 1; k <= 16; k++) {
    matches.push({
      id: `m-spike-${k}`,
      code: `SP-${k}`,
      group: "A",
      bracketSide: "ROUND_ROBIN",
      round: 1,
      slotIndex: k + 10,
      roundLabel: `Vòng 1 · Trận ${k}`,
      teamAId: teams[(k - 1) % 8].id,
      teamBId: teams[k % 8].id,
      scoreA: 0,
      scoreB: 0,
      bestOf: 3,
      status: "SCHEDULED",
      scheduledTime: "09:00",
      version: 0,
    });
  }

  const accounts = [
    { id: "acc-admin", name: "System Admin PEC", username: "admin", password: "PEC_ADMIN_2026", title: "Chủ nhiệm CLB", tier: "ADMIN", department: "ALL", assignedGroups: ["ALL"], active: true },
    { id: "acc-prod", name: "Producer Minh", username: "producer", password: "PEC_PROD_2026", title: "Điều hành", tier: "PRODUCER", department: "COMPETITION", assignedGroups: ["ALL"], active: true },
    { id: "acc-lead-a", name: "Trọng tài Bảng A", username: "leader_a", password: "PEC_LEAD_2026", title: "Trọng tài", tier: "LEADER", department: "COMPETITION", assignedGroups: ["A"], active: true },
  ];
  const sessions = new Map([
    ["tok-admin", "acc-admin"],
    ["tok-prod", "acc-prod"],
    ["tok-lead-a", "acc-lead-a"],
  ]);

  let appState = {
    config: {
      id: "pec-qa-2026",
      clubName: "PHENIKAA ESPORTS CLUB",
      name: "PHENIKAA ESPORTS CUP 2026",
      discipline: "LIEN_QUAN",
      format: "DE",
      venueName: "Hội trường A2 · ĐH Phenikaa",
      dateRange: "26/12/2026",
      maxTeams: 8,
      mainPlayers: 5,
      subPlayers: 2,
      groupCount: 2,
      teamsPerGroup: 4,
      defaultBo: 3,
      depositPerTeam: 200000,
      rulesetConfig: { globalBanPick: true },
    },
    customTheme: {
      enabled: false,
      presetId: "AUTO_DISCIPLINE",
      accentPrimary: "#0EA5E9",
      accentSecondary: "#0284C7",
      bgAbyss: "#131629",
      bgCard: "#1F2442",
      logoUrl: "/pec-logo.png",
      wallpaperUrl: "",
      wallpaperOpacity: 18,
      bannerTagline: "",
      obsAccentColor: "",
      obsCardOpacity: 92,
      ledBgStyle: "AMBIENT",
      density: "STANDARD",
    },
    accounts: accounts.map(({ password: _p, ...safe }) => safe),
    recoveryRequests: [],
    teams,
    seats: [],
    matches,
    valorantVeto: { matchCode: "VAL-1", bestOf: 3, teamAName: "PK1", teamBName: "PK2", currentTurn: "A", stepCount: 0, maps: [] },
    tft: { currentRound: 1, checkmateEnabled: true, checkmateThreshold: 20, players: [], lobbies: [] },
    googleForm: { webhookUrl: "", faculties: ["CNTT"] },
    checkinLogs: [],
    disputes: [],
    penaltyRules: [],
    depositLogs: [],
    tasks: [],
    metaStats: [],
    mvpCandidates: [],
    network: { port, lanIp: "127.0.0.1", publicWanIp: "127.0.0.1", whitelistedIps: [], strictVenueIpMode: false, tunnelRunning: false },
    led: { activeSlide: "BRACKET", autoRotate: false, rotateSeconds: 15, tickerMessage: "PEC 2026 LIVE", tickerUrgent: false, activeBracketGroup: "A", activeObsMatchId: "m-qf-1" },
    liveDraw: { isDrawing: false, antiSameFaculty: true },
    auditLogs: [],
    incidentLogs: [],
  };

  function recomputeStats() {
    const map = new Map();
    for (const m of appState.matches) {
      if (m.status !== "COMPLETED" || !m.teamAId || !m.teamBId) continue;
      const w = m.winnerId || (m.scoreA > m.scoreB ? m.teamAId : m.scoreB > m.scoreA ? m.teamBId : null);
      if (!w) continue;
      const l = w === m.teamAId ? m.teamBId : m.teamAId;
      const ws = map.get(w) || { w: 0, l: 0, p: 0 };
      ws.w += 1;
      ws.p += 3;
      map.set(w, ws);
      const ls = map.get(l) || { w: 0, l: 0, p: 0 };
      ls.l += 1;
      map.set(l, ls);
    }
    for (const t of appState.teams) {
      const s = map.get(t.id) || { w: 0, l: 0, p: 0 };
      t.wins = s.w;
      t.losses = s.l;
      t.points = s.p;
    }
  }

  function broadcastState() {
    const raw = JSON.stringify(appState);
    for (const sock of wsClients) sendWsFrame(sock, raw);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        try {
          resolve(JSON.parse(data || "{}"));
        } catch {
          resolve({});
        }
      });
    });
  }

  const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml" };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const p = url.pathname;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

    const sendJson = (obj, code = 200) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(obj));
    };

    if (p === "/api/health") return sendJson({ ok: true, reads: readCount, writes: writeCount, wsClients: wsClients.size });
    if (p === "/api/state") { readCount++; return sendJson(appState); }

    if (p === "/api/auth/login" && req.method === "POST") {
      const body = await readBody(req);
      const found = accounts.find((a) => a.username === body.username && a.password === body.password);
      if (!found) return sendJson({ ok: false, message: "Sai tài khoản hoặc mật khẩu" }, 401);
      const tok = `tok-${found.id}-${Date.now()}`;
      sessions.set(tok, found.id);
      const { password: _p, ...safe } = found;
      return sendJson({ ok: true, token: tok, account: safe });
    }
    if (p === "/api/auth/me") {
      const qTok = url.searchParams.get("token");
      const hdr = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const aid = sessions.get(hdr || qTok);
      const found = accounts.find((a) => a.id === aid);
      if (!found) return sendJson({ ok: false }, 401);
      const { password: _p, ...safe } = found;
      return sendJson({ ok: true, account: safe });
    }
    if (p === "/api/auth/forgot" && req.method === "POST") {
      if (!checkRateLimit(`pub:${p}:local`, rateLimitMax)) {
        return sendJson({ ok: false, code: "RATE_LIMITED", message: "Quá nhiều yêu cầu trong 1 phút." }, 429);
      }
      return sendJson({ ok: true, message: "Đã gửi yêu cầu khôi phục." });
    }

    // Protected routes auth check
    if (p.startsWith("/api/")) {
      const hdr = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const aid = sessions.get(hdr);
      const caller = accounts.find((a) => a.id === aid);
      if (!caller) return sendJson({ ok: false, message: "Chưa đăng nhập" }, 401);

      if (p.startsWith("/api/matches/") && p.endsWith("/score") && req.method === "POST") {
        const matchId = p.split("/")[3];
        const body = await readBody(req);
        const m = appState.matches.find((x) => x.id === matchId);
        if (!m) return sendJson({ ok: false, message: "Không tìm thấy trận" }, 404);

        if (caller.tier === "LEADER" && !caller.assignedGroups.includes("ALL") && !caller.assignedGroups.includes(m.group)) {
          return sendJson({ ok: false, code: "GROUP_IDOR_DENIED", message: "Trọng tài không có quyền chấm bảng này." }, 403);
        }
        if (body.idempotencyKey && m.lastIdempotencyKey === body.idempotencyKey) {
          return sendJson({ ok: true, idempotent: true, version: m.version });
        }
        if (body.expectedVersion !== undefined && m.version !== body.expectedVersion) {
          return sendJson({ ok: false, code: "VERSION_CONFLICT", currentVersion: m.version, message: "Trận đấu vừa được cập nhật bởi trọng tài khác!" }, 409);
        }

        const outcome = String(body.outcomeType || "NORMAL").toUpperCase();
        const isWoDq = outcome === "WO" || outcome === "DQ";
        const isCompleted = Boolean(body.approveNow) || body.status === "COMPLETED" || isWoDq;
        const bo = Math.max(1, m.bestOf);
        const winTarget = Math.floor(bo / 2) + 1;

        let sA = body.scoreA ?? 0;
        let sB = body.scoreB ?? 0;
        let newWinner;
        let newLoser;

        if (isWoDq) {
          const chosen = body.overrideWinnerId || (sA >= sB ? m.teamAId : m.teamBId);
          if (chosen === m.teamAId) { sA = winTarget; sB = 0; newWinner = m.teamAId; newLoser = m.teamBId; }
          else if (chosen === m.teamBId) { sA = 0; sB = winTarget; newWinner = m.teamBId; newLoser = m.teamAId; }
          else return sendJson({ ok: false, code: "INVALID_OUTCOME_WINNER" }, 400);
        } else {
          if (sA < 0 || sB < 0 || sA > winTarget || sB > winTarget || sA + sB > bo) {
            return sendJson({ ok: false, code: "INVALID_SCORE", message: "Tỉ số vượt giới hạn BO." }, 400);
          }
          if (isCompleted && (sA === sB || Math.max(sA, sB) !== winTarget)) {
            return sendJson({ ok: false, code: "INVALID_SCORE", message: "Tỉ số chưa đạt mốc thắng hoặc đang hòa." }, 400);
          }
          if (isCompleted) {
            newWinner = sA > sB ? m.teamAId : m.teamBId;
            newLoser = newWinner === m.teamAId ? m.teamBId : m.teamAId;
          }
        }

        // Safe Rollback Guard
        const isRollback = m.status === "COMPLETED" && m.winnerId !== newWinner;
        if (isRollback && m.nextWinMatchId) {
          const dm = appState.matches.find((x) => x.id === m.nextWinMatchId);
          if (dm && (dm.status === "LIVE" || dm.status === "COMPLETED")) {
            return sendJson({ ok: false, code: "DOWNSTREAM_LOCKED", message: "Trận vòng sau đã bắt đầu!" }, 409);
          }
        }

        m.scoreA = sA;
        m.scoreB = sB;
        m.version = (m.version || 0) + 1;
        if (body.idempotencyKey) m.lastIdempotencyKey = body.idempotencyKey;
        m.outcomeType = outcome;
        m.status = isCompleted ? "COMPLETED" : body.status || "LIVE";
        m.winnerId = isCompleted ? newWinner : undefined;

        if (m.nextWinMatchId) {
          const nm = appState.matches.find((x) => x.id === m.nextWinMatchId);
          if (nm) {
            if (m.nextWinSlot === "A") nm.teamAId = isCompleted ? newWinner : undefined;
            else nm.teamBId = isCompleted ? newWinner : undefined;
          }
        }

        recomputeStats();
        writeCount++;
        appState.auditLogs.unshift({
          id: `aud-${Date.now()}-${Math.random()}`,
          timestamp: new Date().toISOString(),
          actorName: caller.name,
          actorTier: caller.tier,
          action: isWoDq ? outcome : isRollback ? "ROLLBACK" : "SCORE",
          target: m.code,
          detail: `${sA}-${sB} v${m.version}`,
        });
        broadcastState();
        return sendJson({ ok: true, version: m.version });
      }

      if (p === "/api/teams" && req.method === "POST") {
        if (caller.tier === "LEADER") return sendJson({ ok: false }, 403);
        const body = await readBody(req);
        const t = { id: `t-${Date.now()}`, code: "NEW", name: String(body.name || ""), shortTag: String(body.shortTag || "NEW"), group: "A", seed: 99, wins: 0, losses: 0, points: 0, roster: [] };
        appState.teams.push(t);
        writeCount++;
        broadcastState();
        return sendJson({ ok: true, team: t });
      }

      if (p === "/api/backup/export-json" && req.method === "GET") {
        if (caller.tier !== "ADMIN") return sendJson({ ok: false }, 403);
        return sendJson(appState);
      }

      return sendJson({ ok: true });
    }

    // Serve static frontend dist if provided
    if (distDir) {
      let fp = path.join(distDir, p === "/" ? "index.html" : p);
      if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(distDir, "index.html");
      const ext = path.extname(fp);
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(fp).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  server.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (!key) { socket.destroy(); return; }
    const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    wsClients.add(socket);
    socket.on("close", () => wsClients.delete(socket));
    socket.on("error", () => wsClients.delete(socket));
  });

  return {
    server,
    start: () => new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(`http://127.0.0.1:${port}`))),
    stop: () => new Promise((resolve) => { for (const s of wsClients) s.destroy(); server.close(resolve); }),
  };
}

// Standalone CLI launch mode: node tests/harness_server.mjs --port=8080 --dist=...
if (process.argv[1] && process.argv[1].endsWith("harness_server.mjs")) {
  const portArg = process.argv.find((a) => a.startsWith("--port="));
  const distArg = process.argv.find((a) => a.startsWith("--dist="));
  const port = portArg ? Number(portArg.split("=")[1]) : 8080;
  const distDir = distArg ? distArg.split("=").slice(1).join("=") : null;
  const h = createHarnessServer({ port, distDir });
  h.start().then((url) => console.log(`HARNESS_READY ${url}`));
}
