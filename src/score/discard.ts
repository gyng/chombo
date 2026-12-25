import { scoreHand } from "./score";
import { countKinds, doraFrom, isHonor, isTerminalOrHonor, KINDS } from "./tiles";
import type { Kind, Tile } from "./tiles";
import type { Hand, Meld, Situation } from "./types";

/** How many tiles a hand is from being ready: 0 is ready, -1 is complete. */
export function stepsToReady(counts: readonly number[], melds: number): number {
  let best = standardSteps(counts, melds);
  if (melds === 0) {
    let kinds = 0, pairs = 0, ends = 0, endPair = 0;
    for (let kind = 0; kind < KINDS; kind++) {
      const count = counts[kind]!;
      if (count === 0) continue;
      kinds++;
      if (count >= 2) pairs++;
      if (isTerminalOrHonor(kind)) { ends++; if (count >= 2) endPair = 1; }
    }
    best = Math.min(best, 6 - pairs + Math.max(0, 7 - kinds), 13 - ends - endPair);
  }
  return best;
}

/**
 * The most unfinished sets one suit can hold, at [pair][sets]: with or without the hand's pair, and by
 * finished sets. An unfinished set is a pair or two tiles of a run. -1 where it can't be done.
 */
type Suit = readonly (readonly number[])[];
const suits = new Map<string, Suit>();

function suitOf(counts: readonly number[], runs: boolean): Suit {
  const key = counts.join("") + (runs ? "r" : "");
  const known = suits.get(key);
  if (known) return known;
  const best = [[-1, -1, -1, -1, -1], [-1, -1, -1, -1, -1]];
  const first = counts.findIndex((count) => count > 0);
  if (first < 0) best[0]![0] = 0;
  else {
    const take = (tiles: readonly number[], pair: number, set: number, partial: number) => {
      const rest = [...counts];
      for (const at of tiles) if (--rest[at]! < 0) return;
      suitOf(rest, runs).forEach((row, h) => row.forEach((most, n) => {
        if (most < 0 || h + pair > 1 || n + set > 4) return;
        best[h + pair]![n + set] = Math.max(best[h + pair]![n + set]!, most + partial);
      }));
    };
    take([first], 0, 0, 0);
    take([first, first], 1, 0, 0);
    take([first, first], 0, 0, 1);
    take([first, first, first], 0, 1, 0);
    if (runs) {
      if (first + 1 < counts.length) take([first, first + 1], 0, 0, 1);
      if (first + 2 < counts.length) {
        take([first, first + 2], 0, 0, 1);
        take([first, first + 1, first + 2], 0, 1, 0);
      }
    }
  }
  suits.set(key, best);
  return best;
}

function standardSteps(counts: readonly number[], melds: number): number {
  let all: Suit = [[0, -1, -1, -1, -1], [-1, -1, -1, -1, -1]];
  for (const start of [0, 9, 18, 27]) {
    const suit = suitOf(counts.slice(start, start + 9), start < 27);
    const next = [[-1, -1, -1, -1, -1], [-1, -1, -1, -1, -1]];
    all.forEach((row, h) => row.forEach((most, n) => {
      if (most >= 0) suit.forEach((other, h2) => other.forEach((more, n2) => {
        if (more >= 0 && h + h2 <= 1 && n + n2 <= 4) next[h + h2]![n + n2] = Math.max(next[h + h2]![n + n2]!, most + more);
      }));
    }));
    all = next;
  }
  let best = 8;
  // Only four sets fit in a hand, so unfinished ones beyond that don't help.
  all.forEach((row, pair) => row.forEach((partial, n) => {
    const sets = n + melds;
    if (partial >= 0 && sets <= 4) best = Math.min(best, 8 - 2 * sets - Math.min(partial, 4 - sets) - pair);
  }));
  return best;
}

export interface Discard {
  /** Where the tile is in the hand. */
  readonly index: number;
  readonly tile: Tile;
  /** Steps from ready once it is gone. 0 is ready to win. */
  readonly steps: number;
  /** The kinds that bring the hand a step closer, and how many of them have not been seen. */
  readonly useful: readonly { readonly kind: Kind; readonly left: number }[];
  readonly left: number;
  /** How many dora go with it, red fives included. */
  readonly dora: number;
  /** Ready, but with called sets and no yaku on any wait, so it could not win. */
  readonly noYaku: boolean;
}

/**
 * Every different discard from a hand that has just drawn, best first: fewest steps, then most useful tiles.
 * It only knows the tiles it is given. It cannot tell which discard is safe.
 */
export function rankDiscards(
  concealed: readonly Tile[], melds: readonly Meld[], indicators: readonly Tile[], situation: Pick<Situation, "seatWind" | "roundWind">,
  /** Anything else that can be seen, such as discards. */
  elsewhere: readonly Tile[] = [],
): Discard[] {
  const counts = countKinds(concealed);
  const seen = countKinds([...concealed, ...melds.flatMap(({ tiles }) => tiles), ...indicators, ...elsewhere]);
  const dora = indicators.map(({ kind }) => doraFrom(kind));
  const open = melds.some(({ type }) => type !== "closedKan");
  // Of two fives, throw the plain one.
  const choices = new Map<Kind, number>();
  concealed.forEach((tile, index) => { if (!choices.has(tile.kind) || !tile.red) choices.set(tile.kind, index); });

  const ranked = [...choices.values()].map((index): Discard => {
    const tile = concealed[index]!;
    counts[tile.kind]!--;
    const steps = stepsToReady(counts, melds.length);
    const useful = [];
    for (let kind = 0; kind < KINDS; kind++) {
      const left = 4 - seen[kind]!;
      if (left <= 0) continue;
      counts[kind]!++;
      if (stepsToReady(counts, melds.length) < steps) useful.push({ kind, left });
      counts[kind]!--;
    }
    counts[tile.kind]!++;
    const rest = concealed.filter((_, at) => at !== index);
    const wins = (kind: Kind) => {
      const winningTile: Tile = { kind, red: false };
      const hand: Hand = { concealed: [...rest, winningTile], melds, winningTile };
      return scoreHand(hand, { win: "ron", seatWind: situation.seatWind, roundWind: situation.roundWind }).ok;
    };
    return {
      index, tile, steps, useful, left: useful.reduce((sum, { left }) => sum + left, 0),
      dora: dora.filter((kind) => kind === tile.kind).length + (tile.red ? 1 : 0),
      // A closed hand can always declare riichi.
      noYaku: steps === 0 && open && useful.length > 0 && !useful.some(({ kind }) => wins(kind)),
    };
  });
  // Waiting only for tiles that are all gone, or without a yaku, is no better than being a step behind.
  const worth = ({ steps, left, noYaku }: Discard) => steps + (left === 0 || noYaku ? 1.5 : 0);
  return ranked.sort((a, b) => worth(a) - worth(b) || b.left - a.left || a.dora - b.dora || ends(b.tile) - ends(a.tile) || a.tile.kind - b.tile.kind);
}
/** Honors and terminals are the easiest to part with. */
const ends = ({ kind }: Tile) => (isHonor(kind) ? 2 : isTerminalOrHonor(kind) ? 1 : 0);

/** The kinds that would finish a hand waiting to win, which may have left out its called sets. Null if it is the wrong size. */
export function waitsOf(concealed: readonly Tile[]): Kind[] | null {
  if (concealed.length % 3 !== 1 || concealed.length > 13) return null;
  const counts = countKinds(concealed), melds = (13 - concealed.length) / 3;
  return Array.from({ length: KINDS }, (_, kind) => kind).filter((kind) => {
    if (counts[kind] === 4) return false;
    counts[kind]!++;
    const done = stepsToReady(counts, melds) === -1;
    counts[kind]!--;
    return done;
  });
}
