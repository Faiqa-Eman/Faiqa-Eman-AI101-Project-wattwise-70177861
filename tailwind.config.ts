import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ww: {
          canvas: "rgb(var(--ww-bg-canvas-rgb) / <alpha-value>)",
          card: "rgb(var(--ww-bg-card-rgb) / <alpha-value>)",
          elevated: "rgb(var(--ww-bg-elevated-rgb) / <alpha-value>)",
          input: "rgb(var(--ww-bg-input-rgb) / <alpha-value>)",
          border: "rgb(var(--ww-border-subtle-rgb) / <alpha-value>)",
          "border-strong": "rgb(var(--ww-border-strong-rgb) / <alpha-value>)",
          lime: "rgb(var(--ww-lime-rgb) / <alpha-value>)",
          "lime-hover": "rgb(var(--ww-lime-hover-rgb) / <alpha-value>)",
          ink: "rgb(var(--ww-ink-rgb) / <alpha-value>)",
          // Keep alias `neon` pointing to `lime` so any token reference stays unified
          neon: "rgb(var(--ww-lime-rgb) / <alpha-value>)",
          "neon-ink": "rgb(var(--ww-ink-rgb) / <alpha-value>)",
          amber: "rgb(var(--ww-amber-rgb) / <alpha-value>)",
          "amber-bg": "rgb(var(--ww-amber-bg-rgb) / <alpha-value>)",
          danger: "rgb(var(--ww-danger-rgb) / <alpha-value>)",
          "danger-bg": "rgb(var(--ww-danger-bg-rgb) / <alpha-value>)",
          text: "rgb(var(--ww-text-primary-rgb) / <alpha-value>)",
          secondary: "rgb(var(--ww-text-secondary-rgb) / <alpha-value>)",
          muted: "rgb(var(--ww-text-muted-rgb) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        display: [
          "var(--font-display)",
          "Inter Tight",
          "Archivo Black",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        serif: [
          "var(--font-serif)",
          "Instrument Serif",
          "Georgia",
          "serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
