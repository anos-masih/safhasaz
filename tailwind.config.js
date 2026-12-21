/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "var(--ink)", soft: "var(--ink-soft)" },
        paper: { DEFAULT: "var(--paper)", edge: "var(--paper-edge)" },
        surface: "var(--surface)",
        line: "var(--line)",
        accent: { DEFAULT: "var(--accent)", deep: "var(--accent-deep)" },
        danger: "var(--danger)",
        border: "var(--line)",
        input: "var(--line)",
        ring: "var(--accent)",
        background: "var(--paper)",
        foreground: "var(--ink)",
        primary: { DEFAULT: "var(--accent)", foreground: "var(--accent-fg)" },
        secondary: { DEFAULT: "var(--paper-edge)", foreground: "var(--ink)" },
        muted: { DEFAULT: "var(--paper-edge)", foreground: "var(--ink-soft)" },
        popover: { DEFAULT: "var(--surface)", foreground: "var(--ink)" },
        card: { DEFAULT: "var(--surface)", foreground: "var(--ink)" },
      },
      fontFamily: {
        ui: ["Inter", "system-ui", "sans-serif"],
        nastaliq: ['"Noto Nastaliq Urdu"', "serif"],
      },
      borderRadius: {
        lg: "10px",
        md: "8px",
        sm: "6px",
      },
      boxShadow: {
        harfsaz: "var(--shadow)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
