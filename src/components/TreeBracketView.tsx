import React, { useState } from "react";
import { GitBranch, ZoomIn, ZoomOut, CheckCircle2, Play, X, Tv } from "lucide-react";
import { Account, AppState, MatchNode, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { useExternalLink } from "./ExternalLinkGuard";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
}

const CARD_W = 248;
const CARD_H = 88;
const COL_GAP = 72;

export function TreeBracketView({ state, user, obsMode = false }: Props) {
  const { openExternal } = useExternalLink();
  const [group, setGroup] = useState<string>(state.led.activeBracketGroup || "A");
  const [zoom, setZoom] = useState<number>(obsMode ? 1 : 0.95);
  const [editing, setEditing] = useState<MatchNode | null>(null);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);

  const canOperate = canDo(user, "OPS_CORE");
  const getTeam = (id?: string) => state.teams.find((t) => t.id === id);

  const activeGroup = obsMode ? state.led.activeBracketGroup || "A" : group;
  const groupMatches = state.matches.filter((m) => m.group === activeGroup);

  const u1 = groupMatches.filter((m) => m.bracketSide === "UPPER" && m.round === 1).sort((a, b) => a.slotIndex - b.slotIndex);
  const u2 = groupMatches.filter((m) => m.bracketSide === "UPPER" && m.round === 2).sort((a, b) => a.slotIndex - b.slotIndex);
  const u3 = groupMatches.filter((m) => m.bracketSide === "UPPER" && m.round === 3);

  const l1 = groupMatches.filter((m) => m.bracketSide === "LOWER" && m.round === 1).sort((a, b) => a.slotIndex - b.slotIndex);
  const l2 = groupMatches.filter((m) => m.bracketSide === "LOWER" && m.round === 2).sort((a, b) => a.slotIndex - b.slotIndex);
  const l3 = groupMatches.filter((m) => m.bracketSide === "LOWER" && m.round === 3);

  // Exact node coordinates for SVG tree connectors
  const u1Y = [24, 134, 244, 354];
  const u2Y = [79, 299];
  const u3Y = [189];

  const l1Y = [24, 154];
  const l2Y = [24, 154];
  const l3Y = [89];

  const colX = (col: number) => 20 + col * (CARD_W + COL_GAP);

  const openModal = (m: MatchNode) => {
    if (obsMode || !canOperate) return;
    setEditing(m);
    setScoreA(m.scoreA);
    setScoreB(m.scoreB);
  };

  const renderNode = (m: MatchNode | undefined, x: number, y: number, accent = "cyan") => {
    if (!m) return null;
    const tA = getTeam(m.teamAId);
    const tB = getTeam(m.teamBId);
    const isLive = m.status === "LIVE";
    const isDone = m.status === "COMPLETED";

    return (
      <div
        key={m.id}
        onClick={() => openModal(m)}
        style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
        className={`absolute rounded-xl p-2.5 flex flex-col justify-between transition border ${
          !obsMode && canOperate ? "cursor-pointer hover:border-veloce-cyan" : ""
        } ${
          isLive
            ? "bg-[#0D2754]/95 border-emerald-400 shadow-glow"
            : isDone
            ? "bg-[#0B1D3A]/95 border-veloce-cyan/50"
            : accent === "purple"
            ? "bg-[#121633]/90 border-purple-400/35"
            : "bg-[#0B1D3A]/90 border-white/15"
        }`}
      >
        <div className="flex items-center justify-between text-[10px] font-mono">
          <span className={accent === "purple" ? "text-purple-300 font-bold" : "text-veloce-cyan font-bold"}>
            {m.code} · {m.seatCode ?? "TBD"}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded ${
              isLive
                ? "bg-emerald-500 text-slate-950 font-bold"
                : m.status === "PENDING_APPROVAL"
                ? "bg-amber-400 text-slate-950 font-bold"
                : "bg-white/10 text-veloce-silver"
            }`}
          >
            {isLive ? "LIVE" : isDone ? "DONE" : `BO${m.bestOf}`}
          </span>
        </div>

        <div className="space-y-1">
          <div
            className={`flex items-center justify-between px-2 py-0.5 rounded text-xs ${
              m.winnerId && m.winnerId === m.teamAId
                ? "bg-emerald-500/20 text-emerald-200 font-bold"
                : "bg-veloce-abyss/70 text-white"
            }`}
          >
            <span className="truncate">{tA ? `[${tA.shortTag}] ${tA.name}` : "Chờ đội..."}</span>
            <span className="font-mono font-bold text-veloce-cyan ml-2">{m.scoreA}</span>
          </div>
          <div
            className={`flex items-center justify-between px-2 py-0.5 rounded text-xs ${
              m.winnerId && m.winnerId === m.teamBId
                ? "bg-emerald-500/20 text-emerald-200 font-bold"
                : "bg-veloce-abyss/70 text-white"
            }`}
          >
            <span className="truncate">{tB ? `[${tB.shortTag}] ${tB.name}` : "Chờ đội..."}</span>
            <span className="font-mono font-bold text-veloce-cyan ml-2">{m.scoreB}</span>
          </div>
        </div>
      </div>
    );
  };

  const connectorPath = (x1: number, y1: number, x2: number, y2: number) => {
    const midX = (x1 + x2) / 2;
    return `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
  };

  const groups = Array.from({ length: Math.min(8, Math.max(1, state.config.groupCount)) }, (_, i) =>
    String.fromCharCode(65 + i)
  );

  return (
    <div className={obsMode ? "p-4" : "space-y-5"}>
      {!obsMode && (
        <div className="hud-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <GitBranch className="w-6 h-6 text-veloce-cyan" />
              Sơ đồ Cây Nhánh đấu (SVG Tree) — Bảng {activeGroup}
            </h1>
            <p className="text-xs text-veloce-muted mt-1">
              Click trực tiếp vào từng trận trên cây để nhập tỉ số, duyệt & tự động nối dây đẩy đội thắng (Nhánh Thắng) và đội thua (Nhánh Thua).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-veloce-abyss p-1 border border-white/10">
              {groups.map((g) => (
                <button
                  key={g}
                  onClick={() => setGroup(g)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition ${
                    activeGroup === g ? "bg-veloce-blue text-white shadow-glow" : "text-veloce-silver"
                  }`}
                >
                  Bảng {g}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 bg-veloce-abyss p-1 rounded-xl border border-white/10">
              <button
                onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver"
                title="Thu nhỏ"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono px-1.5 text-veloce-cyan">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver"
                title="Phóng to"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={() =>
                apiPost("/api/led", { ...state.led, activeBracketGroup: activeGroup })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-veloce-blue/25 hover:bg-veloce-blue text-xs font-semibold text-veloce-cyan hover:text-white border border-veloce-cyan/40 transition"
              title="Đẩy bảng này lên OBS & Màn hình LED"
            >
              <Tv className="w-4 h-4" /> Chiếu Bảng {activeGroup} lên OBS/LED
            </button>
            <button
              onClick={() => openExternal(`${getApiBase()}/obs/bracket`, "OBS Nhánh đấu Cây (Nền trong suốt)")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-veloce-blue/30 text-xs font-semibold text-white border border-white/15"
            >
              Mở link OBS
            </button>
          </div>
        </div>
      )}

      {/* UPPER BRACKET SVG TREE */}
      <div className={`${obsMode ? "" : "hud-card rounded-2xl p-5"} overflow-x-auto`}>
        <div className="font-display text-sm font-bold tracking-widest uppercase text-veloce-cyan mb-2">
          NHÁNH THẮNG (UPPER BRACKET) — BẢNG {activeGroup}
        </div>
        <div
          style={{
            width: 960 * zoom,
            height: 465 * zoom,
          }}
        >
          <div
            style={{
              width: 960,
              height: 465,
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
            }}
            className="relative"
          >
            {/* SVG Connector Lines */}
            <svg width={960} height={465} className="absolute inset-0 pointer-events-none">
              {/* R1 -> R2 */}
              {[0, 1].map((i) => (
                <path
                  key={`u12-a-${i}`}
                  d={connectorPath(colX(0) + CARD_W, u1Y[i] + CARD_H / 2, colX(1), u2Y[0] + CARD_H / 2)}
                  fill="none"
                  stroke="#1E96FC"
                  strokeOpacity="0.65"
                  strokeWidth="2.5"
                />
              ))}
              {[2, 3].map((i) => (
                <path
                  key={`u12-b-${i}`}
                  d={connectorPath(colX(0) + CARD_W, u1Y[i] + CARD_H / 2, colX(1), u2Y[1] + CARD_H / 2)}
                  fill="none"
                  stroke="#1E96FC"
                  strokeOpacity="0.65"
                  strokeWidth="2.5"
                />
              ))}
              {/* R2 -> UBF */}
              {[0, 1].map((i) => (
                <path
                  key={`u23-${i}`}
                  d={connectorPath(colX(1) + CARD_W, u2Y[i] + CARD_H / 2, colX(2), u3Y[0] + CARD_H / 2)}
                  fill="none"
                  stroke="#F59E0B"
                  strokeOpacity="0.8"
                  strokeWidth="2.5"
                />
              ))}
            </svg>

            {u1.map((m, i) => renderNode(m, colX(0), u1Y[i] ?? 24 + i * 110, "cyan"))}
            {u2.map((m, i) => renderNode(m, colX(1), u2Y[i] ?? 79 + i * 220, "cyan"))}
            {u3.map((m) => renderNode(m, colX(2), u3Y[0], "cyan"))}
          </div>
        </div>
      </div>

      {/* LOWER BRACKET SVG TREE */}
      {!obsMode && (
        <div className="hud-card rounded-2xl p-5 overflow-x-auto">
          <div className="font-display text-sm font-bold tracking-widest uppercase text-purple-300 mb-2">
            NHÁNH THUA (LOWER BRACKET) — BẢNG {activeGroup}
          </div>
          <div style={{ width: 960 * zoom, height: 270 * zoom }}>
            <div
              style={{
                width: 960,
                height: 270,
                transform: `scale(${zoom})`,
                transformOrigin: "top left",
              }}
              className="relative"
            >
              <svg width={960} height={270} className="absolute inset-0 pointer-events-none">
                {[0, 1].map((i) => (
                  <path
                    key={`l12-${i}`}
                    d={connectorPath(colX(0) + CARD_W, l1Y[i] + CARD_H / 2, colX(1), l2Y[i] + CARD_H / 2)}
                    fill="none"
                    stroke="#A855F7"
                    strokeOpacity="0.65"
                    strokeWidth="2.5"
                  />
                ))}
                {[0, 1].map((i) => (
                  <path
                    key={`l23-${i}`}
                    d={connectorPath(colX(1) + CARD_W, l2Y[i] + CARD_H / 2, colX(2), l3Y[0] + CARD_H / 2)}
                    fill="none"
                    stroke="#A855F7"
                    strokeOpacity="0.8"
                    strokeWidth="2.5"
                  />
                ))}
              </svg>

              {l1.map((m, i) => renderNode(m, colX(0), l1Y[i], "purple"))}
              {l2.map((m, i) => renderNode(m, colX(1), l2Y[i], "purple"))}
              {l3.map((m) => renderNode(m, colX(2), l3Y[0], "purple"))}
            </div>
          </div>
        </div>
      )}

      {/* Match Score Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hud-card-active rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-veloce-cyan">{editing.code}</div>
                <h3 className="font-display text-xl font-bold text-white">{editing.roundLabel}</h3>
              </div>
              <button
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-xl bg-veloce-abyss border border-white/10">
                <span className="text-sm font-semibold text-white truncate">
                  {getTeam(editing.teamAId)
                    ? `[${getTeam(editing.teamAId)!.shortTag}] ${getTeam(editing.teamAId)!.name}`
                    : "Chờ đội A"}
                </span>
                <div className="flex items-center gap-2">
                  <button onClick={() => setScoreA((v) => Math.max(0, v - 1))} className="w-8 h-8 rounded-lg bg-white/10 font-mono font-bold">-</button>
                  <span className="w-7 text-center font-mono text-xl font-bold text-veloce-cyan">{scoreA}</span>
                  <button onClick={() => setScoreA((v) => v + 1)} className="w-8 h-8 rounded-lg bg-veloce-blue font-mono font-bold">+</button>
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-veloce-abyss border border-white/10">
                <span className="text-sm font-semibold text-white truncate">
                  {getTeam(editing.teamBId)
                    ? `[${getTeam(editing.teamBId)!.shortTag}] ${getTeam(editing.teamBId)!.name}`
                    : "Chờ đội B"}
                </span>
                <div className="flex items-center gap-2">
                  <button onClick={() => setScoreB((v) => Math.max(0, v - 1))} className="w-8 h-8 rounded-lg bg-white/10 font-mono font-bold">-</button>
                  <span className="w-7 text-center font-mono text-xl font-bold text-veloce-cyan">{scoreB}</span>
                  <button onClick={() => setScoreB((v) => v + 1)} className="w-8 h-8 rounded-lg bg-veloce-blue font-mono font-bold">+</button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={async () => {
                  await apiPost(`/api/matches/${editing.id}/score`, {
                    scoreA,
                    scoreB,
                    status: "LIVE",
                    actorName: user?.name,
                  });
                  setEditing(null);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-veloce-blue/30 text-veloce-cyan border border-veloce-cyan/40 text-xs font-bold"
              >
                <Play className="w-3.5 h-3.5" /> Đặt LIVE
              </button>
              <button
                onClick={async () => {
                  await apiPost(`/api/matches/${editing.id}/score`, {
                    scoreA,
                    scoreB,
                    approveNow: true,
                    actorName: user?.name,
                  });
                  setEditing(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
              >
                <CheckCircle2 className="w-4 h-4" /> Chốt tỉ số & Đẩy nhánh cây
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
