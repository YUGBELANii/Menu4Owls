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
        bg: "#1c1a17",
        panel: "#242019",
        panel2: "#2c2620",
        gold: "#e8a33d",
        gold2: "#c8892e",
        cream: "#f2ece2",
        muted: "#a89d8c",
        danger: "#d96a5f",
        ok: "#67c48a",
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(232,163,61,0.25), 0 10px 30px rgba(0,0,0,0.35)",
      },
      fontFamily: {
        display: ["'Fraunces'", "'Playfair Display'", "Georgia", "serif"],
        body: ["'Inter'", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
