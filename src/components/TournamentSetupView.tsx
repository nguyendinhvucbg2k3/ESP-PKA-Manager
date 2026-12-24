import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Sparkles,
  ShieldCheck,
  Layers,
  ArrowRight,
  Trophy,
  Flame,
  Crosshair,
  Crown,
  ListOrdered,
  Save,
} from "lucide-react";
import { Account, AppState, TournamentConfig, TournamentRulesetConfig, canDo } from "../types";
import { apiPost } from "../api";
import { getGameTheme } from "../theme";
import {
  FormatDefinition,
  SupportedDiscipline,
  TournamentPreset,
  getFormatDefinition,
  getFormatsForDiscipline,
  getPresetsForDiscipline,
  normalizeDiscipline,
} from "../engine/tournamentRules";
import { LiveStatusPill, SlidingDisciplineSwitch, TacticalOptic } from "./fragma/TacticalGlass";

interface Props {
  state: AppState;
  user: Account;
  onSavedJump?: () => void;
}

const DISCIPLINE_TABS = [
  { id: "LIEN_QUAN", label: "Liên Quân Mobile", accentClass: "bg-veloce-blue" },
  { id: "TFT", label: "Đấu Trường Chân Lý", accentClass: "bg-amber-500" },
  { id: "VALORANT", label: "VALORANT (VCT)", accentClass: "bg-[#FF4655]" },
] as const;

export function TournamentSetupView({ state, user, onSavedJump }: Props) {
  const canEdit = canDo(user, "SETUP_DRAW");

  const [cfg, setCfg] = useState<TournamentConfig>(() => {
    const disc = normalizeDiscipline(state.config.discipline);
    const fmt = getFormatDefinition(disc, state.config.format);
    return {
      ...state.config,
      discipline: disc,
      format: fmt.code,
      rulesetConfig: {
        ...fmt.defaultRuleset,
        ...(state.config.rulesetConfig || {}),
      },
    };
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [syncRosterMode, setSyncRosterMode] = useState<"SYNC_EXACT" | "ADOPT_ACTUAL" | "KEEP">("SYNC_EXACT");

  // Sync when server discipline/config changes externally
  useEffect(() => {
    const disc = normalizeDiscipline(state.config.discipline);
    const fmt = getFormatDefinition(disc, state.config.format);
    setCfg({
      ...state.config,
      discipline: disc,
      format: fmt.code,
      rulesetConfig: {
        ...fmt.defaultRuleset,
        ...(state.config.rulesetConfig || {}),
      },
    });
  }, [state.config.discipline, state.config.format, state.config.name]);

  const discipline = normalizeDiscipline(cfg.discipline);
  const theme = getGameTheme(discipline);
  const formats = useMemo(() => getFormatsForDiscipline(discipline), [discipline]);
  const presets = useMemo(() => getPresetsForDiscipline(discipline), [discipline]);
  const activeFormat: FormatDefinition = useMemo(
    () => getFormatDefinition(discipline, cfg.format),
    [discipline, cfg.format]
  );

  const ruleset: TournamentRulesetConfig = useMemo(
    () => ({
      ...activeFormat.defaultRuleset,
      ...(cfg.rulesetConfig || {}),
    }),
    [activeFormat, cfg.rulesetConfig]
  );

  const patchRuleset = (patch: Partial<TournamentRulesetConfig>) => {
    setCfg((prev) => ({
      ...prev,
      rulesetConfig: {
        ...activeFormat.defaultRuleset,
        ...(prev.rulesetConfig || {}),
        ...patch,
      },
    }));
  };

  const handleSelectDiscipline = (nextDisc: SupportedDiscipline) => {
    const nextFormats = getFormatsForDiscipline(nextDisc);
    const firstFmt = nextFormats[0];
    setCfg((prev) => ({
      ...prev,
      discipline: nextDisc,
      format: firstFmt.code,
      ...firstFmt.defaultPatch,
      rulesetConfig: { ...firstFmt.defaultRuleset },
    }));
    setSavedMsg(null);
  };

  const handleSelectFormat = (fmt: FormatDefinition) => {
    setCfg((prev) => ({
      ...prev,
      format: fmt.code,
      ...fmt.defaultPatch,
      rulesetConfig: { ...fmt.defaultRuleset },
    }));
    setSavedMsg(null);
  };

  const handleApplyPreset = (preset: TournamentPreset) => {
    setCfg((prev) => ({
      ...prev,
      discipline: preset.discipline,
      format: preset.format,
      ...preset.configPatch,
      rulesetConfig: { ...preset.ruleset },
    }));
    setSavedMsg(`Đã nạp nhanh bộ cấu hình chuẩn "${preset.label}". Bấm Lưu để áp dụng toàn hệ thống.`);
  };

  const actualRosterCount =
    discipline === "TFT" ? state.tft.players.length : state.teams.length;
  const rosterUnit = discipline === "TFT" ? "kỳ thủ" : "đội";
  const hasCountConflict = cfg.maxTeams !== actualRosterCount;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const payload = {
        ...cfg,
        rulesetConfig: {
          ...ruleset,
          tiebreakerChain: activeFormat.tiebreakerChain,
        },
        syncRosterMode: hasCountConflict ? syncRosterMode : "KEEP",
      };
      // If discipline changed relative to live state, switch discipline first so backend initializes TFT/Veto states cleanly
      if (state.config.discipline !== payload.discipline) {
        await apiPost("/api/tournament/switch-discipline", {
          discipline: payload.discipline,
        });
      }
      const res = await apiPost<{ ok: boolean; syncedCount?: number }>("/api/tournament/setup", payload);
      const finalCount = res?.syncedCount ?? cfg.maxTeams;
      setSavedMsg(
        `✓ Đã lưu thiết lập "${payload.name}" (${theme.shortName} · ${activeFormat.shortName} · ${finalCount} ${rosterUnit}) và đồng bộ hoàn toàn sang nhánh đấu, Lobby, BXH & OBS/LED!`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* HERO HEADER */}
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <TacticalOptic accent={theme.opticAccent} />

        <div className="relative space-y-1">
          <div
            className={`text-[11px] font-mono uppercase tracking-[0.2em] font-bold flex items-center gap-1.5 ${theme.accentText}`}
          >
            <Sliders className="w-3.5 h-3.5" /> TOURNAMENT SETUP STUDIO · DYNAMIC FORMAT ENGINE
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Thiết lập Giải đấu &amp; Thể thức Thi đấu
          </h1>
          <p className="text-xs text-veloce-silver max-w-2xl">
            Chọn bộ môn và thể thức chuẩn (2025–2026) — toàn bộ thông số đội hình, luật đặc trưng, chuỗi Tie-breaker và màn hình vận hành sẽ tự động thay đổi theo.
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2.5">
          <LiveStatusPill
            tone="accent"
            label="Đang chọn:"
            value={`${theme.shortName} · ${activeFormat.shortName}`}
          />
          <button
            type="submit"
            disabled={!canEdit || saving}
            className="tactical-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-45"
          >
            <Save className="w-4 h-4" />
            {saving ? "Đang lưu & đồng bộ..." : "Lưu Thiết lập & Áp dụng"}
          </button>
        </div>
      </section>

      {/* CONFLICT RESOLUTION PANEL (SETUP vs ACTUAL ROSTER FOR ALL 3 GAMES) */}
      {hasCountConflict && (
        <div className="p-4 rounded-2xl bg-amber-500/12 border border-amber-400/45 space-y-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-200">
                Phát hiện chênh lệch quy mô ({theme.shortName}): Thiết lập chọn {cfg.maxTeams} {rosterUnit}, nhưng danh sách vận hành đang có {actualRosterCount} {rosterUnit}!
              </div>
              <div className="text-[11px] text-amber-200/80 mt-0.5">
                Chọn phương án xử lý xung đột khi bấm <strong>Lưu Thiết lập &amp; Áp dụng</strong>:
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: "SYNC_EXACT",
                  badge: "KHUYÊN DÙNG",
                  title:
                    actualRosterCount > cfg.maxTeams
                      ? `Đồng bộ về đúng ${cfg.maxTeams} ${rosterUnit}`
                      : `Bổ sung Slot TBD đủ ${cfg.maxTeams} ${rosterUnit}`,
                  desc:
                    actualRosterCount > cfg.maxTeams
                      ? `Giữ Top ${cfg.maxTeams} ${rosterUnit} (ưu tiên đã Check-in & Seed cao), giải phóng ghế thừa và dựng lại nhánh/lobby chuẩn ${cfg.maxTeams}.`
                      : `Tự tạo thêm ${cfg.maxTeams - actualRosterCount} slot TBD để nhánh đấu / Lobby 8 người khớp chính xác ${cfg.maxTeams}.`,
                },
                {
                  id: "ADOPT_ACTUAL",
                  badge: "AN TOÀN DỮ LIỆU",
                  title: `Giữ nguyên ${actualRosterCount} ${rosterUnit} thực tế`,
                  desc: `Không thêm/xóa ${rosterUnit} nào. Tự động cập nhật Thiết lập thành ${actualRosterCount} ${rosterUnit} để 2 bên khớp 100%.`,
                },
                {
                  id: "KEEP",
                  badge: "CHỈNH TAY SAU",
                  title: "Chỉ lưu cấu hình, giữ nguyên danh sách",
                  desc: `Lưu cấu hình ${cfg.maxTeams} ${rosterUnit} và để BTC tự thêm/xóa thủ công trong mục Quản lý Đội tuyển.`,
                },
              ] as const
            ).map((opt) => {
              const selected = syncRosterMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSyncRosterMode(opt.id)}
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    selected
                      ? "bg-amber-400/20 border-amber-300 text-white"
                      : "bg-black/35 border-white/10 text-veloce-silver hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-mono font-bold text-amber-300">
                      {opt.badge}
                    </span>
                    {selected && <CheckCircle2 className="w-3.5 h-3.5 text-amber-300" />}
                  </div>
                  <div className="text-xs font-bold text-white">{opt.title}</div>
                  <p className="text-[11px] text-veloce-muted mt-1 leading-relaxed">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {savedMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200 font-semibold flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            {savedMsg}
          </span>
          {onSavedJump && (
            <button
              type="button"
              onClick={onSavedJump}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-400 text-slate-950 font-bold text-[11px]"
            >
              Mở màn hình Vận hành <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* MAIN 2-COLUMN STUDIO LAYOUT */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLS: DISCIPLINE -> PRESET -> FORMAT -> DYNAMIC PARAMETERS */}
        <div className="xl:col-span-8 space-y-5">
          {/* STEP 1: DISCIPLINE + OFFICIAL PRESETS */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="space-y-3">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-veloce-muted">
                  BƯỚC 1 · CHỌN BỘ MÔN &amp; PRESET CHUẨN 2025–2026
                </div>
                <h2 className="font-display text-lg font-bold text-white mt-0.5">
                  Bộ môn Esports &amp; Bộ cấu hình Mẫu 1-Click
                </h2>
              </div>
              <div className="w-full max-w-xl">
                <SlidingDisciplineSwitch
                  options={DISCIPLINE_TABS}
                  value={discipline}
                  onChange={handleSelectDiscipline}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {presets.map((p) => {
                const isSelected = ruleset.presetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleApplyPreset(p)}
                    className={`text-left p-3.5 rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 ${
                      isSelected
                        ? "bg-[var(--accent-soft)] border-[var(--accent-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "bg-black/35 border-white/[0.08] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/10 text-amber-300">
                        {p.tag}
                      </span>
                      <Sparkles
                        className={`w-3.5 h-3.5 ${
                          isSelected ? theme.accentText : "text-veloce-muted"
                        }`}
                      />
                    </div>
                    <div className="font-display text-sm font-bold text-white mt-2">
                      {p.label}
                    </div>
                    <div className="text-[11px] text-veloce-muted mt-1 leading-relaxed">
                      {p.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 2: DYNAMIC FORMAT SELECTOR CARDS */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div>
              <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-veloce-muted">
                BƯỚC 2 · CHỌN THỂ THỨC THI ĐẤU ({formats.length} THỂ THỨC CHUẨN {theme.shortName})
              </div>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                Thể thức Thi đấu (Tự động đổi toàn bộ thông số liên quan)
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {formats.map((fmt) => {
                const active = fmt.code === activeFormat.code;
                return (
                  <button
                    key={fmt.code}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleSelectFormat(fmt)}
                    className={`text-left p-4 rounded-2xl border transition-all duration-200 ${
                      active
                        ? "bg-[var(--accent-soft)] border-[var(--accent-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "bg-black/30 border-white/[0.08] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-black/45 border border-white/10 text-[var(--accent-secondary)]">
                        {fmt.badge}
                      </span>
                      {active && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" /> ĐANG CHỌN
                        </span>
                      )}
                    </div>
                    <div className="font-display text-base font-bold text-white mt-2">
                      {fmt.name}
                    </div>
                    <p className="text-[11px] text-veloce-silver mt-1.5 leading-relaxed">
                      {fmt.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 3: FORMAT-SPECIFIC DYNAMIC RULE PARAMETERS */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[var(--accent-secondary)]">
                  BƯỚC 3 · THÔNG SỐ CHUYÊN SÂU THEO THỂ THỨC: {activeFormat.shortName}
                </div>
                <h2 className="font-display text-lg font-bold text-white mt-0.5">
                  Luật Thi đấu &amp; Cơ chế Vận hành Tự động
                </h2>
              </div>
              {discipline === "LIEN_QUAN" && <Trophy className="w-5 h-5 text-veloce-cyan" />}
              {discipline === "TFT" && <Crown className="w-5 h-5 text-amber-400" />}
              {discipline === "VALORANT" && <Crosshair className="w-5 h-5 text-[#FF4655]" />}
            </div>

            {/* ---- LIÊN QUÂN MOBILE DYNAMIC CONTROLS ---- */}
            {discipline === "LIEN_QUAN" && (
              <div className="space-y-4">
                {/* Global Ban-Pick (Always present across all 3 AoV formats) */}
                <div className="p-4 rounded-2xl bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-veloce-cyan" />
                      Luật Cấm &amp; Chọn Quốc Tế (Global Ban-Pick)
                    </div>
                    <div className="text-[11px] text-veloce-muted mt-0.5">
                      Khóa tướng độc lập theo từng đội (Ván 1–6); Ván 7 (BO7) tự động mở khóa toàn bộ tướng.
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={ruleset.globalBanPick ?? true}
                        onChange={(e) => patchRuleset({ globalBanPick: e.target.checked })}
                        className="accent-veloce-cyan"
                      />
                      Bật Global BP
                    </label>
                    <select
                      disabled={!canEdit || !(ruleset.globalBanPick ?? true)}
                      value={ruleset.game7Mode || "NORMAL_BP"}
                      onChange={(e) =>
                        patchRuleset({
                          game7Mode: e.target.value as "NORMAL_BP" | "ULTIMATE_BATTLE",
                        })
                      }
                      className="tactical-input rounded-xl px-3 py-1.5 text-xs font-mono"
                    >
                      <option value="NORMAL_BP">Ván 7: Normal Ban-Pick</option>
                      <option value="ULTIMATE_BATTLE">Ván 7: Ultimate Battle (Chọn mù)</option>
                    </select>
                  </div>
                </div>

                {/* Format-specific AoV fields */}
                {activeFormat.code === "SWISS" && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        Số trận thắng đi tiếp
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={5}
                        disabled={!canEdit}
                        value={ruleset.swissWinsToQualify ?? 3}
                        onChange={(e) =>
                          patchRuleset({ swissWinsToQualify: Number(e.target.value) })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        Số trận thua bị loại
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={5}
                        disabled={!canEdit}
                        value={ruleset.swissLossesToEliminate ?? 3}
                        onChange={(e) =>
                          patchRuleset({ swissLossesToEliminate: Number(e.target.value) })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        BO trận quyết định (2W/2L)
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.swissDeciderBo ?? 5}
                        onChange={(e) =>
                          patchRuleset({ swissDeciderBo: Number(e.target.value) })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                      >
                        <option value={3}>BO3</option>
                        <option value={5}>BO5 ★ (Chuẩn AIC/APL)</option>
                        <option value={7}>BO7</option>
                      </select>
                    </div>
                    <label className="md:col-span-3 flex flex-wrap gap-4 pt-1 text-xs text-veloce-silver">
                      <span className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={ruleset.swissNoRematch ?? true}
                          onChange={(e) => patchRuleset({ swissNoRematch: e.target.checked })}
                          className="accent-veloce-cyan"
                        />
                        Chống tái đấu (`noRematch = true`)
                      </span>
                      <span className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={ruleset.swissRegionProtection ?? true}
                          onChange={(e) =>
                            patchRuleset({ swissRegionProtection: e.target.checked })
                          }
                          className="accent-veloce-cyan"
                        />
                        Pot Seeding &amp; tách cùng Khoa/Khu vực Vòng 1
                      </span>
                    </label>
                  </div>
                )}

                {activeFormat.code === "DE" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        Quy mô nhánh Playoffs (Chuẩn AoV)
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.deTeamSize ?? 6}
                        onChange={(e) =>
                          patchRuleset({ deTeamSize: Number(e.target.value) as 4 | 6 | 8 })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                      >
                        <option value={4}>4 đội (Top 1–2 UB · Top 3–4 LB)</option>
                        <option value={6}>6 đội — ĐTDV 2026 (Top 1–4 UB · Top 5–6 LB)</option>
                        <option value={8}>8 đội — AIC/APL 2026 (Tứ kết UB → LB)</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-xs text-amber-200 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={ruleset.seed1PickOpponent ?? true}
                          onChange={(e) =>
                            patchRuleset({ seed1PickOpponent: e.target.checked })
                          }
                          className="accent-amber-400"
                        />
                        Quyền Seed #1 chọn đối thủ (#3 hoặc #4) ở trận mở màn
                      </label>
                    </div>
                  </div>
                )}

                {activeFormat.code === "RR_TO_SE" && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        Cơ chế tính điểm Vòng bảng
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.rrScoringMode || "MATCH_POINTS"}
                        onChange={(e) =>
                          patchRuleset({
                            rrScoringMode: e.target.value as
                              | "BO2_310"
                              | "MATCH_POINTS"
                              | "GAME_POINTS",
                          })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                      >
                        <option value="MATCH_POINTS">BO3/BO5 — Điểm Trận + Hiệu số ván</option>
                        <option value="BO2_310">BO2 (3–1–0) — Thắng 2-0 = 3đ, Hòa 1-1 = 1đ</option>
                        <option value="GAME_POINTS">Tính tổng điểm theo từng ván thắng</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        Số lượt vòng tròn
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.rrLegs ?? 1}
                        onChange={(e) =>
                          patchRuleset({ rrLegs: Number(e.target.value) as 1 | 2 })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                      >
                        <option value={1}>1 lượt (Single Round Robin)</option>
                        <option value={2}>2 lượt — Lượt đi &amp; Lượt về (ĐTDV)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-veloce-muted uppercase">
                        Số đội đi tiếp / bảng
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        disabled={!canEdit}
                        value={ruleset.advancePerGroup ?? 2}
                        onChange={(e) =>
                          patchRuleset({ advancePerGroup: Number(e.target.value) })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div className="md:col-span-3 flex flex-wrap items-center gap-4 pt-1 text-xs">
                      <label className="inline-flex items-center gap-2 text-amber-200 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={ruleset.bountyHunterEnabled ?? false}
                          onChange={(e) =>
                            patchRuleset({ bountyHunterEnabled: e.target.checked })
                          }
                          className="accent-amber-400"
                        />
                        Bật thưởng nóng Bounty Hunter (ĐTDV 2026: 50M Lượt đi / 80M Lượt về)
                      </label>
                      {ruleset.bountyHunterEnabled && (
                        <select
                          disabled={!canEdit}
                          value={ruleset.bountyLeg ?? 1}
                          onChange={(e) =>
                            patchRuleset({ bountyLeg: Number(e.target.value) as 1 | 2 })
                          }
                          className="tactical-input rounded-xl px-3 py-1 text-xs font-mono"
                        >
                          <option value={1}>Mức Lượt đi (50M / trận)</option>
                          <option value={2}>Mức Lượt về (80M / trận)</option>
                        </select>
                      )}
                      <label className="inline-flex items-center gap-2 text-veloce-silver cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={ruleset.thirdPlaceMatch ?? true}
                          onChange={(e) =>
                            patchRuleset({ thirdPlaceMatch: e.target.checked })
                          }
                          className="accent-veloce-cyan"
                        />
                        Có trận Tranh hạng 3 ở Playoff SE
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ---- TFT DYNAMIC CONTROLS ---- */}
            {discipline === "TFT" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    Thang điểm Lobby 8 người
                  </label>
                  <select
                    disabled={!canEdit}
                    value={ruleset.tftScoringScale || "RIOT_8_1"}
                    onChange={(e) =>
                      patchRuleset({
                        tftScoringScale: e.target.value as "RIOT_8_1" | "LEGACY_10_0",
                      })
                    }
                    className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                  >
                    <option value="RIOT_8_1">Chuẩn Riot 2025–2026 (8-7-6-5-4-3-2-1)</option>
                    <option value="LEGACY_10_0">Cổ điển / Phong trào (10-8-7-6-4-3-2-0)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    Thuật toán Xáo trộn Lobby
                  </label>
                  <select
                    disabled={!canEdit}
                    value={ruleset.tftReseedMode || "SWISS_RESEED"}
                    onChange={(e) =>
                      patchRuleset({
                        tftReseedMode: e.target.value as
                          | "SNAKE_DRAFT"
                          | "SWISS_RESEED"
                          | "SNAKE_RESEED",
                      })
                    }
                    className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                  >
                    <option value="SWISS_RESEED">Swiss Reseed (nhóm điểm gần nhau)</option>
                    <option value="SNAKE_RESEED">Snake Reseed theo BXH live</option>
                    <option value="SNAKE_DRAFT">Snake Draft cố định từ Seed</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    Chu kỳ Reseed (số ván)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    disabled={!canEdit}
                    value={ruleset.tftReseedInterval ?? 2}
                    onChange={(e) =>
                      patchRuleset({ tftReseedInterval: Number(e.target.value) })
                    }
                    className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                  />
                </div>

                <div className="md:col-span-3 p-4 rounded-2xl bg-black/35 border border-amber-400/25 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={ruleset.tftCheckmateEnabled ?? false}
                        onChange={(e) =>
                          patchRuleset({ tftCheckmateEnabled: e.target.checked })
                        }
                        className="accent-amber-400"
                      />
                      <Flame className="w-4 h-4" />
                      Bật Luật Checkmate (Chiếu tướng — xét cờ Check TRƯỚC khi ván bắt đầu)
                    </label>
                    {activeFormat.code === "TFT_CONDITIONAL_FINALS" && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-200">
                        ĐIỀU KIỆN KÉP: 8/8 CÓ VÉ → CHECKMATE · NGƯỢC LẠI → 6 VÁN
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] font-mono text-veloce-muted uppercase">
                        Ngưỡng điểm Check
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.tftCheckmateThreshold ?? 20}
                        onChange={(e) =>
                          patchRuleset({ tftCheckmateThreshold: Number(e.target.value) })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                      >
                        <option value={18}>18 điểm (Checkmate 18)</option>
                        <option value={20}>20 điểm (Checkmate 20 — Chuẩn Riot)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-veloce-muted uppercase">
                        Số ván tối đa (`maxGames`)
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.tftCheckmateMaxGames ?? 8}
                        onChange={(e) =>
                          patchRuleset({ tftCheckmateMaxGames: Number(e.target.value) })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                      >
                        <option value={6}>Tối đa 6 ván (Vòng 64 TFT Open)</option>
                        <option value={8}>Tối đa 8 ván (Crown / TPC Finals)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-veloce-muted uppercase">
                        Luật Fallback hết ván
                      </label>
                      <select
                        disabled={!canEdit}
                        value={ruleset.tftMaxGamesFallback || "CHECK_HIGHEST_LAST"}
                        onChange={(e) =>
                          patchRuleset({
                            tftMaxGamesFallback: e.target.value as
                              | "CHECK_HIGHEST_LAST"
                              | "HIGHEST_TOTAL_POINTS",
                          })
                        }
                        className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                      >
                        <option value="CHECK_HIGHEST_LAST">
                          Đang Check có hạng cao nhất ván cuối (Crown)
                        </option>
                        <option value="HIGHEST_TOTAL_POINTS">
                          Tổng điểm cao nhất toàn bảng (TPC / Open)
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ---- VALORANT (VCT) DYNAMIC CONTROLS ---- */}
            {discipline === "VALORANT" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    Phân định quyền ưu tiên Veto
                  </label>
                  <select
                    disabled={!canEdit}
                    value={ruleset.valVetoPriority || "COIN_TOSS"}
                    onChange={(e) =>
                      patchRuleset({
                        valVetoPriority: e.target.value as "COIN_TOSS" | "SKIRMISH_1V1",
                      })
                    }
                    className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-mono"
                  >
                    <option value="COIN_TOSS">Hạt giống cao hơn / Tung đồng xu</option>
                    <option value="SKIRMISH_1V1">1v1 Skirmish (First-to-5, tắt kỹ năng · 2026)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    Tactical Timeout (Chính + OT)
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      max={4}
                      disabled={!canEdit}
                      value={ruleset.valTacTimeoutReg ?? 2}
                      onChange={(e) =>
                        patchRuleset({ valTacTimeoutReg: Number(e.target.value) })
                      }
                      className="tactical-input rounded-xl px-3 py-2 text-xs font-mono"
                      title="Số lần Timeout chính thức / map"
                    />
                    <input
                      type="number"
                      min={0}
                      max={3}
                      disabled={!canEdit}
                      value={ruleset.valTacTimeoutOt ?? 1}
                      onChange={(e) =>
                        patchRuleset({ valTacTimeoutOt: Number(e.target.value) })
                      }
                      className="tactical-input rounded-xl px-3 py-2 text-xs font-mono"
                      title="Số lần Timeout Overtime (reset tại 12-12)"
                    />
                  </div>
                </div>

                {activeFormat.code === "TRIPLE_ELIM" ? (
                  <div>
                    <label className="text-[11px] font-mono text-veloce-muted uppercase">
                      Số đội nhận Bye Vòng 1
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={8}
                      disabled={!canEdit}
                      value={ruleset.valTripleElimByes ?? 4}
                      onChange={(e) =>
                        patchRuleset({ valTripleElimByes: Number(e.target.value) })
                      }
                      className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] font-mono text-veloce-muted uppercase">
                      Thời lượng mỗi Timeout (giây)
                    </label>
                    <input
                      type="number"
                      step={15}
                      disabled={!canEdit}
                      value={ruleset.valTacTimeoutSec ?? 60}
                      onChange={(e) =>
                        patchRuleset({ valTacTimeoutSec: Number(e.target.value) })
                      }
                      className="tactical-input mt-1 w-full rounded-xl px-3 py-2 text-sm font-mono"
                    />
                  </div>
                )}

                <div className="md:col-span-3 flex flex-wrap gap-4 pt-1 text-xs text-veloce-silver">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={ruleset.valOvertimeWinBy2 ?? true}
                      onChange={(e) =>
                        patchRuleset({ valOvertimeWinBy2: e.target.checked })
                      }
                      className="accent-[#FF4655]"
                    />
                    Overtime Win-by-2 (reset Timeout về OT tại 12–12)
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={ruleset.valSubgroupTiebreaker ?? true}
                      onChange={(e) =>
                        patchRuleset({ valSubgroupTiebreaker: e.target.checked })
                      }
                      className="accent-[#FF4655]"
                    />
                    Subgroup Recursive Tie-breaker (≥3 đội đồng điểm)
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={ruleset.valAllowChronobreak ?? true}
                      onChange={(e) =>
                        patchRuleset({ valAllowChronobreak: e.target.checked })
                      }
                      className="accent-[#FF4655]"
                    />
                    Bật Chronobreak &amp; Incident Log Trọng tài
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={ruleset.valUpperDoubleBan ?? true}
                      onChange={(e) =>
                        patchRuleset({ valUpperDoubleBan: e.target.checked })
                      }
                      className="accent-[#FF4655]"
                    />
                    Nhánh Thắng có 2-Ban ở Chung kết BO5
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* STEP 4: GENERAL TOURNAMENT METADATA */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-veloce-muted">
              BƯỚC 4 · THÔNG TIN GIẢI ĐẤU, ĐỘI HÌNH &amp; TIỀN CỌC
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  Tên giải đấu chính thức
                </label>
                <input
                  disabled={!canEdit}
                  value={cfg.name}
                  onChange={(e) => setCfg({ ...cfg, name: e.target.value })}
                  className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  {discipline === "TFT" ? "Tổng số Tuyển thủ" : "Tổng số Đội dự kiến"}
                </label>
                <input
                  type="number"
                  min={2}
                  disabled={!canEdit}
                  value={cfg.maxTeams}
                  onChange={(e) => setCfg({ ...cfg, maxTeams: Number(e.target.value) })}
                  className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  {discipline === "TFT"
                    ? "Số Lobby & Người / Lobby"
                    : "Số Bảng đấu & Đội / Bảng"}
                </label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={8}
                    disabled={!canEdit}
                    value={cfg.groupCount}
                    onChange={(e) => setCfg({ ...cfg, groupCount: Number(e.target.value) })}
                    className="tactical-input rounded-xl px-3 py-2 text-sm font-mono"
                  />
                  <input
                    type="number"
                    min={2}
                    disabled={!canEdit}
                    value={cfg.teamsPerGroup}
                    onChange={(e) =>
                      setCfg({ ...cfg, teamsPerGroup: Number(e.target.value) })
                    }
                    className="tactical-input rounded-xl px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  Đội hình (Chính + Dự bị)
                </label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    disabled={!canEdit}
                    value={cfg.mainPlayers}
                    onChange={(e) => setCfg({ ...cfg, mainPlayers: Number(e.target.value) })}
                    className="tactical-input rounded-xl px-3 py-2 text-sm font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={cfg.subPlayers}
                    onChange={(e) => setCfg({ ...cfg, subPlayers: Number(e.target.value) })}
                    className="tactical-input rounded-xl px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              {discipline !== "TFT" ? (
                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    BO mặc định
                  </label>
                  <select
                    disabled={!canEdit}
                    value={cfg.defaultBo}
                    onChange={(e) => setCfg({ ...cfg, defaultBo: Number(e.target.value) })}
                    className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm font-mono"
                  >
                    <option value={1}>BO1</option>
                    <option value={2}>BO2</option>
                    <option value={3}>BO3</option>
                    <option value={5}>BO5</option>
                    <option value={7}>BO7</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="text-[11px] font-mono text-veloce-muted uppercase">
                    Lộ trình cắt loại (Cut Schedule)
                  </label>
                  <input
                    disabled={!canEdit}
                    value={ruleset.tftCutSchedule || "32 → 24 → 16 → 8"}
                    onChange={(e) => patchRuleset({ tftCutSchedule: e.target.value })}
                    className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-xs font-mono"
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  Tiền cọc / {discipline === "TFT" ? "Tuyển thủ" : "Đội"} (VNĐ)
                </label>
                <input
                  type="number"
                  step={50000}
                  disabled={!canEdit}
                  value={cfg.depositPerTeam}
                  onChange={(e) =>
                    setCfg({ ...cfg, depositPerTeam: Number(e.target.value) })
                  }
                  className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  Địa điểm / Hội trường
                </label>
                <input
                  disabled={!canEdit}
                  value={cfg.venueName}
                  onChange={(e) => setCfg({ ...cfg, venueName: e.target.value })}
                  className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-[11px] font-mono text-veloce-muted uppercase">
                  Thời gian thi đấu
                </label>
                <input
                  disabled={!canEdit}
                  value={cfg.dateRange}
                  onChange={(e) => setCfg({ ...cfg, dateRange: e.target.value })}
                  className="tactical-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT 4 COLS: LIVE FORMAT BLUEPRINT & OFFICIAL TIE-BREAKER CHAIN */}
        <aside className="xl:col-span-4 space-y-4 xl:sticky xl:top-20">
          {/* Live Stage Flow Preview */}
          <div className="hud-card-active rounded-3xl p-5 space-y-4 overflow-hidden">
            <TacticalOptic accent={theme.opticAccent} />
            <div className="relative">
              <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[var(--accent-secondary)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" /> SƠ ĐỒ LUỒNG GIẢI ĐẤU (LIVE PREVIEW)
              </div>
              <h3 className="font-display text-lg font-bold text-white mt-0.5">
                {activeFormat.shortName}
              </h3>
            </div>

            <div className="relative space-y-2">
              {activeFormat.stagesFlow.map((step, i) => (
                <div
                  key={step}
                  className="flex items-start gap-2.5 p-3 rounded-2xl bg-black/35 border border-white/[0.08]"
                >
                  <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span className="text-xs text-veloce-frost leading-relaxed">{step}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Official Tie-breaker Chain */}
          <div className="hud-card rounded-3xl p-5 space-y-3">
            <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-amber-300 flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5" /> THỨ TỰ TIE-BREAKER CHÍNH THỨC
            </div>
            <ol className="space-y-1.5 text-xs text-veloce-silver">
              {activeFormat.tiebreakerChain.map((tb, idx) => (
                <li
                  key={tb}
                  className="flex items-start gap-2 px-3 py-2 rounded-xl bg-black/30 border border-white/[0.06]"
                >
                  <span className="font-mono font-bold text-amber-300 shrink-0">
                    #{idx + 1}
                  </span>
                  <span>{tb}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Active Rules Summary */}
          <div className="hud-card rounded-3xl p-5 space-y-2.5">
            <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-emerald-300">
              QUY TẮC TỰ ĐỘNG KÍCH HOẠT
            </div>
            <ul className="space-y-1.5 text-xs text-veloce-silver">
              {activeFormat.keyRules.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </form>
  );
}
