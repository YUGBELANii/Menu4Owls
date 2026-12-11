import type { Config } from "tailwindcss";

export default {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#0a0a0a",
        panel: "#141414",
        panel2: "#1a1a1a",
        gold: "#d4a853",
        gold2: "#b88a2f",
        cream: "#f5efe6",
        muted: "#b9b2a7",
        danger: "#e05a5a",
        ok: "#5fb97a",
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(212,168,83,0.25), 0 10px 30px rgba(0,0,0,0.45)",
      },
      fontFamily: {
        display: ["'Playfair Display'", "Georgia", "serif"],
        body: ["'Inter'", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
