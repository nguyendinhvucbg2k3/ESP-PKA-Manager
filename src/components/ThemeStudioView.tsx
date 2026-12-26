import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Image as ImageIcon,
  MonitorPlay,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { Account, AppState, CustomThemeConfig, canDo } from "../types";
import { apiPost } from "../api";
import {
  DEFAULT_CUSTOM_THEME,
  THEME_PRESETS,
  UiMode,
  applyCustomThemeToDocument,
  getGameTheme,
} from "../theme";
import { LiveStatusPill, TacticalOptic } from "./fragma/TacticalGlass";
import { CuteMascot } from "./fragma/CuteMascot";

interface Props {
  state: AppState;
  user: Account | null;
  perfMode: boolean;
  onTogglePerfMode: (next: boolean) => void;
  uiMode: UiMode;
  onToggleUiMode: (next: UiMode) => void;
}

/** Resize & compress uploaded image in-browser so SQLite/Turso sync stays ultra-fast */
function compressImageFile(
  file: File,
  maxWidth: number,
  maxHeight: number,
  mime: "image/png" | "image/jpeg",
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc file ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File không phải ảnh hợp lệ."));
      img.onload = () => {
        const ratio = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Không khởi tạo được canvas."));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL(mime, quality));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function ThemeStudioView({
  state,
  user,
  perfMode,
  onTogglePerfMode,
  uiMode,
  onToggleUiMode,
}: Props) {
  const canEdit = canDo(user, "SETUP_DRAW");
  const gameTheme = getGameTheme(state.config.discipline);
  const serverTheme: CustomThemeConfig = {
    ...DEFAULT_CUSTOM_THEME,
    ...(state.customTheme || {}),
  };

  const [draft, setDraft] = useState<CustomThemeConfig>(serverTheme);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Sync draft when server theme updates (e.g. reset or another Producer edited)
  useEffect(() => {
    setDraft({ ...DEFAULT_CUSTOM_THEME, ...(state.customTheme || {}) });
  }, [JSON.stringify(state.customTheme)]);

  // Live preview directly on document while editing inside Studio!
  useEffect(() => {
    applyCustomThemeToDocument(draft, state.config.discipline, perfMode, false, uiMode);
    return () => {
      // Revert to persisted server theme on unmount if unsaved
      applyCustomThemeToDocument(
        state.customTheme,
        state.config.discipline,
        perfMode,
        false,
        uiMode
      );
    };
  }, [draft, state.config.discipline, perfMode, state.customTheme, uiMode]);

  const applyPreset = (presetId: string) => {
    const p = THEME_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setDraft((prev) => ({
      ...prev,
      enabled: p.enabled,
      presetId: p.id,
      accentPrimary: p.accentPrimary,
      accentSecondary: p.accentSecondary,
      bgAbyss: p.bgAbyss,
      bgCard: p.bgCard,
      obsAccentColor: p.obsAccentColor,
    }));
    setStatusMsg(null);
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 256, 256, "image/png", 0.9);
      setDraft((prev) => ({ ...prev, logoUrl: dataUrl }));
      setStatusMsg({ ok: true, text: "Đã nạp Logo mới (nhấn Lưu & Đồng bộ để áp dụng toàn giải)." });
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      e.target.value = "";
    }
  };

  const handleUploadWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1280, 720, "image/jpeg", 0.78);
      setDraft((prev) => ({ ...prev, wallpaperUrl: dataUrl, enabled: true }));
      setStatusMsg({
        ok: true,
        text: "Đã nén & nạp Ảnh nền Wallpaper (<150KB). Nhấn Lưu & Đồng bộ để phát lên LED.",
      });
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiPost<{ ok?: boolean; message?: string }>("/api/theme", draft);
      if (res && res.ok === false) {
        setStatusMsg({ ok: false, text: res.message || "Không thể lưu cấu hình giao diện." });
      } else {
        setStatusMsg({
          ok: true,
          text: "Đã lưu & đồng bộ giao diện Custom tới toàn bộ máy BTC, OBS và Màn hình LED!",
        });
      }
    } catch (e) {
      setStatusMsg({ ok: false, text: `Lỗi kết nối: ${(e as Error).message}` });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!canEdit) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiPost("/api/theme/reset", {});
      setDraft(DEFAULT_CUSTOM_THEME);
      setStatusMsg({ ok: true, text: "Đã đặt lại giao diện mặc định tự động theo Bộ môn." });
    } catch (e) {
      setStatusMsg({ ok: false, text: `Lỗi đặt lại: ${(e as Error).message}` });
    } finally {
      setSaving(false);
    }
  };

  const previewLogo = draft.logoUrl?.trim() || "/pec-logo.png";
  const obsColor = draft.obsAccentColor?.trim() || draft.accentPrimary || "#1E96FC";

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="hud-card-active rounded-3xl p-5 sm:p-6 overflow-hidden flex flex-wrap items-center justify-between gap-4">
        <TacticalOptic accent={gameTheme.opticAccent} />
        <div className="relative space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] font-bold text-[var(--accent-secondary)] flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" /> CUSTOM UI &amp; BRAND STUDIO · REALTIME SYNC
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Tùy biến Giao diện, Thương hiệu Giải đấu &amp; OBS/LED
          </h1>
          <p className="text-xs text-veloce-silver">
            Thay đổi màu sắc, Logo, Wallpaper và phong cách OBS/LED đồng bộ tức thì qua Server/DB. Chế độ Hiệu năng cao được lưu riêng cho từng máy.
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-veloce-silver hover:text-white transition disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Đặt lại Mặc định
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="tactical-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? "Đang đồng bộ..." : "Lưu & Đồng bộ Toàn hệ thống"}
              </button>
            </>
          )}
        </div>
      </section>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            statusMsg.ok
              ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
              : "bg-rose-500/15 border-rose-400/45 text-rose-200"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      {!canEdit && (
        <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-400/40 text-xs text-amber-100">
          Bạn đang ở quyền <strong>Leader</strong>: bạn có thể bật/tắt <strong>Chế độ Hiệu năng cao (Local)</strong> bên dưới; chỉ <strong>Admin / Producer</strong> mới có quyền lưu bộ nhận diện toàn giải.
        </div>
      )}

      {/* Local Dual-Mode & Performance Controls (Per-Machine) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="hud-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CuteMascot discipline={state.config.discipline} size={52} mood="happy" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-white">
                  Giao diện Sáng Kem ↔ Tối Pastel
                </h2>
                <LiveStatusPill
                  tone={uiMode === "light" ? "amber" : "accent"}
                  value={uiMode === "light" ? "SÁNG KEM" : "TỐI PASTEL"}
                />
              </div>
              <p className="text-xs text-veloce-silver mt-0.5">
                Lưu riêng theo máy này. Màn hình OBS &amp; LED sân khấu vẫn luôn giữ nền tối Esports sắc nét.
              </p>
            </div>
          </div>
          <div className="inline-flex rounded-2xl bg-black/35 p-1 border border-white/10">
            <button
              type="button"
              onClick={() => onToggleUiMode("light")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                uiMode === "light"
                  ? "bg-amber-500 text-white shadow cute-keep-white"
                  : "text-veloce-silver hover:text-white"
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> Sáng Kem
            </button>
            <button
              type="button"
              onClick={() => onToggleUiMode("dark")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                uiMode === "dark"
                  ? "bg-[var(--accent-primary)] text-white shadow cute-keep-white"
                  : "text-veloce-silver hover:text-white"
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> Tối Pastel
            </button>
          </div>
        </section>

        <section className="hud-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-white">
                  Chế độ Hiệu năng cao (60 FPS)
                </h2>
                <LiveStatusPill
                  tone={perfMode ? "emerald" : "neutral"}
                  value={perfMode ? "ĐANG BẬT" : "TIÊU CHUẨN"}
                />
              </div>
              <p className="text-xs text-veloce-silver mt-0.5">
                Tắt hiệu ứng blur, bóng đổ &amp; hoạt ảnh trên WebView2 — khuyên bật cho máy không có GPU rời.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTogglePerfMode(!perfMode)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              perfMode
                ? "bg-emerald-500 text-white border-emerald-300 cute-keep-white"
                : "bg-white/5 hover:bg-white/12 text-white border-white/15"
            }`}
          >
            {perfMode ? "Đang bật 60FPS" : "Bật 60FPS"}
          </button>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Presets + Color Pickers + Brand */}
        <div className="xl:col-span-7 space-y-5">
          {/* 1. Theme Presets */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Sparkles className="w-5 h-5 text-[var(--accent-secondary)]" />
                1. Bộ Giao diện Esports Preset
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-mono text-veloce-silver cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enabled: e.target.checked,
                      presetId: e.target.checked ? prev.presetId || "CUSTOM" : "AUTO_DISCIPLINE",
                    }))
                  }
                  className="accent-[var(--accent-primary)] w-4 h-4"
                />
                Kích hoạt Custom Theme
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_PRESETS.map((p) => {
                const isSelected = draft.presetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => applyPreset(p.id)}
                    className={`p-3 rounded-2xl border text-left transition flex items-center justify-between gap-3 disabled:opacity-55 ${
                      isSelected
                        ? "bg-[var(--accent-soft)] border-[var(--accent-border)]"
                        : "bg-black/30 hover:bg-black/45 border-white/10"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{p.name}</div>
                      <div className="text-[11px] text-veloce-muted truncate mt-0.5">
                        {p.subtitle}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="w-5 h-5 rounded-full border border-white/25"
                        style={{ backgroundColor: p.accentPrimary }}
                      />
                      <span
                        className="w-5 h-5 rounded-full border border-white/25"
                        style={{ backgroundColor: p.bgCard }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Custom Color Pickers */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="font-display text-lg font-bold text-white">
              2. Bảng màu Tùy chỉnh (Color Picker)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { key: "accentPrimary", label: "Màu Chủ đạo" },
                  { key: "accentSecondary", label: "Màu Nhấn phụ" },
                  { key: "bgAbyss", label: "Nền Sâu (BG)" },
                  { key: "bgCard", label: "Mặt Thẻ (Card)" },
                ] as const
              ).map(({ key, label }) => (
                <div
                  key={key}
                  className="p-3 rounded-2xl bg-black/35 border border-white/10 space-y-2"
                >
                  <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      disabled={!canEdit}
                      value={draft[key] || "#1E96FC"}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          enabled: true,
                          presetId: "CUSTOM",
                          [key]: e.target.value.toUpperCase(),
                        }))
                      }
                      className="w-9 h-9 rounded-lg border border-white/20 bg-transparent cursor-pointer"
                    />
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={draft[key] || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          enabled: true,
                          presetId: "CUSTOM",
                          [key]: e.target.value,
                        }))
                      }
                      className="tactical-input w-full px-2 py-1.5 rounded-lg text-[11px] font-mono"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Density */}
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-veloce-silver font-semibold">
                Mật độ hiển thị toàn ứng dụng:
              </div>
              <div className="inline-flex rounded-xl bg-black/40 p-1 border border-white/10">
                {(
                  [
                    { id: "COMPACT", label: "Gọn (Compact)" },
                    { id: "STANDARD", label: "Tiêu chuẩn" },
                    { id: "COMFORTABLE", label: "Rộng rãi" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setDraft((prev) => ({ ...prev, density: d.id }))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      draft.density === d.id
                        ? "bg-[var(--accent-primary)] text-white"
                        : "text-veloce-muted hover:text-white"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Brand Identity & Wallpaper */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center gap-2 font-display text-lg font-bold text-white">
              <ImageIcon className="w-5 h-5 text-[var(--accent-secondary)]" />
              3. Thương hiệu Giải đấu, Logo &amp; Ảnh nền (Wallpaper)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Logo */}
              <div className="space-y-2">
                <label className="block text-[11px] font-mono uppercase text-veloce-muted font-bold">
                  Logo Giải đấu / CLB (Sidebar, OBS, LED)
                </label>
                <div className="flex items-center gap-2">
                  <img
                    src={previewLogo}
                    alt="Logo preview"
                    className="w-11 h-11 rounded-xl border border-white/15 object-cover bg-black/40 shrink-0"
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.logoUrl}
                    onChange={(e) => setDraft((prev) => ({ ...prev, logoUrl: e.target.value }))}
                    placeholder="/pec-logo.png hoặc https://..."
                    className="tactical-input flex-1 px-3 py-2 rounded-xl text-xs font-mono"
                  />
                </div>
                {canEdit && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs text-veloce-frost cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Tải ảnh Logo từ máy (PNG/JPG)
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadLogo}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Custom Banner Tagline */}
              <div className="space-y-2">
                <label className="block text-[11px] font-mono uppercase text-veloce-muted font-bold">
                  Khẩu hiệu / Nhà tài trợ (Hiện trên Hero &amp; LED)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.bannerTagline}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, bannerTagline: e.target.value }))
                  }
                  placeholder="VD: POWERED BY PHENIKAA ESPORTS · SEASON 2026"
                  className="tactical-input w-full px-3 py-2.5 rounded-xl text-xs"
                />
                <p className="text-[11px] text-veloce-muted">
                  Để trống sẽ hiển thị dòng tagline mặc định theo bộ môn.
                </p>
              </div>
            </div>

            {/* Wallpaper */}
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-mono uppercase text-veloce-muted font-bold">
                  Ảnh nền Wallpaper (App &amp; Sân khấu LED)
                </label>
                <span className="text-[11px] font-mono text-[var(--accent-secondary)]">
                  Độ mờ nền: {draft.wallpaperOpacity}%
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.wallpaperUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, wallpaperUrl: e.target.value }))
                  }
                  placeholder="Dán URL ảnh nền Key Visual hoặc tải lên từ máy..."
                  className="tactical-input flex-1 min-w-[220px] px-3 py-2 rounded-xl text-xs font-mono"
                />
                {canEdit && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Tải Wallpaper
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadWallpaper}
                      className="hidden"
                    />
                  </label>
                )}
                {canEdit && draft.wallpaperUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, wallpaperUrl: "" }))}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-xs text-rose-200"
                  >
                    Xóa ảnh nền
                  </button>
                )}
              </div>
              <input
                type="range"
                min={0}
                max={65}
                disabled={!canEdit}
                value={draft.wallpaperOpacity}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, wallpaperOpacity: Number(e.target.value) }))
                }
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>
          </div>
        </div>

        {/* Right: OBS & Stage LED Customizer + Live Preview */}
        <div className="xl:col-span-5 space-y-5">
          {/* 4. OBS & LED Controls */}
          <div className="hud-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center gap-2 font-display text-lg font-bold text-white">
              <MonitorPlay className="w-5 h-5 text-[var(--accent-secondary)]" />
              4. Tùy biến Riêng cho OBS &amp; Màn hình LED
            </div>

            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-black/35 border border-white/10 space-y-2">
                <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
                  Màu nhấn riêng cho OBS / LED (để trống = theo màu chủ đạo)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    disabled={!canEdit}
                    value={obsColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        enabled: true,
                        obsAccentColor: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-9 h-9 rounded-lg border border-white/20 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={draft.obsAccentColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        enabled: true,
                        obsAccentColor: e.target.value,
                      }))
                    }
                    placeholder="Tự động theo màu chủ đạo"
                    className="tactical-input flex-1 px-2.5 py-1.5 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-black/35 border border-white/10 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="uppercase text-veloce-muted font-bold">
                    Độ đục nền thẻ OBS Overlay
                  </span>
                  <span className="text-[var(--accent-secondary)] font-bold">
                    {draft.obsCardOpacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={100}
                  disabled={!canEdit}
                  value={draft.obsCardOpacity}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, obsCardOpacity: Number(e.target.value) }))
                  }
                  className="w-full accent-[var(--accent-primary)]"
                />
              </div>

              <div className="p-3 rounded-2xl bg-black/35 border border-white/10 space-y-2">
                <label className="block text-[10px] font-mono uppercase text-veloce-muted font-bold">
                  Phong cách nền Màn hình LED 16:9
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "AMBIENT", label: "Ánh sáng Ambient" },
                      { id: "WALLPAPER", label: "Ảnh nền Key Visual" },
                      { id: "GRADIENT_STAGE", label: "Sân khấu Gradient" },
                      { id: "SOLID_DARK", label: "Đen sâu Tương phản" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setDraft((prev) => ({ ...prev, ledBgStyle: mode.id }))}
                      className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition ${
                        draft.ledBgStyle === mode.id
                          ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-white"
                          : "bg-white/[0.04] border-white/10 text-veloce-silver hover:text-white"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 5. Live Preview Card (App + OBS Scoreboard) */}
          <div className="hud-card-active rounded-3xl p-5 space-y-4 overflow-hidden">
            <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--accent-secondary)] font-bold">
              XEM TRƯỚC TRỰC TIẾP (LIVE PREVIEW)
            </div>

            {/* Simulated Stage LED Header (always dark broadcast preview!) */}
            <div
              className="broadcast-preview-dark rounded-2xl p-4 border relative overflow-hidden space-y-3"
              style={{
                borderColor: obsColor,
                backgroundColor: draft.bgAbyss,
                backgroundImage:
                  draft.ledBgStyle === "WALLPAPER" && draft.wallpaperUrl
                    ? `linear-gradient(rgba(5,11,22,0.72), rgba(5,11,22,0.85)), url("${draft.wallpaperUrl}")`
                    : draft.ledBgStyle === "GRADIENT_STAGE"
                    ? `radial-gradient(circle at top right, ${obsColor}38, transparent 60%), linear-gradient(160deg, ${draft.bgCard}, ${draft.bgAbyss})`
                    : undefined,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }}
            >
              <div className="flex items-center gap-3">
                <img
                  src={previewLogo}
                  alt="Preview"
                  className="w-10 h-10 rounded-xl border border-white/20 object-cover"
                />
                <div className="min-w-0">
                  <div
                    className="text-[10px] font-mono font-bold uppercase tracking-wider truncate"
                    style={{ color: obsColor }}
                  >
                    {draft.bannerTagline?.trim() || `${state.config.clubName} · STAGE LED`}
                  </div>
                  <div className="font-display text-base font-bold text-white truncate">
                    {state.config.name}
                  </div>
                </div>
              </div>

              {/* Simulated OBS Scoreboard Pill */}
              <div
                className="rounded-xl border px-3 py-2 flex items-center justify-between text-xs font-mono"
                style={{
                  borderColor: `${obsColor}88`,
                  backgroundColor: `rgba(8, 16, 32, ${draft.obsCardOpacity / 100})`,
                }}
              >
                <span className="font-bold text-white">PKA</span>
                <span className="px-2 py-0.5 rounded bg-black/50 font-bold" style={{ color: obsColor }}>
                  2 - 1 · BO3
                </span>
                <span className="font-bold text-white">FPT</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
