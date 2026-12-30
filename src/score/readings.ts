import { countKinds, isHonor, isTerminalOrHonor, KINDS, rankOf } from "./tiles";
import type { Kind, Tile } from "./tiles";
import type { Group, Hand, Meld, Reading, Wait } from "./types";

type Part = Pick<Group, "type" | "kind">;

/** Every way to split `counts` into runs and triplets, taking the lowest tile first. */
export function splitSets(counts: number[], from: Kind = 0): Part[][] {
  let kind = from;
  while (kind < KINDS && counts[kind] === 0) kind++;
  if (kind === KINDS) return [[]];

  const results: Part[][] = [];
  const take = (type: "run" | "triplet", kinds: readonly Kind[]) => {
    for (const k of kinds) counts[k]!--;
    for (const rest of splitSets(counts, kind)) results.push([{ type, kind }, ...rest]);
    for (const k of kinds) counts[k]!++;
  };
  if (counts[kind]! >= 3) take("triplet", [kind, kind, kind]);
  if (!isHonor(kind) && rankOf(kind) <= 7 && counts[kind + 1]! > 0 && counts[kind + 2]! > 0) {
    take("run", [kind, kind + 1, kind + 2]);
  }
  return results;
}

/** What a whole hand is made of. */
export interface Shape {
  /** False if there are no dora, so nothing on the table is an indicator. */
  readonly dora?: boolean | undefined;
  /** Sets, besides the pair. */
  readonly sets: number;
  /** Whether seven pairs is a hand, and if four of a kind may be two of them. */
  readonly sevenPairs?: "distinct" | "any" | "never" | undefined;
  /** Whether 147, 258 and 369 in three suits count, as they do in China. */
  readonly knitted?: boolean | undefined;
}

/** 147, 258 and 369 shared out between the suits, in all six ways. */
export const KNITTED: readonly (readonly Kind[])[] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map((order) =>
  order.flatMap((from, suit) => [0, 3, 6].map((step) => suit * 9 + from + step)));

/** Whether these are some number of sets and a pair. */
function setsAndPair(counts: number[]): boolean {
  for (let pair = 0; pair < KINDS; pair++) {
    if (counts[pair]! < 2) continue;
    counts[pair]! -= 2;
    const whole = splitSets(counts).length > 0;
    counts[pair]! += 2;
    if (whole) return true;
  }
  return false;
}

/** Whether these tiles, with these called sets, make a whole hand. */
export function isWinning(concealed: readonly Tile[], melds: readonly Meld[], { sets: full, sevenPairs = "distinct", knitted = false }: Shape): boolean {
  const kinds = concealed.map(({ kind }) => kind), sets = full - melds.length;
  if (sets < 0 || kinds.length !== sets * 3 + 2) return false;
  const counts = countKinds(concealed);
  if (counts.some((count) => count > 4)) return false;
  if (setsAndPair(counts)) return true;
  if (knitted && KNITTED.some((tiles) => (
    (melds.length === 0 && counts.every((count, kind) => count === 0 || (count === 1 && (isHonor(kind) || tiles.includes(kind)))))
    || (tiles.every((kind) => counts[kind]! > 0) && setsAndPair(counts.map((count, kind) => count - (tiles.includes(kind) ? 1 : 0))))
  ))) return true;
  if (melds.length > 0 || full !== 4) return false;
  const held = counts.filter((count) => count > 0);
  if (held.length === 13 && kinds.every(isTerminalOrHonor)) return true;
  return sevenPairs !== "never" && counts.every((count) => count === 0 || count === 2 || (sevenPairs === "any" && count === 4));
}

/** Whether one more tile would make a whole hand of these. */
export const isWaiting = (concealed: readonly Tile[], melds: readonly Meld[], whole: Shape): boolean =>
  Array.from({ length: KINDS }, (_, kind) => kind).some((kind) => isWinning([...concealed, { kind, red: false }], melds, whole));

export function meldGroup(meld: Meld): Group {
  const kind = Math.min(...meld.tiles.map((tile) => tile.kind));
  if (meld.type === "chi") return { type: "run", kind, open: true };
  if (meld.type === "pon") return { type: "triplet", kind, open: true };
  return { type: "kan", kind, open: meld.type === "openKan" };
}

export function waitFor(shape: Part, winning: Kind): Wait | null {
  if (shape.type === "pair") return shape.kind === winning ? "tanki" : null;
  if (shape.type === "triplet") return shape.kind === winning ? "shanpon" : null;
  const position = winning - shape.kind;
  if (position < 0 || position > 2) return null;
  if (position === 1) return "kanchan";
  const edge = position === 2 ? rankOf(shape.kind) === 1 : rankOf(shape.kind) === 7;
  return edge ? "penchan" : "ryanmen";
}

/**
 * Every way to read a complete hand. The same tiles can split differently, and
 * the winning tile can finish different sets, so one hand may have several.
 */
export function readingsOf(hand: Hand, win: "tsumo" | "ron"): Reading[] {
  const counts = countKinds(hand.concealed);
  const winning = hand.winningTile.kind;
  const called = hand.melds.map(meldGroup);
  const readings: Reading[] = [];

  for (let pair = 0; pair < KINDS; pair++) {
    if (counts[pair]! < 2) continue;
    counts[pair]! -= 2;
    for (const sets of splitSets(counts)) {
      const shapes: Part[] = [...sets, { type: "pair", kind: pair }];
      const seen = new Set<string>();
      shapes.forEach((shape, finished) => {
        const wait = waitFor(shape, winning);
        const key = `${shape.type}${shape.kind}`;
        if (wait === null || seen.has(key)) return;
        seen.add(key);
        const groups = shapes.map((s, index) => ({
          ...s,
          // A triplet finished by another player's discard no longer counts as concealed.
          open: win === "ron" && index === finished && s.type === "triplet",
        }));
        readings.push({ shape: "standard", groups: [...groups, ...called], wait });
      });
    }
    counts[pair]! += 2;
  }

  if (hand.melds.length === 0) {
    const kinds = [...counts.keys()].filter((kind) => counts[kind]! > 0);
    if (kinds.length === 7 && kinds.every((kind) => counts[kind] === 2)) {
      const groups = kinds.map((kind): Group => ({ type: "pair", kind, open: false }));
      readings.push({ shape: "sevenPairs", groups, wait: "tanki" });
    }
    if (kinds.length === 13 && kinds.every(isTerminalOrHonor)) {
      readings.push({ shape: "thirteenOrphans", groups: [], wait: "tanki" });
    }
  }
  return readings;
}
