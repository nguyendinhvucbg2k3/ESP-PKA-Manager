import React, { useEffect, useState } from "react";
import { Radio, Trophy, Shuffle } from "lucide-react";
import { AppState } from "../types";
import { TreeBracketView } from "./TreeBracketView";

interface Props {
  state: AppState;
  mode: "OBS_BRACKET" | "OBS_SCOREBOARD" | "OBS_NEXT" | "LED" | "LIVE_DRAW";
}

export function BroadcastViews({ state, mode }: Props) {
  const [clock, setClock] = useState("");
  const [slide, setSlide] = useState(state.led.activeSlide);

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
      setClock(new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  const getTeam = (id?: string) => state.teams.find((t) => t.id === id);

  // 1. OBS TRANSPARENT TREE BRACKET OVERLAY
  if (mode === "OBS_BRACKET") {
    return (
      <div className="min-h-screen p-6 bg-transparent">
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[#060D1A]/90 border border-veloce-cyan/50 mb-4">
          <img src="/pec-logo.png" alt="PEC" className="w-7 h-7" />
          <span className="font-display font-bold text-lg text-amber-400">
            {state.config.name} · NHÁNH ĐẤU BẢNG {state.led.activeBracketGroup}
          </span>
        </div>
        <TreeBracketView state={state} user={null} obsMode />
      </div>
    );
  }

  // 2. OBS TRANSPARENT IN-GAME SCOREBOARD HUD
  if (mode === "OBS_SCOREBOARD") {
    const m =
      state.matches.find((x) => x.id === state.led.activeObsMatchId) ||
      state.matches.find((x) => x.status === "LIVE") ||
      state.matches[0];
    const tA = getTeam(m?.teamAId);
    const tB = getTeam(m?.teamBId);

    return (
      <div className="min-h-screen p-6 flex items-start justify-center bg-transparent">
        <div className="flex items-center rounded-2xl overflow-hidden bg-[#060D1A]/92 border-2 border-veloce-cyan/60 shadow-glow-strong">
          <div className="px-6 py-3 bg-gradient-to-r from-veloce-blue/40 to-transparent min-w-[230px] text-right">
            <div className="font-display text-2xl font-bold text-white">
              {tA ? tA.shortTag : "TEAM A"}
            </div>
            <div className="text-[11px] font-mono text-veloce-silver truncate">{tA?.name}</div>
          </div>

          <div className="px-5 py-2.5 bg-veloce-abyss flex items-center gap-4 border-x border-veloce-cyan/40">
            <span className="font-display text-4xl font-bold text-veloce-cyan">{m?.scoreA ?? 0}</span>
            <div className="text-center">
              <div className="text-[10px] font-mono text-amber-300 font-bold">
                BO{m?.bestOf ?? 3}
              </div>
              <div className="text-[10px] font-mono text-veloce-muted">{m?.code}</div>
            </div>
            <span className="font-display text-4xl font-bold text-amber-400">{m?.scoreB ?? 0}</span>
          </div>

          <div className="px-6 py-3 bg-gradient-to-l from-amber-500/25 to-transparent min-w-[230px] text-left">
            <div className="font-display text-2xl font-bold text-white">
              {tB ? tB.shortTag : "TEAM B"}
            </div>
            <div className="text-[11px] font-mono text-veloce-silver truncate">{tB?.name}</div>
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
        <div className="hud-card-active rounded-3xl p-8 max-w-2xl w-full text-center space-y-5">
          <div className="text-xs font-mono tracking-[0.3em] text-veloce-cyan uppercase">
            TRẬN ĐẤU TIẾP THEO · {nextMatch?.scheduledTime} · BÀN {nextMatch?.seatCode}
          </div>
          <div className="flex items-center justify-center gap-6 font-display text-4xl font-bold">
            <span className="text-white">{tA?.shortTag ?? "TBD"}</span>
            <span className="text-amber-400 text-2xl">VS</span>
            <span className="text-white">{tB?.shortTag ?? "TBD"}</span>
          </div>
          <div className="text-sm text-veloce-silver">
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
      <div className="min-h-screen p-8 bg-[#050B16] text-white flex flex-col justify-between">
        <header className="flex items-center justify-between border-b border-veloce-cyan/40 pb-4">
          <div className="flex items-center gap-4">
            <img src="/pec-logo.png" alt="PEC" className="w-12 h-12" />
            <div>
              <div className="text-xs font-mono tracking-[0.25em] text-veloce-cyan uppercase">
                LIVE RANDOM DRAW · CHỐNG ĐỤNG CÙNG KHOA
              </div>
              <h1 className="font-display text-4xl font-bold text-amber-400">
                BỐC THĂM CHIA BẢNG — {state.config.name}
              </h1>
            </div>
          </div>
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-400 text-amber-300 font-mono font-bold">
            <Shuffle className="w-4 h-4" /> LIVE DRAW
          </span>
        </header>

        {state.liveDraw.lastDrawnTeam && (
          <div className="my-5 p-5 rounded-2xl bg-veloce-blue/25 border border-veloce-cyan text-center">
            <div className="text-xs font-mono text-veloce-cyan uppercase">KẾT QUẢ BỐC THĂM MỚI NHẤT</div>
            <div className="font-display text-3xl font-bold text-white mt-1">
              {state.liveDraw.lastDrawnTeam} →{" "}
              <span className="text-amber-400">BẢNG {state.liveDraw.lastDrawnGroup}</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 flex-1">
          {groups.map((g) => (
            <div key={g} className="hud-card rounded-2xl p-4 border-t-4 border-t-veloce-cyan space-y-2">
              <div className="font-display text-2xl font-bold text-veloce-cyan">BẢNG {g}</div>
              {state.teams
                .filter((t) => t.group === g)
                .map((t, i) => (
                  <div key={t.id} className="px-3 py-2 rounded-xl bg-veloce-abyss/80 text-sm font-semibold">
                    <span className="font-mono text-amber-300 mr-2">#{i + 1}</span>
                    [{t.shortTag}] {t.name}
                  </div>
                ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 5. STAGE LED 16:9 FULLSCREEN
  return (
    <div className="h-screen flex flex-col justify-between bg-[#050B16] text-white p-6 select-none overflow-hidden">
      <header className="shrink-0 flex items-center justify-between border-b border-veloce-cyan/30 pb-4">
        <div className="flex items-center gap-4">
          <img src="/pec-logo.png" alt="PEC" className="w-12 h-12 rounded-2xl shadow-glow-strong" />
          <div>
            <div className="text-xs font-mono tracking-[0.25em] text-veloce-cyan uppercase">
              {state.config.clubName} · STAGE LED REALTIME
            </div>
            <h1 className="font-display text-4xl font-bold text-amber-400">{state.config.name}</h1>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-mono text-sm font-bold">
          <Radio className="w-4 h-4 animate-pulse" /> LIVE · {clock}
        </div>
      </header>

      <main className="flex-1 min-h-0 py-4 flex flex-col justify-center overflow-hidden">
        {slide === "MVP" ? (
          <div className="max-w-4xl mx-auto w-full space-y-4">
            <h2 className="font-display text-3xl font-bold text-amber-400 flex items-center gap-3">
              <Trophy className="w-8 h-8" /> BẢNG XẾP HẠNG MVP
            </h2>
            {state.mvpCandidates.map((m, i) => (
              <div key={m.ign} className="p-5 rounded-2xl bg-veloce-card border border-veloce-cyan/30 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <span className="w-12 h-12 rounded-xl bg-amber-400 text-slate-950 font-display text-2xl font-bold flex items-center justify-center">
                    #{i + 1}
                  </span>
                  <div>
                    <div className="font-display text-2xl font-bold">{m.ign}</div>
                    <div className="text-sm text-veloce-silver">[{m.teamTag}] {m.teamName} · KDA {m.kda}</div>
                  </div>
                </div>
                <div className="font-mono text-2xl font-bold text-amber-300">{m.mvpCount} MVP</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-auto max-h-full">
            <TreeBracketView state={state} user={null} obsMode />
          </div>
        )}
      </main>

      <footer
        className={`shrink-0 rounded-2xl px-6 py-3 overflow-hidden border ${
          state.led.tickerUrgent
            ? "bg-rose-600/90 border-rose-300 text-white"
            : "bg-veloce-blue/25 border-veloce-cyan/50 text-veloce-frost"
        }`}
      >
        <div className="animate-marquee font-display text-lg font-bold">
          {state.led.tickerMessage}
        </div>
      </footer>
    </div>
  );
}
