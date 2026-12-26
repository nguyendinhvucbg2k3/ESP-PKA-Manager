/*
 * Fragma-UI Tactical Glass Primitives
 * Adapted from minh-kendo25/Fragma-UI (MIT License) for ESP-PKA-Manager
 * Dark Esports Tactical Glass surfaces, pointer-tracked specular optics,
 * liquid sliding discipline switcher, and orbital loader.
 */
import React, { useEffect, useId, useRef, useState } from "react";

/**
 * Pointer-tracked dark optical glass rim & specular sheen.
 * Adapted from Fragma-UI Optic.tsx for low-GPU-overhead dark surfaces.
 */
export function TacticalOptic({
  accent = "rgba(30, 150, 252, 0.22)",
  intensity = 1,
}: {
  accent?: string;
  intensity?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current;
    const host = node?.parentElement;
    if (!node || !host) return;
    if (document.documentElement.dataset.perfMode === "true") return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cachedRect: DOMRect | null = null;
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    const onEnter = () => {
      if (document.documentElement.dataset.perfMode === "true") return;
      if (!reduce.matches) cachedRect = host.getBoundingClientRect();
    };
    const onLeave = () => {
      cachedRect = null;
    };
    const onMove = (e: PointerEvent) => {
      if (reduce.matches || document.documentElement.dataset.perfMode === "true") return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const rect = cachedRect || host.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x = ((lastX - rect.left) / rect.width) * 100;
        const y = ((lastY - rect.top) / rect.height) * 100;
        node.style.setProperty("--glint-x", `${x.toFixed(1)}%`);
        node.style.setProperty("--glint-y", `${y.toFixed(1)}%`);
      });
    };

    host.addEventListener("pointerenter", onEnter, { passive: true });
    host.addEventListener("pointerleave", onLeave, { passive: true });
    host.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden"
      style={{
        opacity: intensity,
        background: `radial-gradient(280px circle at var(--glint-x, 26%) var(--glint-y, -10%), ${accent}, transparent 68%)`,
        boxShadow:
          "inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(255, 255, 255, 0.04)",
      }}
    />
  );
}

/**
 * Fragma-inspired twin-arc orbital spinner (dark Esports adaptation of CometLoop / BareArc).
 */
export function TacticalLoader({
  size = 40,
  label,
  compact = false,
}: {
  size?: number;
  label?: string;
  compact?: boolean;
}) {
  const gradId = `fg-orb-${useId().replace(/[^a-z0-9]/gi, "")}`;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center justify-center ${
        compact ? "gap-2" : "flex-col gap-3"
      }`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-primary, #1E96FC)" />
            <stop offset="100%" stopColor="var(--accent-secondary, #38BDF8)" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <circle
          cx="24"
          cy="24"
          r="19"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="3"
        />
        <circle
          cx="24"
          cy="24"
          r="19"
          stroke={`url(#${gradId})`}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="62 60"
          className="origin-center animate-[spin_0.95s_linear_infinite]"
        />
        <circle
          cx="24"
          cy="24"
          r="12"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="24 52"
          className="origin-center animate-[spin_1.5s_linear_infinite_reverse]"
        />
      </svg>
      {label && (
        <span className="text-xs font-mono tracking-wide text-veloce-silver">
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * Fragma LagoonTabs-inspired liquid sliding segmented switcher for Esports disciplines.
 */
export interface SwitchOption<T extends string> {
  id: T;
  label: string;
  accentClass: string;
}

export function SlidingDisciplineSwitch<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly SwitchOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === value)
  );
  const [hovered, setHovered] = useState<number | null>(null);
  const activeOption = options[activeIndex];

    return (
      <div
        role="tablist"
        aria-label="Chuyển đổi bộ môn thi đấu"
        className="relative grid p-1 rounded-2xl bg-black/35 border border-white/10"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {/* Sliding candy pill indicator */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-1 rounded-xl transition-transform duration-300 ease-[cubic-bezier(0.34,1.35,0.64,1)] ${activeOption.accentClass}`}
          style={{
            width: `calc((100% - 8px) / ${options.length})`,
            transform: `translateX(${activeIndex * 100}%)`,
            boxShadow: "0 4px 12px -2px rgba(0,0,0,0.22)",
          }}
        />
        {options.map((opt, idx) => {
          const isActive = opt.id === value;
          return (
            <button
              key={opt.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => onChange(opt.id)}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className={`relative z-10 py-1.5 px-1.5 rounded-xl text-[11px] font-display font-bold tracking-wide transition-colors duration-200 truncate ${
                isActive
                  ? "text-white cute-keep-white"
                  : hovered === idx
                  ? "text-white"
                  : "text-veloce-muted"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    );
}

/**
 * Fragma AeroIsland-inspired compact status capsule.
 */
export function LiveStatusPill({
  icon,
  label,
  value,
  tone = "neutral",
  pulse = false,
  onClick,
  title,
  className = "",
}: {
  icon?: React.ReactNode;
  label?: string;
  value: React.ReactNode;
  tone?: "emerald" | "amber" | "rose" | "accent" | "neutral";
  pulse?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
}) {
  const toneStyles: Record<typeof tone, string> = {
    emerald:
      "bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/20",
    amber:
      "bg-amber-400/15 border-amber-400/40 text-amber-200 hover:bg-amber-400/22",
    rose: "bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/22",
    accent:
      "bg-[var(--accent-soft)] border-[var(--accent-border)] text-white hover:brightness-105",
    neutral:
      "bg-white/[0.06] border-white/10 text-veloce-silver hover:bg-white/[0.1] hover:text-white",
  };

  const dotStyles: Record<typeof tone, string> = {
    emerald: "bg-emerald-400",
    amber: "bg-amber-400",
    rose: "bg-rose-400",
    accent: "bg-[var(--accent-primary)]",
    neutral: "bg-veloce-muted",
  };

  const Comp = onClick ? "button" : "span";

  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      title={title}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono transition-colors duration-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${toneStyles[tone]} ${
        onClick ? "cursor-pointer active:scale-[0.98]" : ""
      } ${className}`}
    >
      {pulse && (
        <span className="relative flex h-2 w-2 shrink-0">
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${dotStyles[tone]}`}
          />
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${dotStyles[tone]}`}
          />
        </span>
      )}
      {icon}
      {label && <span className="text-veloce-muted">{label}</span>}
      <span className="font-semibold">{value}</span>
    </Comp>
  );
}
