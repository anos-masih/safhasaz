export type ThemeId = "mono" | "slate" | "emerald" | "pitchblack";

export const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: "mono", label: "Monochrome (B&W)", swatch: "#171717" },
  { id: "slate", label: "Midnight Slate", swatch: "#1e293b" },
  { id: "pitchblack", label: "Pitch Black", swatch: "#000000" },
  { id: "emerald", label: "Emerald Ink", swatch: "#0f5c54" },
];

const KEY = "safhasaz.theme";

export function getTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(KEY) as ThemeId | null;
    if (saved === "mono" || saved === "slate" || saved === "emerald") return saved;
  } catch {}
  return "mono";
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(KEY, id);
  window.dispatchEvent(new CustomEvent("safhasaz-theme", { detail: id }));
  } catch {}
}
