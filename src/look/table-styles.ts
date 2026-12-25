import { t } from "../i18n/i18n";

/** The cloth in the game. `near` and `far` are the page around it. */
export const TABLES = [["green", t("Green felt")], ["navy", t("Navy")], ["crimson", t("Crimson")], ["charcoal", t("Charcoal")], ["plum", t("Plum")], ["sakura", t("Sakura")]] as const;
export type TableStyle = (typeof TABLES)[number][0];
export const TABLE_COLORS: Record<TableStyle, { readonly cloth: string; readonly sheen: string; readonly near: string; readonly far: string }> = {
  green: { cloth: "#0a6242", sheen: "#5fd8a4", near: "#12573f", far: "#06261d" },
  navy: { cloth: "#14458a", sheen: "#78a8ff", near: "#163f78", far: "#071a36" },
  crimson: { cloth: "#8a1a26", sheen: "#ff8a80", near: "#6f1a24", far: "#2a070c" },
  charcoal: { cloth: "#3c4148", sheen: "#a9b4c2", near: "#33383f", far: "#121417" },
  plum: { cloth: "#552a7c", sheen: "#c79aff", near: "#47266a", far: "#1a0c2a" },
  sakura: { cloth: "#a04468", sheen: "#ffb7d0", near: "#7c3450", far: "#30101e" },
};

/** What goes up when somebody calls. */
export const CALL_STYLES = [["fire", t("Fire")], ["storm", t("Storm")], ["sakura", t("Sakura")], ["neon", t("Neon")], ["ink", t("Ink")]] as const;
export type CallStyle = (typeof CALL_STYLES)[number][0];
