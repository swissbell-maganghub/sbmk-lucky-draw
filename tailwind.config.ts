import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-geo)", "sans-serif"],
        anton: ["var(--font-anton)", "Impact", "sans-serif"],
        oswald: ["var(--font-oswald)", "sans-serif"],
        script: ["var(--font-script)", "cursive"],
        geo: ["var(--font-geo)", "sans-serif"],
        tech: ["var(--font-tech)", "sans-serif"],
        mono: ["var(--font-tech)", "ui-monospace", "monospace"],
      },
      animation: {
        spotlight: "spotlight 2s ease .45s 1 forwards",
      },
      keyframes: {
        spotlight: {
          "0%": {
            opacity: "0",
            transform: "translate(-72%, -62%) scale(0.5)",
          },
          "100%": {
            opacity: "1",
            transform: "translate(-50%,-40%) scale(1)",
          },
        },
      },
    },
  },
  plugins: [],
};
export default config;
