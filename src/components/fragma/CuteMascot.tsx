import React from "react";

interface CuteMascotProps {
  discipline?: string;
  size?: number;
  mood?: "happy" | "cheer" | "sleepy";
  className?: string;
}

/**
 * Lightweight inline SVG Esports Cat Mascot ("Bé Mèo PEC")
 * Adapts headset & cheek glow automatically to active discipline pastel palette.
 * Respects Performance Mode (no CSS animation when data-perf-mode="true").
 */
export const CuteMascot = React.memo(function CuteMascot({
  discipline = "LIEN_QUAN",
  size = 56,
  mood = "happy",
  className = "",
}: CuteMascotProps) {
  const d = (discipline || "LIEN_QUAN").toUpperCase();
  const palette =
    d === "VALORANT"
      ? {
          headset: "#FB7185",
          headsetDark: "#E11D48",
          earInner: "#FFE4E6",
          cheek: "#FDA4AF",
          spark: "#F43F5E",
          visor: "#FFF1F2",
        }
      : d === "TFT"
      ? {
          headset: "#F59E0B",
          headsetDark: "#D97706",
          earInner: "#FEF3C7",
          cheek: "#FDBA74",
          spark: "#F59E0B",
          visor: "#FFFBEB",
        }
      : {
          headset: "#38BDF8",
          headsetDark: "#0284C7",
          earInner: "#E0F2FE",
          cheek: "#F9A8D4",
          spark: "#38BDF8",
          visor: "#F0F9FF",
        };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className={`cute-mascot-float shrink-0 select-none ${className}`}
    >
      {/* Soft pastel halo */}
      <circle cx="48" cy="52" r="38" fill={palette.earInner} fillOpacity="0.65" />

      {/* Gaming Headset Band */}
      <path
        d="M17 50C17 29.5 30.8 16 48 16C65.2 16 79 29.5 79 50"
        stroke={palette.headset}
        strokeWidth="6.5"
        strokeLinecap="round"
      />

      {/* Cat Ears */}
      <path
        d="M25 36L22 18L39 27Z"
        fill="#FFFDF9"
        stroke="#334155"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M27.5 31L26 22.5L34.5 27Z" fill={palette.earInner} />

      <path
        d="M71 36L74 18L57 27Z"
        fill="#FFFDF9"
        stroke="#334155"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M68.5 31L70 22.5L61.5 27Z" fill={palette.earInner} />

      {/* Chubby Head */}
      <rect
        x="21"
        y="27"
        width="54"
        height="48"
        rx="24"
        fill="#FFFDF9"
        stroke="#334155"
        strokeWidth="2.6"
      />

      {/* Forehead cute tuft / mark */}
      <path
        d="M44 28C45.5 32 46.5 33 48 33C49.5 33 50.5 32 52 28"
        stroke={palette.headset}
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Left & Right Headset Earcups */}
      <rect
        x="11"
        y="41"
        width="12"
        height="22"
        rx="6"
        fill={palette.headset}
        stroke="#334155"
        strokeWidth="2.4"
      />
      <rect x="14.5" y="46" width="4" height="12" rx="2" fill={palette.visor} />

      <rect
        x="73"
        y="41"
        width="12"
        height="22"
        rx="6"
        fill={palette.headset}
        stroke="#334155"
        strokeWidth="2.4"
      />
      <rect x="77.5" y="46" width="4" height="12" rx="2" fill={palette.visor} />

      {/* Mic boom */}
      <path
        d="M17 61C17 69 27 72 37 70"
        stroke="#475569"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="38.5" cy="70" r="3" fill={palette.headsetDark} />

      {/* Rosy Cheeks */}
      <ellipse cx="32.5" cy="57.5" rx="5.2" ry="3.2" fill={palette.cheek} fillOpacity="0.65" />
      <ellipse cx="63.5" cy="57.5" rx="5.2" ry="3.2" fill={palette.cheek} fillOpacity="0.65" />

      {/* Eyes by Mood */}
      {mood === "sleepy" ? (
        <>
          <path d="M32 50C34 52.5 38 52.5 40 50" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M56 50C58 52.5 62 52.5 64 50" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
        </>
      ) : mood === "cheer" ? (
        <>
          <path d="M32 51C34 47 38 47 40 51" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M56 51C58 47 62 47 64 51" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
        </>
      ) : (
        <g className="cute-mascot-blink">
          <circle cx="36" cy="49.5" r="4.2" fill="#1E293B" />
          <circle cx="34.6" cy="48" r="1.5" fill="#FFFFFF" />
          <circle cx="60" cy="49.5" r="4.2" fill="#1E293B" />
          <circle cx="58.6" cy="48" r="1.5" fill="#FFFFFF" />
        </g>
      )}

      {/* Cat Smile (:3) */}
      <path
        d="M43 57.5C44.5 60 46.8 60 48 58C49.2 60 51.5 60 53 57.5"
        stroke="#1E293B"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Little Sparkle Star */}
      <path
        d="M80 20L81.8 24.2L86 26L81.8 27.8L80 32L78.2 27.8L74 26L78.2 24.2L80 20Z"
        fill={palette.spark}
        className="cute-sparkle"
      />
    </svg>
  );
});
