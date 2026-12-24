import { countKinds, isHonor, isTerminalOrHonor, KINDS, rankOf } from "./tiles";
import type { Kind } from "./tiles";
import type { Group, Hand, Meld, Reading, Wait } from "./types";

type Shape = Pick<Group, "type" | "kind">;

/** Every way to split `counts` into runs and triplets, taking the lowest tile first. */
export function splitSets(counts: number[], from: Kind = 0): Shape[][] {
  let kind = from;
  while (kind < KINDS && counts[kind] === 0) kind++;
  if (kind === KINDS) return [[]];

  const results: Shape[][] = [];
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

export function meldGroup(meld: Meld): Group {
  const kind = Math.min(...meld.tiles.map((tile) => tile.kind));
  if (meld.type === "chi") return { type: "run", kind, open: true };
  if (meld.type === "pon") return { type: "triplet", kind, open: true };
  return { type: "kan", kind, open: meld.type === "openKan" };
}

export function waitFor(shape: Shape, winning: Kind): Wait | null {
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
      const shapes: Shape[] = [...sets, { type: "pair", kind: pair }];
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
