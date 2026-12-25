import { t } from "../i18n/i18n";
import type { Score, YakumanId } from "../score/types";
import type { Outcome } from "../rulesets";
import { amount, doraName, limitName, lineName, plainName, yakuName } from "../look/names";
import type { Name } from "../look/names";
import type { RulesetId } from "../rulesets";
import type { Effect, Line } from "../sound/sound";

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
  ["neon", t("Neon city")], ["inferno", t("Inferno")], ["dragon", t("Dragon")], ["showdown", t("Anime showdown")], ["bowling", t("Bowling alley")],
  ["fever", t("Pachinko fever")], ["desktop", t("Old computer")], ["rocket", t("Moon launch")], ["duck", t("Giant duck")], ["cows", t("Cow abduction")],
  ["slides", t("Slideshow")], ["wolf", t("Airbrushed wolves")], ["roses", t("Good morning")],
  ["heist", t("Vault heist")], ["kaiju", t("Monster attack")], ["soap", t("Soap opera")],
  ["random", t("Surprise me")],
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
    cheers: [t("Split…"), t("Spare!"), t("Strike!"), t("Double strike!"), t("Turkey!"), t("Hambone!"), t("Perfect game!")],
  },
  fever: {
    opening: null, closing: [["slam", 0, 0.5], ["jackpot", 1, 0.45]], lead: 0,
    cheers: ["", t("Nice!"), t("Big win!"), t("Super win!"), t("Jackpot!"), t("Mega jackpot!"), t("FEVER!!")],
  },
  desktop: {
    opening: null, closing: [["slam", 0, 0.4], ["chime", 0, 0.6]], lead: 0,
    cheers: [t("Beep."), t("You win!"), t("You win!!"), t("Overflow!"), t("Not responding…"), t("Fatal win!"), t("Out of memory!!")],
  },
  rocket: {
    opening: "rolling", closing: [["launch", 0, 0.8], ["fanfare", 3, 0.4]], lead: 0.35,
    cheers: [t("Fizzle…"), t("Liftoff!"), t("In orbit!"), t("To the moon!"), t("Past the moon!"), t("To Mars!"), t("Lost in space!!")],
  },
  duck: {
    opening: "murmur", closing: [["quack", 0, 0.9], ["fire", 3, 0.4]], lead: 0.4,
    cheers: [t("Quack?"), t("Quack!"), t("Big quack!"), t("Bigger quack!"), t("Evacuate!"), t("Run!!"), t("All hail the duck!")],
  },
  cows: {
    opening: "beam", closing: [["moo", 0, 0.8], ["beam", 1, 0.5]], lead: 0.2,
    cheers: [t("Moo?"), t("Moo!"), t("Mooo!"), t("Udder chaos!"), t("Herd it all!"), t("Moo-ve over!"), t("Holy cow!!")],
  },
  slides: {
    opening: null, closing: [["applause", 0, 0.7]], lead: 0,
    cheers: [t("Any questions?"), t("Next slide!"), t("Great teamwork!"), t("Synergy!"), t("Record quarter!"), t("Slide 47 of 47!"), t("THE END!!")],
  },
  wolf: {
    opening: "rolling", closing: [["howl", 0, 0.8], ["lightning", 4, 0.4]], lead: 0.2,
    cheers: [t("Not bad, brother"), t("Born to ron"), t("Ride or die!"), t("Lone wolf!"), t("Full moon!"), t("Run with the pack!"), t("Legends never fold!!")],
  },
  roses: {
    opening: "sparkle", closing: [["harp", 0, 0.7]], lead: 0,
    cheers: [t("Good morning!"), t("Have a nice day!"), t("Share if you agree!"), t("Send to 10 friends!"), t("So blessed!"), t("Forwarded many times!"), t("Blessings to all!!")],
  },
  heist: {
    opening: "sneak", closing: [["vault", 0, 0.8]], lead: 0,
    cheers: [t("One coin…"), t("Easy money!"), t("Clean getaway!"), t("They took the lot!"), t("Perfect crime!"), t("Bank's empty!"), t("Crime of the century!!")],
  },
  kaiju: {
    opening: "roar", closing: [["slam", 0, 0.7], ["fanfare", 1, 0.4]], lead: 0,
    cheers: [t("It got bored…"), t("Go home!"), t("Kapow!"), t("City saved!"), t("Into orbit!"), t("Monster mash!"), t("Hero of the tiles!!")],
  },
  soap: {
    opening: "sting", closing: [["slap", 0, 0.8], ["lightning", 4, 0.4]], lead: 0,
    cheers: [t("How rude."), t("Slap!"), t("Betrayal!"), t("How could you?!"), t("Double slap!"), t("I want a divorce!"), t("To be continued!!")],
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
  /** Yakuman get their names spelled out, letter by letter, in place of being listed. */
  readonly names: readonly { readonly letters: string; readonly line: Line }[];
  readonly beats: readonly Beat[];
  readonly limit: { readonly letters: string; readonly line: Line | null; readonly name: Name } | null;
  readonly points: number;
  readonly style: PlayedStyle;
  readonly cheer: string;
  /** The three dragons hand gets its own three dragons. */
  readonly dragons: readonly number[] | undefined;
}

const LIMIT_LETTERS = { mangan: "満貫", haneman: "跳満", baiman: "倍満", sanbaiman: "三倍満", yakuman: "役満" } as const;

/** Without the kind of wait, which the list says. */
const NAME_LETTERS: Readonly<Record<YakumanId, string>> = {
  tenhou: "天和", chiihou: "地和", kokushi: "国士無双", kokushi13: "国士無双", suuankou: "四暗刻", suuankouTanki: "四暗刻",
  daisangen: "大三元", shousuushii: "小四喜", daisuushii: "大四喜", tsuuiisou: "字一色", chinroutou: "清老頭", ryuuiisou: "緑一色",
  chuuren: "九蓮宝燈", chuuren9: "九蓮宝燈", suukantsu: "四槓子",
};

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
    names: score.yakuman.map(({ id }) => ({ letters: NAME_LETTERS[id], line: id })),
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
    names: [],
    beats: lines.map(({ name, value }) => ({ name: lineName(rules, name), worth: amount(value, unit, rules), line: null, dora: /flower|season|animal/i.test(name) })),
    limit: { letters, line: null, name: { native: null, text: amount(total, unit, rules), lang: "en" } },
    cheer: MANNERS[style].cheers[tier] ?? "",
    dragons: lines.some(({ name }) => name.startsWith("Big three dragons")) ? THREE_DRAGONS : undefined,
  };
}

/** Made-up wins to try a style with, from modest to absurd. */
export const SIZES = [["small", "2,000"], ["big", "8,000"], ["huge", "16,000"], ["yakuman", t("Yakuman")]] as const;
export type Size = (typeof SIZES)[number][0];

export function sampleShow(style: StyleName, size: Size): Show {
  const common = [{ id: "riichi", han: 1 }, { id: "tanyao", han: 1 }] as const;
  const samples: Record<Size, Scored> = {
    small: { yaku: [{ id: "riichi", han: 1 }, { id: "pinfu", han: 1 }], yakuman: [], dora: { dora: 0, ura: 0, red: 0 }, limit: null, total: 2000 },
    big: { yaku: [...common, { id: "pinfu", han: 1 }], yakuman: [], dora: { dora: 2, ura: 0, red: 0 }, limit: "mangan", total: 8000 },
    huge: { yaku: [...common, { id: "pinfu", han: 1 }], yakuman: [], dora: { dora: 2, ura: 2, red: 1 }, limit: "baiman", total: 16000 },
    yakuman: { yaku: [], yakuman: [{ id: "daisangen", times: 1 }], dora: { dora: 0, ura: 0, red: 0 }, limit: "yakuman", total: 32000 },
  };
  return planShow(samples[size], "ron", 0, 0, style);
}

/** Hands worth what `sampleShow` says, with the winning tile last. */
export const SAMPLE_HANDS: Record<Size, string> = {
  small: "123m456m99p345s678s", big: "234m567m33p345s678s", huge: "234m567m33p340s678s", yakuman: "99m234p555z666z777z",
};
