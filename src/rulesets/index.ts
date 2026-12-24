import type { Wind } from "../score/tiles";
import { scoreChina } from "./china";
import type { ChinaWin } from "./china";
import { hongKongPoints, scoreHongKong } from "./hongkong";
import { sum } from "./shared";
import type { Line } from "./shared";
import { scoreSingapore } from "./singapore";
import { scoreTaiwan } from "./taiwan";

export type RulesetId = "riichi" | "hongkong" | "singapore" | "taiwan" | "china" | "american";
/** The ones scored by adding up what the hand holds. */
export type RegionalId = Exclude<RulesetId, "riichi" | "american">;

export const RULESETS = [
  ["riichi", "Riichi"], ["hongkong", "Hong Kong"], ["singapore", "Singapore"], ["taiwan", "Taiwan"],
  ["china", "China"], ["american", "American"],
] as const satisfies readonly (readonly [RulesetId, string])[];

const KEY = "chombo.rules";
export const savedRuleset = (): RulesetId => RULESETS.find(([id]) => id === localStorage.getItem(KEY))?.[0] ?? "riichi";
export const saveRuleset = (id: RulesetId) => localStorage.setItem(KEY, id);

/** A house rule, as a number to step or a switch between 0 and 1. */
export interface Setting {
  readonly key: string;
  readonly label: string;
  readonly start: number;
  readonly from: number;
  readonly to: number;
}

interface Regional {
  /** Sets in a full hand, besides the pair. */
  readonly sets: 4 | 5;
  readonly unit: string;
  readonly animals: boolean;
  /** Totals from which the win callout gets bigger. */
  readonly tiers: readonly [number, number, number, number, number, number];
  readonly settings: readonly Setting[];
}

export const REGIONAL: Record<RegionalId, Regional> = {
  hongkong: {
    sets: 4, unit: "faan", animals: false, tiers: [4, 6, 7, 8, 9, 10],
    settings: [
      { key: "minimum", label: "Least faan to win", start: 3, from: 0, to: 8 },
      { key: "limit", label: "Most faan paid", start: 10, from: 5, to: 13 },
      { key: "fullSpicy", label: "Full spicy (double every faan)", start: 0, from: 0, to: 1 },
    ],
  },
  singapore: {
    sets: 4, unit: "tai", animals: true, tiers: [2, 3, 4, 5, 7, 9],
    settings: [
      { key: "minimum", label: "Least tai to win", start: 1, from: 0, to: 5 },
      { key: "limit", label: "Most tai paid", start: 5, from: 3, to: 12 },
    ],
  },
  taiwan: {
    sets: 5, unit: "tai", animals: false, tiers: [4, 8, 12, 16, 20, 24],
    settings: [
      { key: "base", label: "Base (底)", start: 3, from: 0, to: 20 },
      { key: "each", label: "For each tai (台)", start: 1, from: 1, to: 10 },
    ],
  },
  china: {
    sets: 4, unit: "points", animals: false, tiers: [12, 16, 24, 32, 48, 64],
    settings: [{ key: "minimum", label: "Least points to win", start: 8, from: 0, to: 8 }],
  },
};

export type Settings = Readonly<Record<string, number>>;

export function savedSettings(id: RegionalId): Settings {
  let saved: Record<string, unknown> = {};
  try { saved = JSON.parse(localStorage.getItem(`${KEY}.${id}`) ?? "{}") as Record<string, unknown>; } catch { /* Start again. */ }
  return Object.fromEntries(REGIONAL[id].settings.map(({ key, start, from, to }) => {
    const value = saved[key];
    return [key, typeof value === "number" && value >= from && value <= to ? value : start];
  }));
}
export const saveSettings = (id: RegionalId, settings: Settings) => localStorage.setItem(`${KEY}.${id}`, JSON.stringify(settings));

export interface RegionalWin extends ChinaWin {
  /** Hands in a row the dealer has kept the deal. Only Taiwanese rules pay for it. */
  readonly repeats: number;
  readonly dealerDiscarded: boolean;
}

type Pays = readonly (readonly [who: string, amount: number])[];

export type Outcome =
  | {
      readonly ok: true; readonly lines: readonly Line[]; readonly total: number; readonly unit: string;
      /** The total was cut down to the most the table pays. */
      readonly capped: boolean;
      readonly pays: Pays; readonly collected: number; readonly tier: 0 | 1 | 2 | 3 | 4 | 5 | 6;
    }
  /** `complete` when the tiles make a hand, but it is worth too little to win. */
  | { readonly ok: false; readonly message: string; readonly complete?: boolean };

const SCORERS = { hongkong: scoreHongKong, singapore: scoreSingapore, taiwan: scoreTaiwan, china: scoreChina };

const plural = (count: number, unit: string) => `${count} ${count === 1 && unit === "points" ? "point" : unit}`;

export function scoreRegional(id: RegionalId, win: RegionalWin, settings: Settings): Outcome {
  const { unit, tiers } = REGIONAL[id];
  const found = SCORERS[id](win);
  if (found === null) return { ok: false, message: "These tiles do not make a complete hand." };
  const { selfDrawn, seatWind, flowers, repeats } = win;
  const earned = sum(found);
  const minimum = settings["minimum"] ?? 0;
  if (earned < minimum) {
    return { ok: false, complete: true, message: `Complete, but only ${plural(earned, unit)}. It needs ${minimum} to win.` };
  }

  let lines = found;
  let pays: Pays, collected: number;
  const limit = settings["limit"] ?? Infinity;
  if (id === "hongkong") {
    const points = hongKongPoints(Math.min(earned, limit), settings["fullSpicy"] === 1);
    pays = selfDrawn ? [["Everyone pays", points / 2]] : [["Discarder pays", points]];
    collected = selfDrawn ? points * 1.5 : points;
  } else if (id === "singapore") {
    const points = 2 ** Math.min(earned, limit);
    // Thirteen wonders is paid by everyone, as if it was drawn.
    const allPay = selfDrawn || found.some(({ name }) => name === "Thirteen wonders");
    pays = allPay ? [["Everyone pays", points * 2]] : [["Discarder pays", points * 2], ["Others pay", points]];
    collected = allPay ? points * 6 : points * 4;
  } else if (id === "china") {
    if (flowers.length > 0) {
      lines = [...found, { name: `Flowers ×${flowers.length}`, why: "One each. They don't count towards the minimum.", value: flowers.length }];
    }
    const points = sum(lines);
    pays = selfDrawn ? [["Everyone pays", 8 + points]] : [["Discarder pays", 8 + points], ["Others pay", 8]];
    collected = selfDrawn ? 3 * (8 + points) : 24 + points;
  } else {
    // The dealer wins and loses one tai more, and two more for each hand they have kept the deal.
    const extra = 1 + 2 * repeats;
    const dealer: Line[] = [
      { name: "Dealer", why: "Paid whenever the dealer wins or pays.", value: 1 },
      ...(repeats > 0 ? [{ name: `Dealer repeats ×${repeats}`, why: "Two for each hand the dealer has kept the deal.", value: 2 * repeats }] : []),
    ];
    const costs = (tai: number) => settings["base"]! + settings["each"]! * tai;
    if (seatWind === 0 || (!selfDrawn && win.dealerDiscarded)) lines = [...found, ...dealer];
    const all = sum(lines);
    if (!selfDrawn) pays = [["Discarder pays", costs(all)]];
    else if (seatWind === 0) pays = [["Everyone pays", costs(all)]];
    else pays = [["Dealer pays", costs(all + extra)], ["Others pay", costs(all)]];
    collected = !selfDrawn ? costs(all) : seatWind === 0 ? 3 * costs(all) : costs(all + extra) + 2 * costs(all);
  }
  const total = sum(lines);
  return {
    ok: true, lines, total, unit, pays, collected, capped: total > limit,
    tier: tiers.filter((from) => total >= from).length as 0 | 1 | 2 | 3 | 4 | 5 | 6,
  };
}

/** What a first-turn win is called, or null where it earns nothing. */
export function firstTurnName(id: RegionalId, selfDrawn: boolean, seatWind: Wind): string | null {
  const dealer = seatWind === 0;
  if (id === "hongkong") return selfDrawn && dealer ? "Heavenly hand" : !selfDrawn && !dealer ? "Earthly hand" : null;
  if (id !== "taiwan") return null;
  return selfDrawn ? (dealer ? "Heavenly hand" : "Earthly hand") : dealer ? null : "Human hand";
}

/** American hands and their values are on a card that is sold each year, so the player looks the value up. */
export function scoreAmerican(value: number, { selfDrawn, jokerless }: { selfDrawn: boolean; jokerless: boolean }): Outcome {
  const worth = value * (jokerless ? 2 : 1);
  return {
    ok: true, unit: "points", total: worth, capped: false,
    lines: [
      { name: "Value on the card", why: "Printed beside the hand on this year's card.", value },
      ...(jokerless ? [{ name: "Jokerless", why: "No jokers, so everyone pays double. Singles and pairs hands don't get this.", value }] : []),
    ],
    pays: selfDrawn ? [["Everyone pays", worth * 2]] : [["Discarder pays", worth * 2], ["Others pay", worth]],
    collected: worth * (selfDrawn ? 6 : 4),
    tier: [30, 35, 40, 50, 60, 75].filter((from) => value >= from).length as 0 | 1 | 2 | 3 | 4 | 5 | 6,
  };
}
