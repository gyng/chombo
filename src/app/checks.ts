import type { FoundTile } from "../scan/recognize";
import { countKinds, isHonor } from "../score/tiles";
import type { Kind, Tile } from "../score/tiles";
import type { Meld } from "../score/types";
import type { Draft } from "../hand/draft";

/** Below this, the app asks for a second look. */
export const SURE = 0.8;
/** How likely another reading must be before it is suggested to complete a hand. A hand one tile short is common. */
const PLAUSIBLE = 0.02;

export type Reads = ReadonlyMap<Tile, FoundTile>;

export interface Doubt {
  readonly tile: Tile;
  readonly why:
    | "unsure"
    /** There are five or more of it, which no set has. */
    | "tooMany"
    /** As `to`, the hand would win. */
    | "misread";
  readonly to?: Tile;
}

export const allTiles = (draft: Draft, withUra: boolean): Tile[] =>
  [...draft.concealed, ...draft.melds.flatMap(({ tiles }) => tiles), ...draft.dora, ...(withUra ? draft.ura : [])];

/** A kind there are more than four of, which means a tile is wrong. */
export function overused(tiles: readonly Tile[]): Kind | null {
  const kind = countKinds(tiles).findIndex((count) => count > 4);
  return kind < 0 ? null : kind;
}

/**
 * The tiles worth a second look, in the order they are shown. Tiles typed or
 * already checked are taken as right. `wins` says if a full hand is complete.
 */
export function doubtsIn(draft: Draft, reads: Reads, checked: ReadonlySet<Tile>, withUra: boolean, wins: (draft: Draft) => boolean): Doubt[] {
  const tiles = allTiles(draft, withUra);
  const open = tiles.filter((tile) => reads.has(tile) && !checked.has(tile));
  const confidence = (tile: Tile) => reads.get(tile)!.guesses[0]!.confidence;
  const doubts = new Map<Tile, Doubt>();
  for (const tile of open) if (confidence(tile) < SURE) doubts.set(tile, { tile, why: "unsure" });

  countKinds(tiles).forEach((count, kind) => {
    if (count <= 4) return;
    const least = open.filter((tile) => tile.kind === kind).sort((a, b) => confidence(a) - confidence(b));
    for (const tile of least.slice(0, count - 4)) doubts.set(tile, { tile, why: "tooMany" });
  });

  if (open.length > 0 && !wins(draft)) {
    let best = PLAUSIBLE, repair: Doubt | null = null;
    for (const tile of open) {
      for (const guess of reads.get(tile)!.guesses.slice(1)) {
        if (guess.confidence < best || guess.tile.kind === tile.kind) continue;
        if (!wins(correct(draft, tile, { ...guess.tile }).draft)) continue;
        best = guess.confidence;
        repair = { tile, why: "misread", to: guess.tile };
      }
    }
    if (repair) doubts.set(repair.tile, repair);
  }
  return tiles.flatMap((tile) => doubts.get(tile) ?? []);
}

export interface Correction {
  readonly draft: Draft;
  /** Each tile that was swapped, and what took its place. */
  readonly swapped: readonly (readonly [old: Tile, tile: Tile])[];
}

/** Swap this exact tile for another, in place, so the winning tile stays where it is. */
export function correct(draft: Draft, old: Tile, tile: Tile): Correction {
  const swapped: [Tile, Tile][] = [[old, tile]];
  const swap = (tiles: readonly Tile[]) => tiles.map((other) => (other === old ? tile : other));
  const melds = draft.melds.map((meld): Meld => {
    if (!meld.tiles.includes(old)) return meld;
    const tiles = swap(meld.tiles), kinds = tiles.map(({ kind }) => kind).sort((a, b) => a - b);
    const same = kinds.every((kind) => kind === kinds[0]);
    if (tiles.length === 3 && same) return { type: "pon", tiles };
    if (tiles.length === 3 && !isHonor(kinds[0]!) && kinds[0]! % 9 <= 6 && kinds.every((kind, i) => kind === kinds[0]! + i)) {
      return { type: "chi", tiles };
    }
    if (same || meld.type === "chi") return { ...meld, tiles };
    // Four alike were all misread the same way, so fixing one fixes the set.
    return {
      ...meld,
      tiles: tiles.map((other) => {
        if (other.kind === tile.kind) return other;
        const fixed = { kind: tile.kind, red: false };
        swapped.push([other, fixed]);
        return fixed;
      }),
    };
  });
  return {
    swapped,
    draft: { ...draft, melds, concealed: swap(draft.concealed), dora: swap(draft.dora), ura: swap(draft.ura) },
  };
}
