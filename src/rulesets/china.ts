import { meldGroup, splitSets, waitFor } from "../score/readings";
import { countKinds, isHonor, isTerminal, isTerminalOrHonor, isWind, rankOf, suitOf } from "../score/tiles";
import type { Kind } from "../score/tiles";
import type { Group, Hand } from "../score/types";
import { allTiles, best, flavorOf, isClosed, isKong, isNineGates, isTriplet, waitsOf, waysOf } from "./shared";
import type { Line, Way, Win } from "./shared";

// Mahjong Competition Rules, from the World Mahjong Organization's 2006 rulebook.

/** Name, points, and what it takes. */
const FANS = {
  bigFourWinds: ["Big four winds", 88, "Triplets of all four winds."],
  bigThreeDragons: ["Big three dragons", 88, "Triplets of all three dragons."],
  allGreen: ["All green", 88, "Only 2, 3, 4, 6 and 8 of bamboo, and green dragons."],
  nineGates: ["Nine gates", 88, "1112345678999 in one suit, waiting on all nine."],
  fourKongs: ["Four kongs", 88, "Four kongs."],
  sevenShiftedPairs: ["Seven shifted pairs", 88, "Seven pairs in a row in one suit."],
  thirteenOrphans: ["Thirteen orphans", 88, "One of every one, nine and honor, plus a pair."],
  allTerminals: ["All terminals", 64, "Only ones and nines."],
  littleFourWinds: ["Little four winds", 64, "Three wind triplets and a pair of the fourth."],
  littleThreeDragons: ["Little three dragons", 64, "Two dragon triplets and a pair of the third."],
  allHonors: ["All honors", 64, "Only winds and dragons."],
  fourConcealedPungs: ["Four concealed pungs", 64, "Four triplets made without another player's tile."],
  pureTerminalChows: ["Pure terminal chows", 64, "Two 123 and two 789 in one suit, with a pair of its fives."],
  quadrupleChow: ["Quadruple chow", 48, "The same run four times."],
  fourPureShiftedPungs: ["Four pure shifted pungs", 48, "Four triplets in a row in one suit."],
  fourShiftedChows: ["Four shifted chows", 32, "Four runs in one suit, each one or two higher than the last."],
  threeKongs: ["Three kongs", 32, "Three kongs."],
  terminalsAndHonors: ["All terminals and honors", 32, "Only ones, nines and honors."],
  sevenPairs: ["Seven pairs", 24, "Seven pairs."],
  greaterKnitted: ["Greater honors and knitted tiles", 24, "All seven honors, and seven tiles from a knitted straight."],
  allEvenPungs: ["All even pungs", 24, "Triplets and a pair of even numbers."],
  fullFlush: ["Full flush", 24, "One suit and nothing else."],
  pureTripleChow: ["Pure triple chow", 24, "The same run three times."],
  pureShiftedPungs: ["Pure shifted pungs", 24, "Three triplets in a row in one suit."],
  upperTiles: ["Upper tiles", 24, "Only 7, 8 and 9."],
  middleTiles: ["Middle tiles", 24, "Only 4, 5 and 6."],
  lowerTiles: ["Lower tiles", 24, "Only 1, 2 and 3."],
  pureStraight: ["Pure straight", 16, "123, 456 and 789 in one suit."],
  threeSuitedTerminalChows: ["Three-suited terminal chows", 16, "123 and 789 in two suits, with a pair of fives in the third."],
  pureShiftedChows: ["Pure shifted chows", 16, "Three runs in one suit, each one or two higher than the last."],
  allFives: ["All fives", 16, "A five in every set and the pair."],
  triplePung: ["Triple pung", 16, "The same triplet in all three suits."],
  threeConcealedPungs: ["Three concealed pungs", 16, "Three triplets made without another player's tile."],
  lesserKnitted: ["Lesser honors and knitted tiles", 12, "Fourteen different tiles: honors, and tiles from a knitted straight."],
  knittedStraight: ["Knitted straight", 12, "147, 258 and 369, each in a different suit."],
  upperFour: ["Upper four", 12, "Only 6 to 9."],
  lowerFour: ["Lower four", 12, "Only 1 to 4."],
  bigThreeWinds: ["Big three winds", 12, "Triplets of three winds."],
  mixedStraight: ["Mixed straight", 8, "123, 456 and 789, each in a different suit."],
  reversible: ["Reversible tiles", 8, "Only tiles that look the same upside down."],
  mixedTripleChow: ["Mixed triple chow", 8, "The same run in all three suits."],
  mixedShiftedPungs: ["Mixed shifted pungs", 8, "Three triplets in a row, each in a different suit."],
  chicken: ["Chicken hand", 8, "A hand that scores for nothing else."],
  lastTileDraw: ["Last tile draw", 8, "Drew the last tile of the wall."],
  lastTileClaim: ["Last tile claim", 8, "Won on the final discard."],
  replacement: ["Out with replacement tile", 8, "Won on the tile drawn after a kong."],
  robbingKong: ["Robbing the kong", 8, "Won on a tile being added to a pung."],
  twoConcealedKongs: ["Two concealed kongs", 8, "Two concealed kongs."],
  allPungs: ["All pungs", 6, "Four triplets or kongs."],
  halfFlush: ["Half flush", 6, "One suit plus honors."],
  mixedShiftedChows: ["Mixed shifted chows", 6, "Three runs, each one higher than the last and in a different suit."],
  allTypes: ["All types", 6, "All three suits, a wind and a dragon."],
  meldedHand: ["Melded hand", 6, "Every set called, and the pair finished by a discard."],
  twoDragonPungs: ["Two dragon pungs", 6, "Two dragon triplets."],
  mixedKongs: ["Concealed kong and melded kong", 6, "One of each."],
  outsideHand: ["Outside hand", 4, "A one, nine or honor in every set and the pair."],
  fullyConcealed: ["Fully concealed hand", 4, "Drew the winning tile yourself with nothing called."],
  twoMeldedKongs: ["Two melded kongs", 4, "Two melded kongs."],
  lastOfKind: ["Last tile", 4, "The other three of the winning tile were already on show."],
  dragonPung: ["Dragon pung", 2, "A triplet of dragons."],
  prevalentWind: ["Prevalent wind", 2, "A triplet of the round's wind."],
  seatWind: ["Seat wind", 2, "A triplet of your own wind."],
  concealedHand: ["Concealed hand", 2, "Nothing called, won on a discard."],
  allChows: ["All chows", 2, "Four runs and a pair without honors."],
  tileHog: ["Tile hog", 2, "All four of a tile, not as a kong."],
  doublePung: ["Double pung", 2, "The same triplet in two suits."],
  twoConcealedPungs: ["Two concealed pungs", 2, "Two triplets made without another player's tile."],
  concealedKong: ["Concealed kong", 2, "A concealed kong."],
  allSimples: ["All simples", 2, "No ones, nines or honors."],
  pureDoubleChow: ["Pure double chow", 1, "The same run twice."],
  mixedDoubleChow: ["Mixed double chow", 1, "The same run in two suits."],
  shortStraight: ["Short straight", 1, "Two runs that make six in a row."],
  twoTerminalChows: ["Two terminal chows", 1, "123 and 789 in one suit."],
  terminalPung: ["Pung of terminals or honors", 1, "A triplet of ones, nines, or winds that score for nothing else."],
  meldedKong: ["Melded kong", 1, "A melded kong."],
  voidedSuit: ["One voided suit", 1, "One suit missing."],
  noHonors: ["No honors", 1, "No winds or dragons."],
  edgeWait: ["Edge wait", 1, "Waiting only on the 3 of 123 or the 7 of 789."],
  closedWait: ["Closed wait", 1, "Waiting only on the middle of a run."],
  singleWait: ["Single wait", 1, "Waiting only on the pair."],
  selfDrawn: ["Self-drawn", 1, "Drew the winning tile yourself."],
} as const satisfies Record<string, readonly [string, number, string]>;
type Fan = keyof typeof FANS;

/** What each fan already takes for granted, so is not paid again. */
const IMPLIES: Partial<Record<Fan, readonly Fan[]>> = {
  bigFourWinds: ["bigThreeWinds", "allPungs", "prevalentWind", "seatWind"],
  bigThreeDragons: ["twoDragonPungs", "dragonPung"],
  nineGates: ["fullFlush", "concealedHand", "terminalPung", "noHonors"],
  fourKongs: ["singleWait", "allPungs"],
  sevenShiftedPairs: ["sevenPairs", "fullFlush", "concealedHand", "singleWait", "noHonors"],
  thirteenOrphans: ["allTypes", "concealedHand", "singleWait", "terminalsAndHonors", "outsideHand"],
  allTerminals: ["terminalsAndHonors", "allPungs", "outsideHand", "terminalPung", "noHonors"],
  littleFourWinds: ["bigThreeWinds"],
  littleThreeDragons: ["twoDragonPungs", "dragonPung"],
  allHonors: ["terminalsAndHonors", "allPungs", "outsideHand", "terminalPung"],
  fourConcealedPungs: ["allPungs", "concealedHand"],
  pureTerminalChows: ["sevenPairs", "fullFlush", "allChows", "noHonors"],
  quadrupleChow: ["tileHog"],
  fourPureShiftedPungs: ["allPungs"],
  terminalsAndHonors: ["allPungs", "outsideHand", "terminalPung"],
  twoConcealedKongs: ["twoConcealedPungs"],
  sevenPairs: ["concealedHand", "singleWait"],
  greaterKnitted: ["allTypes", "concealedHand", "singleWait"],
  allEvenPungs: ["allPungs", "allSimples", "noHonors"],
  fullFlush: ["noHonors"],
  upperTiles: ["upperFour", "noHonors"],
  middleTiles: ["allSimples", "noHonors"],
  lowerTiles: ["lowerFour", "noHonors"],
  threeSuitedTerminalChows: ["allChows", "noHonors"],
  allFives: ["allSimples", "noHonors"],
  lesserKnitted: ["allTypes", "concealedHand", "singleWait"],
  upperFour: ["noHonors"],
  lowerFour: ["noHonors"],
  reversible: ["voidedSuit"],
  lastTileDraw: ["selfDrawn"],
  replacement: ["selfDrawn"],
  robbingKong: ["lastOfKind"],
  meldedHand: ["singleWait"],
  fullyConcealed: ["selfDrawn"],
  allChows: ["noHonors"],
  allSimples: ["noHonors"],
};

/** Where players read the rules differently from the 2006 book. */
export interface Reading {
  readonly points?: Partial<Record<Fan, number>>;
  /** Hands that are always closed get Self-drawn, not Fully concealed hand. */
  readonly closedByNature?: boolean;
}

const CLOSED_BY_NATURE: readonly Fan[] = [
  "nineGates", "sevenShiftedPairs", "thirteenOrphans", "fourConcealedPungs", "sevenPairs", "greaterKnitted", "lesserKnitted",
];

const line = (fan: Fan, times: number, reading: Reading): Line => {
  const [name, usual, why] = FANS[fan];
  const points = reading.points?.[fan] ?? usual;
  return { name: times > 1 ? `${name} ×${times}` : name, why, value: points * times };
};

const GREEN_TILES = new Set([19, 20, 21, 23, 25, 32]);
const REVERSIBLE = new Set([9, 10, 11, 12, 13, 16, 17, 19, 21, 22, 23, 25, 26, 31]);

type Rank = { readonly suit: number; readonly at: number };
const place = ({ kind }: Group): Rank => ({ suit: suitOf(kind), at: rankOf(kind) });

/** How far apart sorted ranks are, or null if the steps differ. */
function stepOf(ranks: readonly number[]): number | null {
  const step = ranks[1]! - ranks[0]!;
  return ranks.every((rank, i) => i === 0 || rank - ranks[i - 1]! === step) ? step : null;
}

function describe(sets: readonly Rank[]) {
  const sorted = [...sets].sort((a, b) => a.at - b.at);
  const suits = new Set(sets.map(({ suit }) => suit)).size;
  return { ranks: sorted.map(({ at }) => at), step: stepOf(sorted.map(({ at }) => at)), suits };
}

function chowsTogether(sets: readonly Rank[]): Fan | null {
  const { ranks, step, suits } = describe(sets);
  if (sets.length === 4) {
    if (suits !== 1) return null;
    return step === 0 ? "quadrupleChow" : step === 1 || step === 2 ? "fourShiftedChows" : null;
  }
  if (sets.length === 3) {
    if (suits === 1) {
      return step === 0 ? "pureTripleChow" : step === 3 ? "pureStraight" : step === 1 || step === 2 ? "pureShiftedChows" : null;
    }
    if (suits !== 3) return null;
    return step === 0 ? "mixedTripleChow" : step === 3 ? "mixedStraight" : step === 1 ? "mixedShiftedChows" : null;
  }
  if (step === 0) return suits === 1 ? "pureDoubleChow" : "mixedDoubleChow";
  if (suits !== 1) return null;
  return step === 3 ? "shortStraight" : ranks[0] === 1 && ranks[1] === 7 ? "twoTerminalChows" : null;
}

function pungsTogether(sets: readonly Rank[]): Fan | null {
  const { step, suits } = describe(sets);
  if (sets.length === 4) return suits === 1 && step === 1 ? "fourPureShiftedPungs" : null;
  if (sets.length === 3) {
    if (suits === 1) return step === 1 ? "pureShiftedPungs" : null;
    return suits !== 3 ? null : step === 0 ? "triplePung" : step === 1 ? "mixedShiftedPungs" : null;
  }
  return step === 0 ? "doublePung" : null;
}

const worth = (fans: readonly Fan[]) => fans.reduce((total, fan) => total + FANS[fan][1], 0);

/**
 * The best set of fans made by combining sets. Once a set has been used, each
 * remaining set may be combined with it only once, so pairs never form a loop.
 */
function combine(sets: readonly Rank[], together: (sets: readonly Rank[]) => Fan | null): readonly Fan[] {
  const all = sets.length === 4 ? together(sets) : null;
  if (all) return [all];
  let most: readonly Fan[] = [];
  const consider = (joined: readonly number[], fans: readonly Fan[]) => {
    const group = sets.map((_, index) => (joined.includes(index) ? -1 : index));
    const found = [...fans];
    for (let a = 0; a < sets.length; a++) {
      for (let b = a + 1; b < sets.length; b++) {
        if (group[a] === group[b]) continue;
        const pair = together([sets[a]!, sets[b]!]);
        if (!pair) continue;
        found.push(pair);
        const from = group[b]!, to = group[a]!;
        group.forEach((value, index) => { if (value === from) group[index] = to; });
      }
    }
    if (worth(found) > worth(most)) most = found;
  };
  consider([], []);
  for (let a = 0; a < sets.length; a++) {
    for (let b = a + 1; b < sets.length; b++) {
      for (let c = b + 1; c < sets.length; c++) {
        const three = together([sets[a]!, sets[b]!, sets[c]!]);
        if (three) consider([a, b, c], [three]);
      }
    }
  }
  return most;
}

/** 147, 258 and 369 shared out between the suits, in all six ways. */
const KNITTED: readonly (readonly Kind[])[] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map((order) =>
  order.flatMap((from, suit) => [0, 3, 6].map((step) => suit * 9 + from + step)));

/** What makes the hand complete, for shapes other rulesets do not have. */
interface Special {
  readonly fans: readonly Fan[];
  /** Any ordinary set beside a knitted straight. */
  readonly sets: readonly Group[];
  /** The part of `sets` that was not called. */
  readonly concealed: readonly Group[];
  readonly pair: Kind | null;
}

function specialsOf(hand: Hand): Special[] {
  const { concealed, melds } = hand;
  const counts = countKinds(concealed);
  const found: Special[] = [];
  const nothing = { sets: [], concealed: [], pair: null };
  if (melds.length === 0 && counts.every((count) => count % 2 === 0)) {
    const kinds = counts.flatMap((count, kind) => (count > 0 ? [kind] : []));
    const run = kinds.length === 7 && !isHonor(kinds[0]!) && kinds[6]! - kinds[0]! === 6 && suitOf(kinds[0]!) === suitOf(kinds[6]!);
    found.push({ ...nothing, fans: [run ? "sevenShiftedPairs" : "sevenPairs"] });
  }
  for (const tiles of KNITTED) {
    const straight = tiles.every((kind) => counts[kind]! > 0);
    if (melds.length === 0 && counts.every((count, kind) => count === 0 || (count === 1 && (isHonor(kind) || tiles.includes(kind))))) {
      const every = counts.slice(27).every((count) => count === 1);
      found.push({ ...nothing, fans: [every ? "greaterKnitted" : "lesserKnitted", ...(straight ? ["knittedStraight" as const] : [])] });
    } else if (straight && melds.length <= 1) {
      const rest = counts.map((count, kind) => count - (tiles.includes(kind) ? 1 : 0));
      rest.forEach((count, pair) => {
        if (count < 2) return;
        rest[pair]! -= 2;
        for (const split of splitSets(rest)) {
          const concealed = split.map((set): Group => ({ ...set, open: false }));
          found.push({ fans: ["knittedStraight"], pair, concealed, sets: [...concealed, ...melds.map(meldGroup)] });
        }
        rest[pair]! += 2;
      });
    }
  }
  return found;
}

export interface ChinaWin extends Win {
  /** The other three of the winning tile were already showing. */
  readonly lastOfKind: boolean;
}

function linesFor(win: ChinaWin, way: Pick<Way, "sets" | "pair" | "shape" | "wait"> | null, special: Special | null, onlyWait: boolean, reading: Reading): readonly Line[] {
  const { hand, selfDrawn, seatWind, roundWind } = win;
  const tiles = allTiles(hand);
  const kinds = tiles.map(({ kind }) => kind);
  const flavor = flavorOf(tiles);
  const sets = way?.sets ?? special!.sets;
  const pair = way?.pair ?? special?.pair ?? null;
  const fans = new Map<Fan, number>();
  const add = (fan: Fan, when: boolean | number = true) => {
    if (Number(when) > 0) fans.set(fan, (fans.get(fan) ?? 0) + Number(when));
  };
  for (const fan of special?.fans ?? []) add(fan);
  add("thirteenOrphans", way?.shape === "thirteenOrphans");

  const standard = way !== null && way.shape === "standard";
  const triplets = sets.filter(isTriplet), runs = sets.filter((set) => !isTriplet(set));
  const winds = triplets.filter(({ kind }) => isWind(kind)), dragons = triplets.filter(({ kind }) => kind >= 31);
  add("bigFourWinds", winds.length === 4);
  add("littleFourWinds", winds.length === 3 && pair !== null && isWind(pair));
  add("bigThreeWinds", winds.length === 3 && !(pair !== null && isWind(pair)));
  add("bigThreeDragons", dragons.length === 3);
  add("littleThreeDragons", dragons.length === 2 && pair !== null && pair >= 31);
  add("twoDragonPungs", dragons.length === 2);
  add("dragonPung", dragons.length === 1);
  const isRound = ({ kind }: Group) => kind === 27 + roundWind, isSeat = ({ kind }: Group) => kind === 27 + seatWind;
  add("prevalentWind", winds.some(isRound));
  add("seatWind", winds.some(isSeat));
  add("terminalPung", triplets.filter((set) => isTerminal(set.kind) || (winds.length < 3 && winds.includes(set) && !isRound(set) && !isSeat(set))).length);

  // Kongs, and triplets made alone.
  const kongs = triplets.filter(isKong), hidden = kongs.filter(({ open }) => !open).length;
  if (kongs.length >= 3) add(kongs.length === 4 ? "fourKongs" : "threeKongs");
  else if (kongs.length === 2) add(hidden === 2 ? "twoConcealedKongs" : hidden === 1 ? "mixedKongs" : "twoMeldedKongs");
  else if (kongs.length === 1) add(hidden === 1 ? "concealedKong" : "meldedKong");
  const alone = triplets.filter(({ open }) => !open).length;
  if (alone >= 2) add(alone === 4 ? "fourConcealedPungs" : alone === 3 ? "threeConcealedPungs" : "twoConcealedPungs");

  // Runs and triplets that go together.
  const fives = pair !== null && !isHonor(pair) && rankOf(pair) === 5;
  const ends = standard && runs.length === 4 && fives && runs.every(({ kind }) => rankOf(kind) === 1 || rankOf(kind) === 7)
    ? new Set(runs.map(({ kind }) => kind)) : null;
  const suits = new Set(runs.map(({ kind }) => suitOf(kind)));
  const pairSuit = pair === null ? -1 : suitOf(pair);
  if (ends?.size === 2 && suits.size === 1 && suits.has(pairSuit) && runs.filter(({ kind }) => kind === runs[0]!.kind).length === 2) {
    add("pureTerminalChows");
  } else if (ends?.size === 4 && suits.size === 2 && !suits.has(pairSuit)) {
    add("threeSuitedTerminalChows");
  } else {
    for (const fan of combine(runs.map(place), chowsTogether)) add(fan);
  }
  for (const fan of combine(triplets.filter(({ kind }) => !isHonor(kind)).map(place), pungsTogether)) add(fan);
  add("allPungs", standard && triplets.length === 4);
  add("allChows", (standard ? runs.length === 4 : pair !== null && runs.length === 1) && !isHonor(pair!));

  // What the tiles have in common.
  const ranks = flavor.honors ? [] : kinds.map(rankOf);
  const within = (low: number, high: number) => ranks.length > 0 && ranks.every((rank) => rank >= low && rank <= high);
  add("allGreen", kinds.every((kind) => GREEN_TILES.has(kind)));
  add("nineGates", isNineGates(hand));
  add("allTerminals", flavor.allTerminals);
  add("allHonors", flavor.allHonors);
  add("terminalsAndHonors", flavor.terminalsAndHonors);
  add("fullFlush", flavor.oneSuit);
  add("halfFlush", flavor.halfSuit);
  add("allEvenPungs", standard && triplets.length === 4 && ranks.length > 0 && ranks.every((rank) => rank % 2 === 0));
  add("upperTiles", within(7, 9));
  add("middleTiles", within(4, 6));
  add("lowerTiles", within(1, 3));
  add("upperFour", within(6, 9));
  add("lowerFour", within(1, 4));
  add("reversible", kinds.every((kind) => REVERSIBLE.has(kind)));
  const reach = (set: Group) => (isTriplet(set) ? [set.kind] : [set.kind, set.kind + 1, set.kind + 2]);
  add("allFives", standard && fives && sets.every((set) => reach(set).some((kind) => !isHonor(kind) && rankOf(kind) === 5)));
  add("outsideHand", standard && isTerminalOrHonor(pair!) && sets.every((set) => reach(set).some(isTerminalOrHonor)));
  add("allSimples", !kinds.some(isTerminalOrHonor));
  add("noHonors", !flavor.honors);
  add("voidedSuit", flavor.suits === 2);
  add("allTypes", flavor.suits === 3 && kinds.some(isWind) && kinds.some((kind) => kind >= 31));
  const counts = countKinds(tiles);
  const inKong = new Set(kongs.map(({ kind }) => kind));
  add("tileHog", counts.filter((count, kind) => count === 4 && !inKong.has(kind)).length);

  // How it was won.
  const closed = isClosed(hand);
  add("lastTileDraw", win.lastTile && selfDrawn);
  add("lastTileClaim", win.lastTile && !selfDrawn);
  add("replacement", win.afterKong);
  add("robbingKong", win.robbedKong);
  // Your own called sets may already show the other three.
  const showing = hand.melds.filter(({ type }) => type !== "closedKan").flatMap((meld) => meld.tiles);
  add("lastOfKind", win.lastOfKind || showing.filter(({ kind }) => kind === hand.winningTile.kind).length === 3);
  add("fullyConcealed", closed && selfDrawn);
  add("concealedHand", closed && !selfDrawn);
  add("selfDrawn", selfDrawn);
  add("meldedHand", !selfDrawn && hand.melds.length === 4 && hand.melds.every(({ type }) => type !== "closedKan"));
  if (onlyWait) {
    const waits = way ? [way.shape === "standard" ? way.wait : null] : [
      special!.pair === hand.winningTile.kind ? "tanki" : null,
      ...special!.concealed.map((set) => waitFor(set, hand.winningTile.kind)),
    ];
    add("edgeWait", waits.includes("penchan"));
    add("closedWait", waits.includes("kanchan"));
    // Only one of them can be how the hand was finished, and all are worth the same.
    add("singleWait", waits.includes("tanki") && !fans.has("edgeWait") && !fans.has("closedWait"));
  }

  for (const [fan, implied] of Object.entries(IMPLIES) as [Fan, readonly Fan[]][]) {
    if (fans.has(fan)) for (const other of implied) fans.delete(other);
  }
  if (reading.closedByNature && fans.has("fullyConcealed") && CLOSED_BY_NATURE.some((fan) => fans.has(fan))) {
    fans.delete("fullyConcealed");
    add("selfDrawn", !fans.has("lastTileDraw") && !fans.has("replacement"));
  }
  if (fans.size === 0) add("chicken");
  return [...fans].map(([fan, times]) => line(fan, times, reading)).sort((a, b) => b.value - a.value);
}

const complete = (hand: Hand) => waysOf(hand, true).length > 0 || specialsOf(hand).length > 0;

/** Null when the tiles are not a complete hand. Flowers are extra, and don't count towards the minimum. */
export function scoreChina(win: ChinaWin, reading: Reading = {}): readonly Line[] | null {
  if (!complete(win.hand)) return null;
  // Seven pairs is one of the specials here, because four of a kind may count as two pairs.
  const ways = waysOf(win.hand, win.selfDrawn).filter(({ shape }) => shape !== "sevenPairs");
  const onlyWait = waitsOf(win.hand, complete).length === 1;
  return best([
    ...ways.map((way) => linesFor(win, way, null, onlyWait, reading)),
    ...specialsOf(win.hand).map((special) => linesFor(win, null, special, onlyWait, reading)),
  ]);
}
