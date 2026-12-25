import type { Score } from "../score/types";
import type { Outcome } from "../rulesets";
import { amount, doraName, limitName, lineName, plainName, yakuName } from "../app/names";
import type { Name } from "../app/names";
import type { RulesetId } from "../rulesets";
import type { Effect, Line } from "./sound";

/** How far to go. 1 is a respectable win and 2 is a big one. */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Points for the hand itself. Honba and riichi sticks don't make it any grander. */
export function tierOf(points: number, yakuman: boolean): Tier {
  if (yakuman) return 6;
  // 3,900 and 7,700 are what players call "four thousand" and "eight thousand" hands.
  const steps = [3900, 7700, 12000, 16000, 24000];
  return steps.filter((step) => points >= step).length as Tier;
}

/** From cool to silly. The last one picks for you. */
export const STYLES = [
  ["neon", "Neon city"], ["inferno", "Inferno"], ["dragon", "Pixel dragon"], ["showdown", "Anime showdown"], ["bowling", "Bowling alley"],
  ["fever", "Pachinko fever"], ["random", "Surprise me"],
] as const;
export type StyleName = (typeof STYLES)[number][0];
export type PlayedStyle = Exclude<StyleName, "random">;

const STYLE_KEY = "chombo.style";
export const savedStyle = (): StyleName => STYLES.find(([name]) => name === localStorage.getItem(STYLE_KEY))?.[0] ?? "inferno";
export const saveStyle = (style: StyleName) => localStorage.setItem(STYLE_KEY, style);

interface Manner {
  /** Played as the call goes up. */
  readonly opening: Effect | null;
  /** Played with the points, from this level up. */
  readonly closing: readonly (readonly [effect: Effect, from: Tier, volume: number])[];
  /** Seconds from the closing sounds to the last word landing. */
  readonly lead: number;
  /** Something to say about the win, by level. */
  readonly cheers: readonly string[];
}
export const MANNERS: Record<PlayedStyle, Manner> = {
  neon: { opening: null, closing: [["synth", 0, 0.7], ["lightning", 4, 0.4]], lead: 0, cheers: [] },
  inferno: { opening: null, closing: [["slam", 0, 0.55], ["fire", 2, 0.55], ["lightning", 4, 0.55], ["blast", 6, 0.8]], lead: 0, cheers: [] },
  dragon: { opening: null, closing: [["slam", 0, 0.5], ["roar", 0, 0.6], ["fire", 1, 0.55], ["lightning", 4, 0.5], ["blast", 6, 0.7]], lead: 0, cheers: [] },
  showdown: { opening: "murmur", closing: [["sting", 0, 0.7], ["lightning", 2, 0.6]], lead: 0, cheers: [] },
  bowling: {
    opening: "rolling", closing: [["strike", 0, 0.8], ["fanfare", 2, 0.45]], lead: 0.55,
    cheers: ["Split…", "Spare!", "Strike!", "Double strike!", "Turkey!", "Hambone!", "Perfect game!"],
  },
  fever: {
    opening: null, closing: [["slam", 0, 0.5], ["jackpot", 1, 0.45]], lead: 0,
    cheers: ["", "Nice!", "Big win!", "Super win!", "Jackpot!", "Mega jackpot!", "FEVER!!"],
  },
};

export interface Beat {
  readonly name: Name;
  readonly worth: string;
  /** Only the Japanese names have been recorded. */
  readonly line: Line | null;
  readonly dora: boolean;
}

export interface Show {
  readonly tier: Tier;
  readonly call: { readonly letters: string; readonly line: Line | null };
  readonly beats: readonly Beat[];
  readonly limit: { readonly letters: string; readonly line: Line | null; readonly name: Name } | null;
  readonly points: number;
  readonly style: PlayedStyle;
  readonly cheer: string;
  /** The three dragons hand gets its own three dragons. */
  readonly dragons: readonly number[] | undefined;
}

const LIMIT_LETTERS = { mangan: "満貫", haneman: "跳満", baiman: "倍満", sanbaiman: "三倍満", yakuman: "役満" } as const;

const THREE_DRAGONS = [0xf2f2f2, 0x10a050, 0xd01818];

function settle(chosen: StyleName): PlayedStyle {
  const real = STYLES.map(([name]) => name).filter((name): name is PlayedStyle => name !== "random");
  return chosen === "random" ? real[Math.floor(Math.random() * real.length)]! : chosen;
}

type Scored = Pick<Score, "yaku" | "yakuman" | "dora" | "limit" | "total">;

export function planShow(score: Scored, win: "ron" | "tsumo", honba: number, sticks: number, chosen: StyleName): Show {
  const style = settle(chosen);
  const yakuman = score.yakuman.length > 0;
  const tier = tierOf(score.total - honba * 300 - sticks * 1000, yakuman || score.limit === "yakuman");
  const limit = yakuman ? "yakuman" : score.limit;
  const doraBeats = ([["dora", "dora", score.dora.dora], ["ura", "ura", score.dora.ura], ["red", "red5", score.dora.red]] as const)
    .filter(([, , han]) => han > 0 && !yakuman)
    .map(([name, line, han]): Beat => ({ name: doraName(name), line, worth: amount(han, "han"), dora: true }));
  return {
    tier,
    call: win === "ron" ? { letters: "ロン", line: "ron" } : { letters: "ツモ", line: "tsumo" },
    beats: [
      ...score.yakuman.map(({ id, times }): Beat => ({
        name: yakuName(id), line: id, worth: `${times === 1 ? "" : `${times}× `}${plainName(limitName("yakuman"))}`, dora: false,
      })),
      ...score.yaku.map(({ id, han }): Beat => ({
        name: yakuName(id), line: id === "tsumo" ? "menzenTsumo" : id, worth: amount(han, "han"), dora: false,
      })),
      ...doraBeats,
    ],
    limit: limit && { letters: LIMIT_LETTERS[limit], line: limit, name: limitName(limit) },
    points: score.total,
    style,
    cheer: MANNERS[style].cheers[tier] ?? "",
    dragons: score.yakuman.some(({ id }) => id === "daisangen") ? THREE_DRAGONS : undefined,
  };
}

/** The same for the other rulesets, which call a win 胡 or 自摸. */
export function planOutcome(rules: RulesetId, outcome: Extract<Outcome, { ok: true }>, selfDrawn: boolean, chosen: StyleName): Show {
  const { lines, total, unit, collected, tier } = outcome;
  const style = settle(chosen);
  const letters = selfDrawn ? "自摸" : "胡";
  return {
    tier, style, points: collected,
    call: { letters, line: null },
    beats: lines.map(({ name, value }) => ({ name: lineName(rules, name), worth: amount(value, unit, rules), line: null, dora: /flower|season|animal/i.test(name) })),
    limit: { letters, line: null, name: { native: null, text: amount(total, unit, rules), lang: "en" } },
    cheer: MANNERS[style].cheers[tier] ?? "",
    dragons: lines.some(({ name }) => name.startsWith("Big three dragons")) ? THREE_DRAGONS : undefined,
  };
}

/** A made-up win, to see what a style looks like. */
export function sampleShow(style: StyleName, yakuman: boolean): Show {
  const nothing = { dora: 0, ura: 0, red: 0 };
  return planShow({
    yaku: yakuman ? [] : [{ id: "riichi", han: 1 }, { id: "tanyao", han: 1 }, { id: "pinfu", han: 1 }],
    yakuman: yakuman ? [{ id: "daisangen", times: 1 }] : [],
    dora: yakuman ? nothing : { dora: 2, ura: 0, red: 0 },
    limit: yakuman ? "yakuman" : "mangan", total: yakuman ? 32000 : 8000,
  }, "ron", 0, 0, style);
}
