import React, { useEffect, useMemo, useState } from "react";
import { Radio, Trophy, Shuffle } from "lucide-react";
import { AppState, Team } from "../types";
import { getGameTheme } from "../theme";
import { FormatCompetitionView } from "./FormatCompetitionView";
import { TftLobbyView } from "./TftLobbyView";
import { LiveStatusPill, TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  mode: "OBS_BRACKET" | "OBS_STANDINGS" | "OBS_SCOREBOARD" | "OBS_NEXT" | "LED" | "LIVE_DRAW";
}

export function BroadcastViews({ state, mode }: Props) {
  const [clock, setClock] = useState("");
  const [slide, setSlide] = useState(state.led.activeSlide);
  const theme = getGameTheme(state.config.discipline);
  const isVal = theme.id === "VALORANT";
  const isTft = theme.id === "TFT";

  useEffect(() => {
    if (mode.startsWith("OBS_")) {
      document.body.classList.add("obs-transparent");
    }
    return () => document.body.classList.remove("obs-transparent");
  }, [mode]);

  useEffect(() => {
    setSlide(state.led.activeSlide);
  }, [state.led.activeSlide]);

  useEffect(() => {
    const tick = () =>
      setClock(
        new Date().toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  const ct = state.customTheme;
  const brandLogo = ct?.logoUrl?.trim() || "/pec-logo.png";
  const obsAccent = ct?.enabled ? ct.obsAccentColor?.trim() || ct.accentPrimary : "";
  const ledBgInline: React.CSSProperties = (() => {
    if (!ct) return {};
    if (ct.ledBgStyle === "SOLID_DARK") {
      return { backgroundColor: ct.bgAbyss || "#050B16", backgroundImage: "none" };
    }
    if (ct.ledBgStyle === "WALLPAPER" && ct.wallpaperUrl) {
      return {
        backgroundColor: ct.bgAbyss || "#050B16",
        backgroundImage: `linear-gradient(rgba(5,11,22,0.68), rgba(5,11,22,0.82)), url("${ct.wallpaperUrl.replace(/["\\]/g, "")}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      };
    }
    if (ct.ledBgStyle === "GRADIENT_STAGE") {
      const glow = obsAccent || theme.svgStroke;
      return {
        backgroundColor: ct.bgAbyss || "#050B16",
        backgroundImage: `radial-gradient(ellipse 75% 55% at 50% -10%, ${glow}44, transparent 65%), linear-gradient(180deg, ${ct.bgCard || "#0C1A33"} 0%, ${ct.bgAbyss || "#050B16"} 100%)`,
      };
    }
    return {};
  })();

  const teamMap = useMemo(() => {
    const map = new Map<string, Team>();
    for (const t of state.teams) map.set(t.id, t);
    return map;
  }, [state.teams]);

  const getTeam = (id?: string) => (id ? teamMap.get(id) : undefined);

  // 1. OBS TRANSPARENT BRACKET / FORMAT OVERLAY (Adaptive by Game & Format)
  if (mode === "OBS_BRACKET") {
    return (
      <div className="min-h-screen p-6 bg-transparent">
        <div
          className={`hud-card-active inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl border ${theme.accentBorder} mb-4 overflow-hidden`}
          style={obsAccent ? { borderColor: obsAccent } : undefined}
        >
          <img
            src={brandLogo}
            alt="Logo"
            className="w-7 h-7 rounded-lg border border-white/15 object-cover bg-black/40"
          />
          <span
            className={`font-display font-bold text-lg tracking-wide ${theme.scoreText}`}
            style={obsAccent ? { color: obsAccent } : undefined}
          >
            {state.config.name} · {theme.shortName} ·{" "}
            {state.led.activeBracketGroup === "PLAYOFFS"
              ? "PLAYOFFS"
              : `BẢNG ${state.led.activeBracketGroup}`}
          </span>
        </div>
        {isTft ? (
          <TftLobbyView state={state} user={null} obsMode />
        ) : (
          <FormatCompetitionView state={state} user={null} obsMode />
        )}
      </div>
    );
  }

  // 1B. OBS TRANSPARENT STANDINGS TABLE OVERLAY (RR / SWISS / TFT)
  if (mode === "OBS_STANDINGS") {
    return (
      <div className="min-h-screen p-6 bg-transparent">
        {isTft ? (
          <TftLobbyView state={state} user={null} obsMode />
        ) : (
          <div className="max-w-4xl mx-auto">
            <FormatCompetitionView state={state} user={null} obsMode standingsOnly />
          </div>
        )}
      </div>
    );
  }

  // 2. OBS TRANSPARENT IN-GAME SCOREBOARD HUD (Custom per Game!)
  if (mode === "OBS_SCOREBOARD") {
    if (isTft) {
      return (
        <div className="min-h-screen p-4 flex items-start justify-center bg-transparent">
          <div className="hud-card-active flex items-center gap-3 px-5 py-2.5 rounded-2xl border-amber-400/55 overflow-hidden">
            <img
              src={brandLogo}
              alt="Logo"
              className="w-7 h-7 rounded-lg border border-white/15 object-cover bg-black/40"
            />
            <span className="font-mono text-xs font-bold text-amber-300 uppercase tracking-wider">
              TFT VÁN {state.tft.currentRound}
            </span>
            <div className="flex items-center gap-2">
              {state.tft.players.slice(0, 4).map((p, idx) => (
                <div
                  key={p.id}
                  className={`px-3 py-1 rounded-xl border text-xs font-mono tabular-nums ${
                    p.checkmateEligible
                      ? "bg-rose-500/25 border-rose-400 text-white font-bold"
                      : "bg-black/35 border-white/10 text-veloce-frost"
                  }`}
                >
                  <span className="text-amber-300 font-bold mr-1">#{idx + 1}</span>
                  {p.riotId.split("#")[0]}{" "}
                  <strong className="text-amber-300 ml-1">{p.totalPoints}đ</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    const m =
      state.matches.find((x) => x.id === state.led.activeObsMatchId) ||
      state.matches.find((x) => x.status === "LIVE") ||
      state.matches[0];
    const tA = getTeam(m?.teamAId);
    const tB = getTeam(m?.teamBId);
    const winTarget = Math.ceil((m?.bestOf ?? 3) / 2);

    // VALORANT VCT Tactical Scoreboard HUD (Series + Map Rounds)
    if (isVal) {
      return (
        <div className="min-h-screen p-6 flex flex-col items-center gap-2.5 bg-transparent">
          <div className="hud-card-active flex items-center rounded-2xl overflow-hidden border-[#FF4655]/65">
            <div className="px-6 py-3 bg-gradient-to-r from-[#FF4655]/30 to-transparent min-w-[230px] max-w-[300px] text-right">
              <div className="text-[10px] font-mono text-rose-300 tracking-[0.2em]">
                ATTACK · TEAM A
              </div>
              <div className="font-display text-2xl font-bold text-white uppercase tracking-wide truncate">
                {tA ? tA.shortTag : "TEAM A"}
              </div>
              <div className="text-[11px] font-mono text-veloce-silver truncate">{tA?.name}</div>
            </div>

            <div className="px-6 py-2.5 bg-black/60 flex items-center gap-5 border-x border-[#FF4655]/40">
              <span className="font-display text-4xl font-bold text-[#FF4655] tabular-nums">
                {m?.scoreA ?? 0}
              </span>
              <div className="text-center">
                <div className="text-[10px] font-mono text-white font-bold tracking-widest">
                  BO{m?.bestOf ?? 3}
                </div>
                <div className="text-[10px] font-mono text-rose-300">{m?.code}</div>
              </div>
              <span className="font-display text-4xl font-bold text-sky-300 tabular-nums">
                {m?.scoreB ?? 0}
              </span>
            </div>

            <div className="px-6 py-3 bg-gradient-to-l from-sky-500/25 to-transparent min-w-[230px] max-w-[300px] text-left">
              <div className="text-[10px] font-mono text-sky-300 tracking-[0.2em]">
                DEFENSE · TEAM B
              </div>
              <div className="font-display text-2xl font-bold text-white uppercase tracking-wide truncate">
                {tB ? tB.shortTag : "TEAM B"}
              </div>
              <div className="text-[11px] font-mono text-veloce-silver truncate">{tB?.name}</div>
            </div>
          </div>

          {m?.mapScores && m.mapScores.length > 0 && (
            <div className="flex items-center gap-2">
              {m.mapScores.map((ms, idx) => (
                <div
                  key={idx}
                  className="hud-card px-3.5 py-1 rounded-xl border-[#FF4655]/40 text-xs font-mono text-white flex items-center gap-2 tabular-nums"
                >
                  <span className="text-rose-300 font-bold uppercase">{ms.mapName}</span>
                  <span className="font-bold text-amber-300">
                    {ms.scoreA} – {ms.scoreB}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // LIÊN QUÂN MOBILE APL/ĐTDV Blue vs Red HUD with BO Pips
    return (
      <div className="min-h-screen p-6 flex items-start justify-center bg-transparent">
        <div className="hud-card-active flex items-center rounded-2xl overflow-hidden border-veloce-cyan/60">
          <div className="px-6 py-3 bg-gradient-to-r from-sky-500/30 to-transparent min-w-[240px] max-w-[320px] text-right">
            <div className="font-display text-2xl font-bold text-white tracking-wide truncate">
              {tA ? tA.shortTag : "TEAM A"}
            </div>
            {tA?.name && (
              <div className="text-[11px] font-mono text-veloce-silver truncate">{tA.name}</div>
            )}
            <div className="flex items-center justify-end gap-1.5 mt-1">
              {Array.from({ length: winTarget }).map((_, i) => (
                <span
                  key={i}
                  className={`w-2.5 h-2.5 rounded-full ${
                    i < (m?.scoreA ?? 0)
                      ? "bg-veloce-cyan shadow-[0_0_10px_#1E96FC]"
                      : "bg-white/15"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="px-5 py-2.5 bg-black/55 flex items-center gap-4 border-x border-veloce-cyan/35">
            <span className="font-display text-4xl font-bold text-veloce-cyan tabular-nums">
              {m?.scoreA ?? 0}
            </span>
            <div className="text-center">
              <div className="text-[10px] font-mono text-amber-300 font-bold">
                BO{m?.bestOf ?? 3}
              </div>
              <div className="text-[10px] font-mono text-veloce-muted">{m?.code}</div>
            </div>
            <span className="font-display text-4xl font-bold text-amber-400 tabular-nums">
              {m?.scoreB ?? 0}
            </span>
          </div>

          <div className="px-6 py-3 bg-gradient-to-l from-rose-500/28 to-transparent min-w-[240px] max-w-[320px] text-left">
            <div className="font-display text-2xl font-bold text-white tracking-wide truncate">
              {tB ? tB.shortTag : "TEAM B"}
            </div>
            {tB?.name && (
              <div className="text-[11px] font-mono text-veloce-silver truncate">{tB.name}</div>
            )}
            <div className="flex items-center justify-start gap-1.5 mt-1">
              {Array.from({ length: winTarget }).map((_, i) => (
                <span
                  key={i}
                  className={`w-2.5 h-2.5 rounded-full ${
                    i < (m?.scoreB ?? 0)
                      ? "bg-amber-400 shadow-[0_0_10px_#F59E0B]"
                      : "bg-white/15"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. OBS NEXT MATCH OVERLAY
  if (mode === "OBS_NEXT") {
    const nextMatch =
      state.matches.find((x) => x.status === "SCHEDULED" && x.teamAId && x.teamBId) ||
      state.matches[0];
    const tA = getTeam(nextMatch?.teamAId);
    const tB = getTeam(nextMatch?.teamBId);
    return (
      <div className="min-h-screen p-8 flex items-center justify-center bg-transparent">
        <div className="hud-card-active rounded-3xl p-8 max-w-2xl w-full text-center space-y-5 overflow-hidden">
          <TacticalOptic accent={theme.opticAccent} />
          <div className="relative text-xs font-mono font-bold tracking-[0.28em] text-[var(--accent-secondary)] uppercase">
            TRẬN ĐẤU TIẾP THEO · {nextMatch?.scheduledTime || "SẮP DIỄN RA"}
            {nextMatch?.seatCode ? ` · BÀN ${nextMatch.seatCode}` : ""}
          </div>
          <div className="relative flex items-center justify-center gap-6 font-display text-4xl sm:text-5xl font-bold tracking-wide">
            <span className="text-white">{tA?.shortTag ?? "TBD"}</span>
            <span className="px-3 py-1 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xl font-mono">
              VS
            </span>
            <span className="text-white">{tB?.shortTag ?? "TBD"}</span>
          </div>
          <div className="relative text-sm text-veloce-silver">
            {tA?.name} đối đầu {tB?.name} · {nextMatch?.roundLabel} (BO{nextMatch?.bestOf})
          </div>
        </div>
      </div>
    );
  }

  // 4. LIVE DRAW STAGE SCREEN
  if (mode === "LIVE_DRAW") {
    const groups = Array.from({ length: Math.min(8, state.config.groupCount) }, (_, i) =>
      String.fromCharCode(65 + i)
    );
    return (
      <div
        data-discipline={state.config.discipline}
        className="min-h-screen p-6 sm:p-8 text-white flex flex-col justify-between gap-5"
      >
        <header className="hud-card-active rounded-3xl px-6 py-4 flex items-center justify-between gap-4 overflow-hidden">
          <TacticalOptic accent={theme.opticAccent} />
          <div className="relative flex items-center gap-4">
            <img
              src={brandLogo}
              alt="Logo"
              className="w-12 h-12 rounded-2xl border border-white/15 shadow-glow object-cover bg-black/40"
            />
            <div>
              <div className="text-xs font-mono font-bold tracking-[0.24em] text-[var(--accent-secondary)] uppercase">
                LIVE RANDOM DRAW · CHỐNG ĐỤNG CÙNG KHOA
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
                BỐC THĂM CHIA BẢNG — <span className="text-amber-300">{state.config.name}</span>
              </h1>
            </div>
          </div>
          <div className="relative">
            <LiveStatusPill
              tone="amber"
              pulse
              icon={<Shuffle className="w-4 h-4 text-amber-300" />}
              value="LIVE DRAW"
              className="px-4 py-1.5 text-xs"
            />
          </div>
        </header>

        {state.liveDraw.lastDrawnTeam && (
          <div className="hud-card-active rounded-3xl p-5 text-center overflow-hidden">
            <TacticalOptic accent="rgba(245, 158, 11, 0.25)" />
            <div className="relative text-xs font-mono tracking-[0.22em] text-veloce-cyan uppercase">
              KẾT QUẢ BỐC THĂM MỚI NHẤT
            </div>
            <div className="relative font-display text-3xl sm:text-4xl font-bold text-white mt-1.5">
              {state.liveDraw.lastDrawnTeam} →{" "}
              <span className="text-amber-300">BẢNG {state.liveDraw.lastDrawnGroup}</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 flex-1">
          {groups.map((g) => (
            <div
              key={g}
              className="hud-card rounded-3xl p-4 border-t-2 border-t-[var(--accent-primary)] space-y-2.5"
            >
              <div className="font-display text-2xl font-bold text-[var(--accent-secondary)] tracking-wide">
                BẢNG {g}
              </div>
              <div className="space-y-1.5">
                {state.teams
                  .filter((t) => t.group === g)
                  .map((t, i) => (
                    <div
                      key={t.id}
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.07] text-sm font-semibold"
                    >
                      <span className="font-mono text-amber-300 mr-2 tabular-nums">#{i + 1}</span>[
                      {t.shortTag}] {t.name}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 5. STAGE LED 16:9 FULLSCREEN (Themed per Game & Adaptive by Format)
  return (
    <div
      data-discipline={state.config.discipline}
      style={ledBgInline}
      className="h-screen flex flex-col justify-between text-white p-6 select-none overflow-hidden gap-4"
    >
      <header
        className="hud-card-active shrink-0 rounded-3xl px-6 py-4 flex items-center justify-between gap-4 overflow-hidden"
        style={obsAccent ? { borderColor: obsAccent } : undefined}
      >
        <TacticalOptic accent={theme.opticAccent} />
        <div className="relative flex items-center gap-4">
          <img
            src={brandLogo}
            alt="Logo"
            className="w-12 h-12 rounded-2xl border border-white/15 shadow-glow-strong object-cover bg-black/40"
          />
          <div>
            <div
              className={`text-xs font-mono font-bold tracking-[0.24em] uppercase ${theme.accentText}`}
              style={obsAccent ? { color: obsAccent } : undefined}
            >
              {ct?.bannerTagline?.trim() ||
                `${state.config.clubName} · ${theme.shortName} · STAGE LED REALTIME`}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
              {state.config.name}
            </h1>
          </div>
        </div>
        <div className="relative">
          <LiveStatusPill
            tone="emerald"
            pulse
            icon={<Radio className="w-4 h-4 text-emerald-300" />}
            value={`LIVE · ${clock}`}
            className="px-4 py-1.5 text-sm"
          />
        </div>
      </header>

      <main className="flex-1 min-h-0 flex flex-col justify-start overflow-y-auto overflow-x-hidden py-1">
        {slide === "MVP" ? (
          <div className="max-w-4xl mx-auto w-full space-y-3.5 my-auto">
            <h2 className="font-display text-3xl font-bold text-amber-300 flex items-center gap-3">
              <Trophy className="w-8 h-8 text-amber-400" /> BẢNG XẾP HẠNG MVP
            </h2>
            {state.mvpCandidates.map((m, i) => (
              <div
                key={m.ign}
                className="hud-card p-5 rounded-3xl flex items-center justify-between"
              >
                <div className="flex items-center gap-4">
                  <span className="w-12 h-12 rounded-2xl bg-amber-400 text-slate-950 font-display text-2xl font-bold flex items-center justify-center tabular-nums">
                    #{i + 1}
                  </span>
                  <div>
                    <div className="font-display text-2xl font-bold text-white">{m.ign}</div>
                    <div className="text-sm text-veloce-silver">
                      [{m.teamTag}] {m.teamName} · KDA {m.kda}
                    </div>
                  </div>
                </div>
                <div className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                  {m.mvpCount} MVP
                </div>
              </div>
            ))}
          </div>
        ) : isTft ? (
          <div className="w-full flex items-start justify-center">
            <div className="w-full origin-top scale-[0.94] 2xl:scale-100">
              <TftLobbyView state={state} user={null} obsMode />
            </div>
          </div>
        ) : (
          <div className="w-full flex items-start justify-center">
            <div className="w-full origin-top">
              <FormatCompetitionView
                state={state}
                user={null}
                obsMode
                standingsOnly={
                  state.led.activeBracketGroup !== "PLAYOFFS" &&
                  ["RR", "ROUND_ROBIN", "RR_TO_SE", "RR_TO_DE", "BOUNTY_RR", "SWISS", "SWISS_TO_DE"].includes(
                    (state.config.format || "").toUpperCase()
                  )
                }
              />
            </div>
          </div>
        )}
      </main>

      <footer
        className={`shrink-0 rounded-2xl px-6 py-3 overflow-hidden border backdrop-blur-md ${
          state.led.tickerUrgent
            ? "bg-rose-600/90 border-rose-300 text-white shadow-[0_0_24px_rgba(244,63,94,0.45)]"
            : "hud-card border-[var(--accent-border)] text-veloce-frost"
        }`}
      >
        <div className="animate-marquee font-display text-lg font-bold tracking-wide">
          {state.led.tickerMessage}
        </div>
      </footer>
    </div>
  );
}
