import { isHonor, KINDS, rankOf } from "../score/tiles";
import type { Tile } from "../score/tiles";

/** Every tile in the set, with one red five in each suit. */
export const fullSet = (): Tile[] =>
  Array.from({ length: KINDS * 4 }, (_, at): Tile => {
    const kind = Math.floor(at / 4);
    return { kind, red: at % 4 === 0 && !isHonor(kind) && rankOf(kind) === 5 };
  });

/** Numbers from 0 up to 1 that are the same every time for the same seed, so a hand can be played again. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** `random` decides everything about the hand, so whoever knows it knows every tile. Online, only the server may. */
export function shuffled(random: () => number): Tile[] {
  const tiles = fullSet();
  for (let last = tiles.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [tiles[last], tiles[other]] = [tiles[other]!, tiles[last]!];
  }
  return tiles;
}

const DEAD = 14;
/** Tiles that can be drawn before any kan takes one from the end. */
export const LIVE = KINDS * 4 - DEAD;
/** Tiles drawn after a kan. */
export const replacement = (wall: readonly Tile[], nth: number): Tile => wall[LIVE + nth]!;
export const doraAt = (wall: readonly Tile[], nth: number): Tile => wall[LIVE + 4 + nth * 2]!;
export const uraAt = (wall: readonly Tile[], nth: number): Tile => wall[LIVE + 5 + nth * 2]!;
