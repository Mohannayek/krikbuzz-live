/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050B18",
          900: "#091326",
          850: "#0D1A33",
          800: "#112240",
          700: "#1A3054",
          600: "#24406E",
        },
        live: {
          DEFAULT: "#00E676",
          dim: "#00C853",
          glow: "rgba(0, 230, 118, 0.2)",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      keyframes: {
        pulseDot: {
          "0%, 100%": { opacity: "1", transform: "scale(1)" },
          "50%": { opacity: "0.4", transform: "scale(1.25)" },
        },
        slideIn: {
          "0%": { opacity: "0", transform: "translateY(-8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        flashScore: {
          "0%": { backgroundColor: "rgba(0, 230, 118, 0.28)" },
          "100%": { backgroundColor: "transparent" },
        },
      },
      animation: {
        "pulse-dot": "pulseDot 1.6s ease-in-out infinite",
        "slide-in": "slideIn 0.25s ease-out",
        "flash-score": "flashScore 0.9s ease-out",
      },
    },
  },
  plugins: [],
};
