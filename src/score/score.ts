import { basePoints, fuItems, payments, roundFu, yakumanPoints } from "./points";
import { readingsOf } from "./readings";
import { countKinds, doraFrom, isHonor, rankOf, tileName } from "./tiles";
import type { Tile } from "./tiles";
import type { Dora, Hand, Meld, Problem, Rules, Score, ScoreResult, Situation } from "./types";
import { TENHOU } from "./types";
import { findYaku, findYakuman, isClosed } from "./yaku";

/** Score a winning hand, using whichever reading of it pays most. */
export function scoreHand(hand: Hand, situation: Situation, rules: Rules = TENHOU): ScoreResult {
  const invalid = validate(hand, situation);
  if (invalid !== null) return { ok: false, ...invalid };

  const readings = readingsOf(hand, situation.win);
  if (readings.length === 0) {
    return fail("notWinningShape", "These tiles do not make a complete hand.");
  }

  const dora = countDora(hand, situation, rules);
  let best: { score: Score; base: number } | null = null;
  for (const reading of readings) {
    const yakuman = findYakuman(reading, hand, situation, rules);
    let candidate: { score: Score; base: number };
    if (yakuman.length > 0) {
      const { base, limit } = yakumanPoints(yakuman, rules);
      const paid = payments(base, situation);
      candidate = {
        base,
        score: { reading, yaku: [], yakuman, dora, han: 0, fu: 0, fuItems: [], limit, ...paid },
      };
    } else {
      const yaku = findYaku(reading, hand, situation, rules);
      // Dora add value but cannot make a hand winnable by themselves.
      if (yaku.length === 0) continue;
      const han = yaku.reduce((sum, y) => sum + y.han, 0) + dora.dora + dora.ura + dora.red;
      const items = fuItems(reading, hand, situation, rules);
      const fu = roundFu(items);
      const { base, limit } = basePoints(han, fu, rules);
      const paid = payments(base, situation);
      candidate = {
        base,
        score: { reading, yaku, yakuman, dora, han, fu, fuItems: items, limit, ...paid },
      };
    }
    if (best === null || beats(candidate, best)) best = candidate;
  }
  return best === null
    ? fail("noYaku", "This hand is complete but has no yaku, so it cannot win.")
    : { ok: true, score: best.score };
}

type Candidate = { score: Score; base: number };

function beats(a: Candidate, b: Candidate): boolean {
  if (a.base !== b.base) return a.base > b.base;
  if (a.score.han !== b.score.han) return a.score.han > b.score.han;
  return a.score.fu > b.score.fu;
}

function allTiles(hand: Hand): Tile[] {
  return [...hand.concealed, ...hand.melds.flatMap((meld) => meld.tiles)];
}

function countDora(hand: Hand, situation: Situation, rules: Rules): Dora {
  const tiles = allTiles(hand);
  const counts = countKinds(tiles);
  const matches = (indicators: readonly Tile[] = []) =>
    indicators.reduce((sum, { kind }) => sum + counts[doraFrom(kind)]!, 0);
  return {
    dora: matches(situation.doraIndicators),
    ura: situation.riichi && rules.uraDora ? matches(situation.uraIndicators) : 0,
    red: rules.redDora ? tiles.filter((tile) => tile.red).length : 0,
  };
}

const fail = (problem: Problem, message: string) => ({ ok: false, problem, message }) as const;

function isLegalMeld({ type, tiles }: Meld): boolean {
  const kinds = tiles.map(({ kind }) => kind).sort((a, b) => a - b);
  const first = kinds[0];
  if (first === undefined) return false;
  if (type === "chi") {
    const inSuit = !isHonor(first) && rankOf(first) <= 7;
    return inSuit && kinds.length === 3 && kinds.every((kind, index) => kind === first + index);
  }
  return kinds.length === (type === "pon" ? 3 : 4) && kinds.every((kind) => kind === first);
}

function validate(
  hand: Hand,
  situation: Situation,
): { problem: Problem; message: string } | null {
  const problem = (id: Problem, message: string) => ({ problem: id, message });

  if (!hand.melds.every(isLegalMeld)) {
    return problem("badMeld", "A called set is not a legal chi, pon or kan.");
  }
  const expected = 14 - hand.melds.length * 3;
  if (hand.concealed.length !== expected) {
    return problem(
      "tileCount",
      `Expected ${expected} tiles outside called sets, but there are ${hand.concealed.length}.`,
    );
  }
  const { winningTile } = hand;
  if (!hand.concealed.some((t) => t.kind === winningTile.kind && t.red === winningTile.red)) {
    return problem("winningTileMissing", `The winning tile ${tileName(winningTile)} is not in the hand.`);
  }

  const visible = [
    ...allTiles(hand),
    ...(situation.doraIndicators ?? []),
    ...(situation.uraIndicators ?? []),
  ];
  const extra = countKinds(visible).findIndex((count) => count > 4);
  if (extra >= 0) {
    return problem("tooManyCopies", `There are more than four ${tileName({ kind: extra, red: false })}.`);
  }
  if (visible.some((tile) => tile.red && (isHonor(tile.kind) || rankOf(tile.kind) !== 5))) {
    return problem("badRedFive", "Only fives can be red.");
  }

  const contradiction = contradictionIn(hand, situation);
  return contradiction === null ? null : problem("badSituation", contradiction);
}

/** Win conditions that cannot be true together. */
function contradictionIn(hand: Hand, s: Situation): string | null {
  const hasKan = hand.melds.some(({ type }) => type === "openKan" || type === "closedKan");
  if (s.riichi && !isClosed(hand)) return "A hand with called sets cannot declare riichi.";
  if (s.ippatsu && !s.riichi) return "Ippatsu needs riichi.";
  if (s.afterKan && s.win !== "tsumo") return "A win after a kan is a self-draw.";
  if (s.afterKan && !hasKan) return "A win after a kan needs a kan in the hand.";
  if (s.afterKan && s.ippatsu) return "A kan ends ippatsu.";
  if (s.afterKan && s.lastTile) return "The replacement tile after a kan is not the last tile.";
  if (s.robbedKan && s.win !== "ron") return "Robbing a kan is a win by ron.";
  if (s.robbedKan && s.lastTile) return "No kan can be made on the last tile.";
  if (s.firstTurn && s.win !== "tsumo") return "A first-turn win must be a self-draw.";
  if (s.firstTurn && (hand.melds.length > 0 || s.riichi || s.lastTile)) {
    return "A first-turn win cannot follow a call, riichi or the last tile.";
  }
  return null;
}
