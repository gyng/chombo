import { useSyncExternalStore } from "react";
import type { Level } from "../board/light";
import { t } from "../i18n/i18n";
import { stored } from "./stored";

/** How much to draw at the table. Auto starts at the top and steps down on a phone that can't keep up. */
export const GRAPHICS = [["auto", t("Auto")], ["high", t("High")], ["medium", t("Medium")], ["low", t("Low")], ["flat", t("Flat")]] as const;
export type Graphics = (typeof GRAPHICS)[number][0];

/** What comes after each when it is too much. */
const LOWER = { high: "medium", medium: "low", low: "flat", flat: "flat" } as const;

interface Saved { readonly chosen: Graphics; /** How far down auto has gone. */ readonly auto: Level | "flat" }
const graphics = stored("chombo.graphics", (saved): Saved => {
  const { chosen, auto } = (saved ?? {}) as Partial<Saved>, known = (one: unknown): one is Graphics => GRAPHICS.some(([id]) => id === one);
  return { chosen: known(chosen) ? chosen : "auto", auto: auto && auto in LOWER ? auto : "high" };
});
export const useGraphics = () => useSyncExternalStore(graphics.watch, graphics.get);
/** Choosing auto again gives it a fresh start. */
export const changeGraphics = (chosen: Graphics) => graphics.set({ chosen, auto: "high" });
export const stepDown = () => { const now = graphics.get(); if (now.chosen === "auto") graphics.set({ ...now, auto: LOWER[now.auto] }); };
