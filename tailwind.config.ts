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
        display: ["'Chakra Petch'", "sans-serif"],
        sans: ["'Be Vietnam Pro'", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
      boxShadow: {
        glow: "0 0 20px rgba(30, 150, 252, 0.25)",
        "glow-strong": "0 0 32px rgba(30, 150, 252, 0.45)",
      },
    },
  },
  plugins: [],
} satisfies Config;
