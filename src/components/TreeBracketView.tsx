import React, { useMemo, useState } from "react";
import { GitBranch, ZoomIn, ZoomOut, Tv } from "lucide-react";
import { Account, AppState, MatchNode, Team, canDo } from "../types";
import { apiPost, getApiBase } from "../api";
import { FORMAT_META, getGameTheme } from "../theme";
import { GameScoreModal } from "./FormatCompetitionView";
import { useExternalLink } from "./ExternalLinkGuard";
import { TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  user: Account | null;
  obsMode?: boolean;
  forcedGroup?: string;
}

const CARD_W = 248;
const CARD_H = 88;
const COL_GAP = 72;

export const TreeBracketView = React.memo(function TreeBracketView({
  state,
  user,
  obsMode = false,
  forcedGroup,
}: Props) {
  const { openExternal } = useExternalLink();
  const theme = getGameTheme(state.config.discipline);
  const isVal = theme.id === "VALORANT";
  const format = (state.config.format || "DE").toUpperCase();
  const [group, setGroup] = useState<string>(state.led.activeBracketGroup || "A");
  const [zoom, setZoom] = useState<number>(obsMode ? 1 : 0.95);
  const [editing, setEditing] = useState<MatchNode | null>(null);

  const canOperate = canDo(user, "OPS_CORE");

  const teamMap = useMemo(() => {
    const map = new Map<string, Team>();
    for (const t of state.teams) map.set(t.id, t);
    return map;
  }, [state.teams]);

  const getTeam = (id?: string) => (id ? teamMap.get(id) : undefined);

  const activeGroup = forcedGroup
    ? forcedGroup
    : obsMode
    ? state.led.activeBracketGroup || "A"
    : group;
  const isPlayoffs = activeGroup === "PLAYOFFS";

  const { u1, u2, u3, l1, l2, l3, gfMatch } = useMemo(() => {
    const groupMatches = state.matches.filter((m) => m.group === activeGroup);
    const u1List = groupMatches
      .filter((m) => m.bracketSide === "UPPER" && m.round === 1)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    const u2List = groupMatches
      .filter((m) => m.bracketSide === "UPPER" && m.round === 2)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    const u3List = groupMatches.filter((m) => m.bracketSide === "UPPER" && m.round === 3);

    const l1List = groupMatches
      .filter((m) => m.bracketSide === "LOWER" && m.round === 1)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    const l2List = groupMatches
      .filter((m) => m.bracketSide === "LOWER" && m.round === 2)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    const l3List = groupMatches.filter((m) => m.bracketSide === "LOWER" && m.round === 3);
    const gf = groupMatches.find((m) => m.bracketSide === "GRAND_FINAL");
    return {
      u1: u1List,
      u2: u2List,
      u3: u3List,
      l1: l1List,
      l2: l2List,
      l3: l3List,
      gfMatch: gf,
    };
  }, [state.matches, activeGroup]);

  const isSingleElim = isPlayoffs
    ? l1.length === 0 && l2.length === 0 && l3.length === 0
    : format === "SE";

  // Dynamic compact coordinates for Top 4 vs Top 8 trees
  const hasU1 = u1.length > 0;
  const hasU2 = u2.length > 0;
  const hasU3OrGf = u3.length > 0 || Boolean(gfMatch);
  const u1Y = [24, 134, 244, 354];
  const u2Y = hasU1 ? [79, 299] : [36, 176];
  const u3Y = hasU1 ? [189] : hasU2 ? [106] : [36];
  const upperCanvasH = hasU1 ? 465 : hasU2 ? 300 : 140;
  const colShift = !hasU1 && hasU2 ? -1 : !hasU1 && !hasU2 ? -2 : 0;

  const l1Y = [24, 154];
  const l2Y = [24, 154];
  const l3Y = l1.length <= 1 && l2.length === 0 ? [24] : [89];
  const lowerCanvasH = l1.length <= 1 && l2.length === 0 ? 136 : 270;

  const colX = (col: number) => 20 + Math.max(0, col) * (CARD_W + COL_GAP);
  const upperColX = (col: number) => colX(col + colShift);
  const upperCanvasW = hasU1 ? 960 : hasU2 ? 640 : 320;
  const primaryStroke = state.customTheme?.enabled
    ? state.customTheme.obsAccentColor || state.customTheme.accentPrimary || theme.svgStroke
    : theme.svgStroke;
  const altStroke = state.customTheme?.enabled
    ? state.customTheme.accentSecondary || theme.svgStrokeAlt
    : theme.svgStrokeAlt;

  const openModal = (m: MatchNode) => {
    if (obsMode || !canOperate) return;
    setEditing(m);
  };

  const renderNode = (
    m: MatchNode | undefined,
    x: number,
    y: number,
    accent: "primary" | "lower" = "primary"
  ) => {
    if (!m) return null;
    const tA = getTeam(m.teamAId);
    const tB = getTeam(m.teamBId);
    const isLive = m.status === "LIVE";
    const isDone = m.status === "COMPLETED";
    const mapSummary =
      isVal && m.mapScores && m.mapScores.length > 0
        ? m.mapScores
            .filter((ms) => ms.scoreA > 0 || ms.scoreB > 0)
            .map((ms) => `${ms.scoreA}-${ms.scoreB}`)
            .join(" | ")
        : "";

    return (
      <div
        key={m.id}
        onClick={() => openModal(m)}
        style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
        className={`absolute rounded-2xl p-2.5 flex flex-col justify-between transition-colors duration-150 border shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] ${
          !obsMode && canOperate
            ? `cursor-pointer hover:-translate-y-0.5 ${theme.cardBorder}`
            : ""
        } ${
          isLive
            ? isVal
              ? "bg-[#2A0E16]/90 border-[#FF4655] shadow-[0_0_24px_-6px_rgba(255,70,85,0.55)]"
              : "bg-[#0D2754]/92 border-emerald-400 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]"
            : isDone
            ? isVal
              ? "bg-[#15131E]/90 border-[#FF4655]/45"
              : "bg-[#0C1D38]/90 border-sky-400/40"
            : accent === "lower"
            ? obsMode
              ? "bg-[#131A2C] border-amber-400/45 shadow-lg"
              : "bg-[#131A2C]/88 border-amber-400/30"
            : obsMode
            ? "bg-[#0B1930] border-sky-400/35 shadow-lg"
            : "bg-[#0B1930]/88 border-white/12"
        }`}
      >
        <div className="flex items-center justify-between text-[10px] font-mono">
          <span
            className={`truncate ${
              accent === "lower" ? "text-amber-300 font-bold" : `${theme.accentText} font-bold`
            }`}
          >
            {m.code} {mapSummary ? `· ${mapSummary}` : `· ${m.seatCode ?? "TBD"}`}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-md shrink-0 ${
              isLive
                ? "bg-emerald-400 text-slate-950 font-bold"
                : m.status === "PENDING_APPROVAL"
                ? "bg-amber-400 text-slate-950 font-bold"
                : obsMode
                ? "bg-slate-800 text-sky-200 border border-white/15 font-bold"
                : "bg-white/10 text-veloce-silver"
            }`}
          >
            {isLive ? "LIVE" : isDone ? "DONE" : `BO${m.bestOf}`}
          </span>
        </div>

        <div className="space-y-1">
          <div
            className={`flex items-center justify-between px-2 py-0.5 rounded-lg text-xs ${
              m.winnerId && m.winnerId === m.teamAId
                ? isVal
                  ? "bg-[#FF4655]/25 text-rose-100 font-bold"
                  : "bg-emerald-500/20 text-emerald-200 font-bold"
                : "bg-black/40 text-white"
            }`}
          >
            <span className="truncate">{tA ? `[${tA.shortTag}] ${tA.name}` : "Chờ đội..."}</span>
            <span className={`font-mono font-bold tabular-nums ml-2 ${theme.scoreText}`}>
              {m.scoreA}
            </span>
          </div>
          <div
            className={`flex items-center justify-between px-2 py-0.5 rounded-lg text-xs ${
              m.winnerId && m.winnerId === m.teamBId
                ? isVal
                  ? "bg-[#FF4655]/25 text-rose-100 font-bold"
                  : "bg-emerald-500/20 text-emerald-200 font-bold"
                : "bg-black/40 text-white"
            }`}
          >
            <span className="truncate">{tB ? `[${tB.shortTag}] ${tB.name}` : "Chờ đội..."}</span>
            <span className={`font-mono font-bold tabular-nums ml-2 ${theme.scoreText}`}>
              {m.scoreB}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const connectorPath = (x1: number, y1: number, x2: number, y2: number) => {
    const midX = (x1 + x2) / 2;
    return `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
  };

  const groups = Array.from(
    { length: Math.min(8, Math.max(1, state.config.groupCount)) },
    (_, i) => String.fromCharCode(65 + i)
  );

  return (
    <div className={obsMode ? "p-4" : "space-y-5"}>
      {!obsMode && (
        <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <TacticalOptic accent={theme.opticAccent} />

          <div className="relative space-y-1">
            <div
              className={`text-[11px] font-mono uppercase tracking-[0.2em] font-bold ${theme.accentText}`}
            >
              {theme.fullName} · {(FORMAT_META[format] || FORMAT_META.DE).short}
            </div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
              <GitBranch className={`w-6 h-6 ${theme.accentText}`} />
              {isSingleElim
                ? `Sơ đồ Loại trực tiếp (SE) — Bảng ${activeGroup}`
                : `Sơ đồ Nhánh Thắng / Nhánh Thua (DE) — Bảng ${activeGroup}`}
            </h1>
            <p className="text-xs text-veloce-silver">
              {isVal
                ? "Click vào trận để nhập tỉ số Round từng Map (vd: Ascent 13–9) & tự động đẩy nhánh VCT."
                : "Click vào trận để nhập tỉ số ván BO1/BO3/BO5 & tự động nối dây đẩy đội lên vòng sau."}
            </p>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            {!forcedGroup && (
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

            <div className="inline-flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver transition"
                title="Thu nhỏ"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono px-1.5 text-[var(--accent-secondary)] tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver transition"
                title="Phóng to"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                apiPost("/api/led", { ...state.led, activeBracketGroup: activeGroup })
              }
              className="tactical-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
              title="Đẩy nhánh này lên OBS & Màn hình LED"
            >
              <Tv className="w-4 h-4" />{" "}
              {isPlayoffs ? "Chiếu Playoffs lên OBS/LED" : `Chiếu Bảng ${activeGroup} lên OBS/LED`}
            </button>

            <button
              type="button"
              onClick={() =>
                openExternal(`${getApiBase()}/obs/bracket`, "OBS Nhánh đấu Cây (Nền trong suốt)")
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white border border-white/12 transition"
            >
              Mở link OBS
            </button>
          </div>
        </section>
      )}

      {/* UPPER BRACKET SVG TREE */}
      <div className={`${obsMode ? "" : "hud-card rounded-3xl p-5"} overflow-x-auto`}>
        <div
          className={`font-display text-sm font-bold tracking-[0.16em] uppercase ${theme.accentText} mb-2`}
        >
          {isSingleElim
            ? `NHÁNH LOẠI TRỰC TIẾP (${theme.shortName}) — ${isPlayoffs ? "PLAYOFFS" : `BẢNG ${activeGroup}`}`
            : `NHÁNH THẮNG (UPPER BRACKET · ${theme.shortName}) — ${isPlayoffs ? "PLAYOFFS" : `BẢNG ${activeGroup}`}`}
        </div>
        <div
          style={{
            width: upperCanvasW * zoom,
            height: upperCanvasH * zoom,
          }}
        >
          <div
            style={{
              width: upperCanvasW,
              height: upperCanvasH,
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
            }}
            className="relative"
          >
            {/* SVG Connector Lines */}
            <svg width={upperCanvasW} height={upperCanvasH} className="absolute inset-0 pointer-events-none">
              {u1.length > 0 &&
                u2.length > 0 &&
                u1.slice(0, 2).map((_, i) => (
                  <path
                    key={`u12-a-${i}`}
                    d={connectorPath(
                      upperColX(0) + CARD_W,
                      u1Y[i] + CARD_H / 2,
                      upperColX(1),
                      u2Y[0] + CARD_H / 2
                    )}
                    fill="none"
                    stroke={primaryStroke}
                    strokeOpacity="0.65"
                    strokeWidth="2.5"
                  />
                ))}
              {u1.length > 2 &&
                u2.length > 1 &&
                [2, 3].slice(0, u1.length - 2).map((i) => (
                  <path
                    key={`u12-b-${i}`}
                    d={connectorPath(
                      upperColX(0) + CARD_W,
                      u1Y[i] + CARD_H / 2,
                      upperColX(1),
                      u2Y[1] + CARD_H / 2
                    )}
                    fill="none"
                    stroke={primaryStroke}
                    strokeOpacity="0.65"
                    strokeWidth="2.5"
                  />
                ))}
              {u2.length > 0 &&
                hasU3OrGf &&
                u2.map((_, i) => (
                  <path
                    key={`u23-${i}`}
                    d={connectorPath(
                      upperColX(1) + CARD_W,
                      (u2Y[i] ?? 36 + i * 140) + CARD_H / 2,
                      upperColX(2),
                      u3Y[0] + CARD_H / 2
                    )}
                    fill="none"
                    stroke={altStroke}
                    strokeOpacity="0.85"
                    strokeWidth="2.5"
                  />
                ))}
            </svg>

            {u1.map((m, i) => renderNode(m, upperColX(0), u1Y[i] ?? 24 + i * 110, "primary"))}
            {u2.map((m, i) => renderNode(m, upperColX(1), u2Y[i] ?? 36 + i * 140, "primary"))}
            {u3.length > 0
              ? u3.map((m) => renderNode(m, upperColX(2), u3Y[0], "primary"))
              : gfMatch && renderNode(gfMatch, upperColX(2), u3Y[0], "primary")}
          </div>
        </div>
      </div>

      {/* LOWER BRACKET SVG TREE (Only in DE when Lower matches exist) */}
      {!obsMode && !isSingleElim && (l1.length > 0 || l2.length > 0 || l3.length > 0) && (
        <div className="hud-card rounded-3xl p-5 overflow-x-auto">
          <div className="font-display text-sm font-bold tracking-[0.16em] uppercase text-amber-300 mb-2">
            NHÁNH THUA (LOWER BRACKET) — {isPlayoffs ? "PLAYOFFS" : `BẢNG ${activeGroup}`}
          </div>
          <div style={{ width: (l2.length > 0 ? 960 : 640) * zoom, height: lowerCanvasH * zoom }}>
            <div
              style={{
                width: l2.length > 0 ? 960 : 640,
                height: lowerCanvasH,
                transform: `scale(${zoom})`,
                transformOrigin: "top left",
              }}
              className="relative"
            >
              <svg width={l2.length > 0 ? 960 : 640} height={lowerCanvasH} className="absolute inset-0 pointer-events-none">
                {l2.length > 0 ? (
                  <>
                    {l1.map((_, i) => (
                      <path
                        key={`l12-${i}`}
                        d={connectorPath(
                          colX(0) + CARD_W,
                          l1Y[i] + CARD_H / 2,
                          colX(1),
                          l2Y[i] + CARD_H / 2
                        )}
                        fill="none"
                        stroke="#F59E0B"
                        strokeOpacity="0.55"
                        strokeWidth="2.5"
                      />
                    ))}
                    {l2.map((_, i) => (
                      <path
                        key={`l23-${i}`}
                        d={connectorPath(
                          colX(1) + CARD_W,
                          l2Y[i] + CARD_H / 2,
                          colX(2),
                          l3Y[0] + CARD_H / 2
                        )}
                        fill="none"
                        stroke="#F59E0B"
                        strokeOpacity="0.8"
                        strokeWidth="2.5"
                      />
                    ))}
                  </>
                ) : (
                  l1.length > 0 &&
                  l3.length > 0 && (
                    <path
                      d={connectorPath(
                        colX(0) + CARD_W,
                        l1Y[0] + CARD_H / 2,
                        colX(1),
                        l3Y[0] + CARD_H / 2
                      )}
                      fill="none"
                      stroke="#F59E0B"
                      strokeOpacity="0.8"
                      strokeWidth="2.5"
                    />
                  )
                )}
              </svg>

              {l1.map((m, i) => renderNode(m, colX(0), l1Y[i], "lower"))}
              {l2.map((m, i) => renderNode(m, colX(1), l2Y[i], "lower"))}
              {l3.map((m) => renderNode(m, colX(l2.length > 0 ? 2 : 1), l3Y[0], "lower"))}
            </div>
          </div>
        </div>
      )}

      {/* GRAND FINAL CHAMPIONSHIP CARD (DE / Page Playoff DE) */}
      {!obsMode && gfMatch && u3.length > 0 && (
        <div className="hud-card-active rounded-3xl p-5 border-amber-400/50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-display text-sm font-bold tracking-[0.16em] uppercase text-amber-300">
              ★ CHUNG KẾT TỔNG (GRAND FINAL · BO{gfMatch.bestOf})
            </div>
            <span className="text-[11px] font-mono text-veloce-muted">
              Bấm vào thẻ trận đấu để nhập tỉ số &amp; tìm Nhà Vô Địch
            </span>
          </div>
          <div className="relative h-[106px]">
            {renderNode(gfMatch, 0, 8, "primary")}
          </div>
        </div>
      )}

      {/* Game-Specific Match Score Editor Modal */}
      {editing && (
        <GameScoreModal
          match={editing}
          state={state}
          user={user}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
});
