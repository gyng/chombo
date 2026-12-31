import { EAST, isDragon, isTerminalOrHonor } from "./tiles";
import { TENHOU } from "./types";
import type {
  FuItem, Group, Hand, Limit, Payment, Reading, Rules, Score, Situation, Yakuman,
} from "./types";
import { isClosed, isPinfu } from "./yaku";

export function groupFu(group: Group, situation: Situation, rules: Rules): number {
  const { type, kind, open } = group;
  if (type === "run") return 0;
  if (type === "pair") {
    if (isDragon(kind)) return 2;
    const seat = kind === EAST + situation.seatWind;
    const round = kind === EAST + situation.roundWind;
    if (seat && round) return rules.doubleWindPairFu;
    return seat || round ? 2 : 0;
  }
  return 2 * (open ? 1 : 2) * (isTerminalOrHonor(kind) ? 2 : 1) * (type === "kan" ? 4 : 1);
}

/** Each source of fu, before rounding. */
export function fuItems(
  reading: Reading,
  hand: Hand,
  situation: Situation,
  rules: Rules,
): FuItem[] {
  if (reading.shape === "sevenPairs") return [{ reason: "sevenPairs", fu: 25 }];

  const items: FuItem[] = [{ reason: "base", fu: 20 }];
  for (const group of reading.groups) {
    const fu = groupFu(group, situation, rules);
    if (fu > 0) items.push({ reason: group.type === "pair" ? "pair" : "group", fu, group });
  }
  if (reading.wait !== "ryanmen" && reading.wait !== "shanpon") {
    items.push({ reason: "wait", fu: 2 });
  }
  const closed = isClosed(hand);
  if (situation.win === "tsumo") {
    if (!isPinfu(reading, hand, situation)) items.push({ reason: "tsumo", fu: 2 });
  } else if (closed) {
    items.push({ reason: "closedRon", fu: 10 });
  } else if (items.length === 1) {
    // A called hand never scores the bare 20, so it is lifted to 30.
    items.push({ reason: "openPinfu", fu: 10 });
  }
  return items;
}

export function roundFu(items: readonly FuItem[]): number {
  const fu = items.reduce((sum, item) => sum + item.fu, 0);
  return fu === 25 && items.length === 1 ? 25 : Math.ceil(fu / 10) * 10;
}

const LIMIT_BASE: Record<Limit, number> = {
  mangan: 2000,
  haneman: 3000,
  baiman: 4000,
  sanbaiman: 6000,
  yakuman: 8000,
};

export interface BasePoints {
  readonly base: number;
  readonly limit: Limit | null;
}

export function basePoints(han: number, fu: number, rules: Rules): BasePoints {
  const raw = fu * 2 ** (2 + han);
  let limit: Limit | null = null;
  if (han >= 13) limit = rules.countedLimit;
  else if (han >= 11) limit = "sanbaiman";
  else if (han >= 8) limit = "baiman";
  else if (han >= 6) limit = "haneman";
  // 1920 is exactly 4 han 30 fu and 3 han 60 fu.
  else if (han >= 5 || raw >= (rules.roundUpMangan ? 1920 : 2000)) limit = "mangan";
  return limit === null ? { base: raw, limit } : { base: LIMIT_BASE[limit], limit };
}

export function yakumanPoints(yakuman: readonly Yakuman[], rules: Rules): BasePoints {
  const times = yakuman.map((entry) => entry.times);
  const units = rules.stackYakuman ? times.reduce((sum, n) => sum + n, 0) : Math.max(...times);
  return { base: units * LIMIT_BASE.yakuman, limit: "yakuman" };
}

const roundUp = (points: number) => Math.ceil(points / 100) * 100;

export function payments(base: number, situation: Situation): { payment: Payment; total: number } {
  const honba = situation.honba ?? 0;
  const sticks = (situation.riichiSticks ?? 0) * 1000;
  const dealer = situation.seatWind === 0;
  if (situation.win === "ron") {
    const discarder = roundUp(base * (dealer ? 6 : 4)) + honba * 300;
    return { payment: { type: "ron", discarder }, total: discarder + sticks };
  }
  const fromDealer = roundUp(base * 2) + honba * 100;
  if (dealer) {
    return { payment: { type: "dealerTsumo", each: fromDealer }, total: fromDealer * 3 + sticks };
  }
  const others = roundUp(base) + honba * 100;
  return {
    payment: { type: "tsumo", dealer: fromDealer, others },
    total: fromDealer + others * 2 + sticks,
  };
}

/** One player's share of the points, step by step. */
export interface Share {
  readonly who: "discarder" | "everyone" | "dealer" | "others";
  /** How many times the base points. */
  readonly times: number;
  readonly exact: number;
  /** Rounded up to the next hundred. */
  readonly rounded: number;
  readonly honba: number;
}
export interface Workings {
  /** What fu and han come to before any limit, or null if the limit goes by han alone. */
  readonly raw: number | null;
  readonly base: number;
  readonly shares: readonly Share[];
  readonly sticks: number;
}

/** How a score came to its payments, to show the sum. */
export function workingsOf({ han, fu, yakuman }: Pick<Score, "han" | "fu" | "yakuman">, situation: Situation, rules: Rules = TENHOU): Workings {
  const { base } = yakuman.length > 0 ? yakumanPoints(yakuman, rules) : basePoints(han, fu, rules);
  const honba = situation.honba ?? 0, dealer = situation.seatWind === 0;
  const share = (who: Share["who"], times: number, each: number): Share =>
    ({ who, times, exact: base * times, rounded: roundUp(base * times), honba: honba * each });
  return {
    raw: yakuman.length > 0 || han >= 5 ? null : fu * 2 ** (2 + han), base,
    shares: situation.win === "ron" ? [share("discarder", dealer ? 6 : 4, 300)]
      : dealer ? [share("everyone", 2, 100)] : [share("dealer", 2, 100), share("others", 1, 100)],
    sticks: (situation.riichiSticks ?? 0) * 1000,
  };
}

/** Whether any hand under 5 han can come to this. Seven pairs is worth 2 han before anything else, and only a self-drawn pinfu has 20 fu. */
export function canBe(han: number, fu: number, win: Situation["win"]): boolean {
  if (fu === 20) return win === "tsumo" && han >= 2;
  if (fu === 25) return han >= (win === "tsumo" ? 3 : 2);
  // So many quads that there is always a second han.
  return !(fu === 110 && han === 1 && win === "tsumo");
}

/** What a hand pays when somebody has already counted it. The fu stop mattering at 5 han. */
export function scoreCounted(han: number, fu: number | null, situation: Situation, rules: Rules = TENHOU): Omit<Score, "reading" | "fuItems"> | null {
  if (han < 5 && fu === null) return null;
  const { base, limit } = basePoints(han, fu ?? 0, rules);
  return { yaku: [], yakuman: [], dora: { dora: 0, ura: 0, red: 0 }, han, fu: fu ?? 0, limit, ...payments(base, situation) };
}
