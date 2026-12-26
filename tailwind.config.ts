import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        veloce: {
          abyss: "#060D1A",
          space: "#0B1D3A",
          card: "#0D1E3B",
          panel: "#10254A",
          blue: "#0066D6",
          cyan: "#1E96FC",
          frost: "#F0F6FC",
          silver: "#C8D4E3",
          muted: "#8FA5C2",
        },
      },
      fontFamily: {
        display: ["'Nunito'", "'Plus Jakarta Sans'", "sans-serif"],
        sans: ["'Plus Jakarta Sans'", "'Nunito'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
      boxShadow: {
        glow: "0 8px 24px -6px var(--accent-glow, rgba(56, 189, 248, 0.25))",
        "glow-strong": "0 12px 30px -6px var(--accent-glow, rgba(56, 189, 248, 0.4))",
        cozy: "0 10px 30px -12px rgba(71, 85, 105, 0.14), 0 2px 6px -1px rgba(71, 85, 105, 0.06)",
      },
    },
  },
  plugins: [],
} satisfies Config;
