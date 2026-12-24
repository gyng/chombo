import {
  countKinds, EAST, GREEN, isDragon, isHonor, isTerminal, isTerminalOrHonor, isWind, rankOf, RED,
  suitOf, WHITE,
} from "./tiles";
import type { Kind } from "./tiles";
import type {
  Group, Hand, Reading, Rules, Situation, Yaku, YakuId, Yakuman, YakumanId,
} from "./types";

export const isClosed = (hand: Hand): boolean =>
  hand.melds.every((meld) => meld.type === "closedKan");

const isTripletLike = (group: Group) => group.type === "triplet" || group.type === "kan";

/** Kinds that make a pair or triplet valuable for this player. */
export const isValueTile = (kind: Kind, { seatWind, roundWind }: Situation): boolean =>
  isDragon(kind) || kind === EAST + seatWind || kind === EAST + roundWind;

export const isPinfu = (reading: Reading, hand: Hand, situation: Situation): boolean =>
  reading.shape === "standard" &&
  hand.melds.length === 0 &&
  reading.wait === "ryanmen" &&
  reading.groups.every(
    (group) =>
      group.type === "run" || (group.type === "pair" && !isValueTile(group.kind, situation)),
  );

function hasEnd(group: Group): boolean {
  if (group.type !== "run") return isTerminalOrHonor(group.kind);
  return rankOf(group.kind) === 1 || rankOf(group.kind) === 7;
}

export function findYaku(
  reading: Reading,
  hand: Hand,
  situation: Situation,
  rules: Rules,
): Yaku[] {
  const found: Yaku[] = [];
  const add = (id: YakuId, han: number) => found.push({ id, han });
  const closed = isClosed(hand);
  /** Yaku worth one less once a set has been called. */
  const addReduced = (id: YakuId, han: number) => add(id, closed ? han : han - 1);

  const { groups } = reading;
  const kinds = allKinds(hand);
  const runs = groups.filter((group) => group.type === "run");
  const triplets = groups.filter(isTripletLike);
  const pair = groups.find((group) => group.type === "pair");

  if (situation.riichi === "single") add("riichi", 1);
  if (situation.riichi === "double") add("doubleRiichi", 2);
  if (situation.ippatsu) add("ippatsu", 1);
  if (closed && situation.win === "tsumo") add("tsumo", 1);
  if (situation.lastTile) add(situation.win === "tsumo" ? "haitei" : "houtei", 1);
  if (situation.afterKan) add("rinshan", 1);
  if (situation.robbedKan) add("chankan", 1);

  if (isPinfu(reading, hand, situation)) add("pinfu", 1);
  if ((closed || rules.openTanyao) && !kinds.some(isTerminalOrHonor)) add("tanyao", 1);

  for (const { kind } of triplets) {
    if (kind === EAST + situation.seatWind) add("seatWind", 1);
    if (kind === EAST + situation.roundWind) add("roundWind", 1);
    if (kind === WHITE) add("white", 1);
    if (kind === GREEN) add("green", 1);
    if (kind === RED) add("red", 1);
  }

  if (closed) {
    const copies = new Map<Kind, number>();
    for (const { kind } of runs) copies.set(kind, (copies.get(kind) ?? 0) + 1);
    const twins = [...copies.values()].reduce((sum, n) => sum + Math.floor(n / 2), 0);
    if (twins === 1) add("iipeikou", 1);
    if (twins === 2) add("ryanpeikou", 3);
  }

  const inThreeSuits = (sets: readonly Group[]) =>
    sets.some(
      ({ kind }) =>
        kind < 9 &&
        sets.some((other) => other.kind === kind + 9) &&
        sets.some((other) => other.kind === kind + 18),
    );
  if (inThreeSuits(runs)) addReduced("sanshoku", 2);
  if (inThreeSuits(triplets)) add("sanshokuDoukou", 2);
  if ([0, 9, 18].some((s) => [0, 3, 6].every((r) => runs.some(({ kind }) => kind === s + r)))) {
    addReduced("ittsu", 2);
  }

  if (reading.shape === "sevenPairs") add("chiitoitsu", 2);
  if (triplets.length === 4) add("toitoi", 2);
  if (triplets.filter((group) => !group.open).length === 3) add("sanankou", 2);
  if (groups.filter((group) => group.type === "kan").length === 3) add("sankantsu", 2);
  if (triplets.filter(({ kind }) => isDragon(kind)).length === 2 && pair && isDragon(pair.kind)) {
    add("shousangen", 2);
  }

  const hasHonor = kinds.some(isHonor);
  if (kinds.every(isTerminalOrHonor)) {
    add("honroutou", 2);
  } else if (runs.length > 0 && groups.every(hasEnd)) {
    if (hasHonor) addReduced("chanta", 2);
    else addReduced("junchan", 3);
  }

  const suits = new Set(kinds.filter((kind) => !isHonor(kind)).map(suitOf));
  if (suits.size === 1) {
    if (hasHonor) addReduced("honitsu", 3);
    else addReduced("chinitsu", 6);
  }
  return found;
}

const ALL_GREEN = new Set<Kind>([19, 20, 21, 23, 25, GREEN]);

export function findYakuman(
  reading: Reading,
  hand: Hand,
  situation: Situation,
  rules: Rules,
): Yakuman[] {
  const found: Yakuman[] = [];
  const add = (id: YakumanId, rare = false) =>
    found.push({ id, times: rare && rules.doubleYakuman ? 2 : 1 });

  if (situation.firstTurn) add(situation.seatWind === 0 ? "tenhou" : "chiihou");

  const winning = hand.winningTile.kind;
  const counts = countKinds(hand.concealed);
  if (reading.shape === "thirteenOrphans") {
    if (counts[winning] === 2) add("kokushi13", true);
    else add("kokushi");
    return found;
  }

  const kinds = allKinds(hand);
  const triplets = reading.groups.filter(isTripletLike);
  const pair = reading.groups.find((group) => group.type === "pair");

  if (triplets.length === 4 && triplets.every((group) => !group.open)) {
    if (reading.wait === "tanki") add("suuankouTanki", true);
    else add("suuankou");
  }
  if (triplets.filter(({ kind }) => isDragon(kind)).length === 3) add("daisangen");
  const winds = triplets.filter(({ kind }) => isWind(kind)).length;
  if (winds === 4) add("daisuushii", true);
  if (winds === 3 && pair && isWind(pair.kind)) add("shousuushii");
  if (kinds.every(isHonor)) add("tsuuiisou");
  if (kinds.every(isTerminal)) add("chinroutou");
  if (kinds.every((kind) => ALL_GREEN.has(kind))) add("ryuuiisou");
  if (reading.groups.filter((group) => group.type === "kan").length === 4) add("suukantsu");

  if (hand.melds.length === 0 && !isHonor(winning)) {
    const start = suitOf(winning) * 9;
    const suit = counts.slice(start, start + 9);
    const needed = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    const total = suit.reduce((sum, n) => sum + n, 0);
    if (total === 14 && suit.every((n, index) => n >= needed[index]!)) {
      const position = winning - start;
      // Waiting on all nine tiles means the winning tile is the spare one.
      if (suit[position]! > needed[position]!) add("chuuren9", true);
      else add("chuuren");
    }
  }
  return found;
}

function allKinds(hand: Hand): Kind[] {
  return [...hand.concealed, ...hand.melds.flatMap((meld) => meld.tiles)].map(({ kind }) => kind);
}
