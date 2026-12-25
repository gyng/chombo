import { t } from "../i18n/i18n";
import { flushSync } from "react-dom";

/** What a theme is made of. tokens.css mixes every other shade from these. */
export interface Colors {
  readonly paper: string;
  readonly ink: string;
  /** The main button, and what is written on it. */
  readonly key: string;
  readonly onKey: string;
}
export interface ThemeOption {
  readonly id: string;
  readonly name: string;
  /** Undefined follows the phone. */
  readonly dark?: boolean;
  readonly colors: Colors;
  /** For a dark phone, where the theme follows it. */
  readonly night?: Colors;
  readonly radius?: "large" | "full";
}
const theme = (id: string, name: string, dark: boolean, paper: string, ink: string, key: string, onKey: string): ThemeOption =>
  ({ id, name: t(name), dark, colors: { paper, ink, key, onKey } });

/** Radix's own grays, so these two only need colors for their little pictures. */
const LIGHT = theme("light", "Light", false, "#ffffff", "#202020", "#202020", "#ffffff");
const DARK = theme("dark", "Dark", true, "#111111", "#eeeeee", "#eeeeee", "#111111");

const both = (id: string, name: string, radius: "large" | "full", colors: Colors, night: Colors): ThemeOption => ({ id, name: t(name), radius, colors, night });

export const THEME_GROUPS: readonly (readonly [name: string, themes: readonly ThemeOption[]])[] = [
  [t("Phone"), [
    both("ios", "iPhone", "large",
      { paper: "#f2f2f7", ink: "#111113", key: "#0062cc", onKey: "#ffffff" }, { paper: "#000000", ink: "#f5f5f7", key: "#0a6fe0", onKey: "#ffffff" }),
    both("android", "Android", "full",
      { paper: "#fef7ff", ink: "#1d1b20", key: "#6750a4", onKey: "#ffffff" }, { paper: "#141218", ink: "#e6e0e9", key: "#d0bcff", onKey: "#381e72" }),
  ]],
  [t("Colors"), [
    theme("paper", "Paper", false, "#f6efe0", "#3a2d1c", "#8a4b20", "#ffffff"),
    theme("sky", "Sky", false, "#edf5fb", "#12303f", "#0b6aa8", "#ffffff"),
    theme("mint", "Mint", false, "#ebf6ef", "#14352a", "#1b7350", "#ffffff"),
    theme("midnight", "Midnight", true, "#0e1526", "#dfe7fb", "#8fb2ff", "#0b1224"),
    theme("plum", "Plum", true, "#1f1526", "#f0e3f5", "#dba3f0", "#1f1030"),
    theme("coffee", "Coffee", true, "#1f1714", "#f0e4da", "#e0a878", "#20140c"),
  ]],
  [t("Fun"), [
    theme("felt", "Green felt", true, "#0c4430", "#f9f4e0", "#ffcf5c", "#2b1d00"),
    theme("gate", "Red gate", true, "#6e1212", "#ffefe0", "#ffd27a", "#3a0a05"),
    theme("sakura", "Sakura", false, "#ffeaf1", "#571f38", "#b92d64", "#ffffff"),
    theme("arcade", "Arcade", true, "#120726", "#f4e5ff", "#ff5ecb", "#24001c"),
    theme("kopitiam", "Kopitiam", false, "#f4eed6", "#17402f", "#a5341f", "#ffffff"),
    theme("pocket", "Pocket game", false, "#c9d4a6", "#1b2613", "#35472a", "#eaf2cf"),
    theme("terminal", "Terminal", true, "#050a06", "#7dff9b", "#7dff9b", "#03140a"),
  ]],
];
export const BASIC = { light: LIGHT, dark: DARK };
const ALL = [LIGHT, DARK, ...THEME_GROUPS.flatMap(([, themes]) => themes)];

const KEY = "chombo.theme";
const phone = matchMedia("(prefers-color-scheme: dark)");
const saved = (): string => {
  try {
    const { id } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { id?: unknown };
    return ALL.find((option) => option.id === id)?.id ?? "system";
  } catch {
    return "system";
  }
};
let chosen = saved();
const watching = new Set<() => void>();

/** "system", or the id of a theme. */
export const chosenTheme = () => chosen;
export const themeName = (id: string) => ALL.find((option) => option.id === id)?.name ?? t("System");
export const isDark = () => ALL.find(({ id }) => id === chosen)?.dark ?? phone.matches;
export const radius = () => ALL.find(({ id }) => id === chosen)?.radius ?? "medium";

function paint() {
  const root = document.documentElement;
  const option = ALL.find((option) => option.id === chosen) ?? (phone.matches ? DARK : LIGHT);
  const { id } = option;
  const colors = (phone.matches && option.night) || option.colors;
  const tinted = id !== "light" && id !== "dark";
  root.dataset["theme"] = id;
  if (tinted) root.dataset["tint"] = isDark() ? "dark" : "light";
  else delete root.dataset["tint"];
  for (const [name, value] of Object.entries({ "--paper": colors.paper, "--ink": colors.ink, "--key": colors.key, "--on-key": colors.onKey })) {
    if (tinted) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
  root.style.colorScheme = isDark() ? "dark" : "light";
  // Shows where the page is pulled past its end, and around the notch.
  root.style.background = colors.paper;
  document.querySelectorAll("meta[name=theme-color]").forEach((meta) => meta.setAttribute("content", colors.paper));
}
const changed = () => {
  paint();
  watching.forEach((tell) => tell());
};
paint();
phone.addEventListener("change", changed);

export const watchTheme = (tell: () => void) => {
  watching.add(tell);
  return () => { watching.delete(tell); };
};

let spreading = false;

/** The new colors spread from the place that was tapped, where the browser can. */
export function changeTheme(id: string, x = innerWidth / 2, y = innerHeight / 2) {
  const apply = () => {
    chosen = id;
    const { dark, colors, night } = ALL.find((option) => option.id === id) ?? {};
    // index.html paints with these before any script has loaded.
    if (colors) localStorage.setItem(KEY, JSON.stringify({ id, dark, paper: colors.paper, night: night?.paper }));
    else localStorage.removeItem(KEY);
    flushSync(changed);
  };
  // Starting again before the last has finished can crash Chrome, so quick changes just happen.
  if (spreading || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  spreading = true;
  const spread = document.startViewTransition(apply);
  spread.finished.finally(() => { spreading = false; });
  spread.ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
    { duration: 420, easing: "cubic-bezier(0.3, 0, 0.3, 1)", pseudoElement: "::view-transition-new(root)" },
  )).catch(() => { /* Another one was picked before it began. */ });
}
