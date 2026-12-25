import { t } from "../i18n/i18n";
/** The looks a tile can have. Their art is drawn by tools/make_tiles.py, and their colors on the page are in tiles.css. */
export const TILE_STYLES = [["classic", t("Classic")], ["midnight", t("Midnight")], ["brush", t("Brush")], ["numbers", t("Big numbers")], ["neon", t("Neon")], ["pixel", t("Pixel")]] as const;
export type TileStyle = (typeof TILE_STYLES)[number][0];

/** For tiles that aren't drawn by the page's own styles: the front, the sides and the back. */
export const TILE_COLORS: Record<TileStyle, { readonly face: string; readonly side: string; readonly back: string }> = {
  classic: { face: "#f4ecd9", side: "#e9dfc8", back: "#0b6b43" },
  midnight: { face: "#1d1e24", side: "#2a2b33", back: "#b9780c" },
  brush: { face: "#fbf1da", side: "#ecd9b0", back: "#8a5a2b" },
  numbers: { face: "#ffffff", side: "#e8ebf2", back: "#1c4fd0" },
  neon: { face: "#0d0b1a", side: "#1b1736", back: "#d01fa0" },
  pixel: { face: "#fffdf6", side: "#d3a98a", back: "#0c7a48" },
};

export const artOf = (style: TileStyle, name: string) => `tiles/${style === "classic" ? "" : `${style}/`}${name}.svg`;
export const sheetOf = (style: TileStyle) => `dragon/faces${style === "classic" ? "" : `-${style}`}.webp`;

/** Fetch a whole style, so that it is there without a signal too. The offline worker keeps whatever is fetched. */
export function keepArt(style: TileStyle) {
  const names = ["m", "p", "s"].flatMap((suit) => Array.from({ length: 10 }, (_, rank) => `${rank}${suit}`)).concat(Array.from({ length: 7 }, (_, i) => `${i + 1}z`));
  void Promise.all([...names.map((name) => artOf(style, name)), sheetOf(style)].map((path) => fetch(path))).catch(() => { /* Next time it is used. */ });
}
