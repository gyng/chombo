import { centerOf } from "./geometry";
import type { Quad } from "./geometry";
import type { FoundTile } from "./recognize";

/** Less sure than this, something that looks out of place is taken for part of the table. */
const LIKELY = 0.6;
const EDGE = 0.004;
/** How much darker than the nearest tile a blank one can be, and how different in color. */
const DARKER = 0.72, FAINTLY_DARKER = 0.88, TINT = 0.035;
/** A tile in shadow is darker still, though no other color. */
const SHADOWED = 0.5;
/** How small a tile can look beside the usual one, on the far side of the table. */
const FAR_SIDE = 0.5;
/** Tiles of one called set are no further apart than this, in tile lengths, with one of them on its side. */
const NEXT_TO = 1.2;
/** The white dragon. */
const BLANK = 31;

/** Whether a tile with nothing on it has the color of the tiles around it. The table does not. */
function sameFace(tile: FoundTile, real: readonly FoundTile[], darker = tile.faint ? FAINTLY_DARKER : DARKER): boolean {
  if (!tile.face) return true;
  const [x, y] = centerOf(tile.quad);
  const away = ({ quad }: FoundTile) => { const [u, v] = centerOf(quad); return Math.hypot(x - u, y - v); };
  const near = real.filter((other) => other !== tile && other.face).sort((a, b) => away(a) - away(b)).slice(0, 3);
  if (near.length === 0) return true;
  const light = (face: readonly number[]) => face.reduce((sum, value) => sum + value, 0);
  const own = light(tile.face), theirs = near.reduce((sum, { face }) => sum + light(face!), 0) / near.length;
  const tint = [0, 1, 2].map((color) => Math.abs(tile.face![color]! / own - near.reduce((sum, { face }) => sum + face![color]! / light(face!), 0) / near.length));
  return own > theirs * darker && Math.max(...tint) < TINT;
}

const sideOf = (from: number) => (quad: Quad) => {
  const a = quad[from]!, b = quad[(from + 1) % 4]!;
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
const widthOf = (quad: Quad) => Math.min(sideOf(0)(quad), sideOf(1)(quad));
const lengthOf = (quad: Quad) => Math.max(sideOf(0)(quad), sideOf(1)(quad));

const middleWidth = (tiles: readonly FoundTile[]) => tiles.map(({ quad }) => widthOf(quad)).sort((a, b) => a - b)[Math.floor(tiles.length / 2)]!;

/** Clear sightings of a blank tile that were left out for their color. Where an indicator belongs, that is too likely one to say nothing. */
export const blanksLeftOut = (found: readonly FoundTile[], kept: readonly FoundTile[]) =>
  leftOutOf(found, kept).filter((tile) => !tile.edges && !tile.faint && tile.guesses[0]!.tile.kind === BLANK).map((tile) => ({ ...tile, shaded: true }));

/**
 * Sightings the size of a tile that were left out, mostly blank ones for their color. What they
 * are may be unclear, but not that they could be tiles. Shadow and mixed light can do that to a
 * real one too, so what depends on every tile should not depend on these.
 */
export function leftOutOf(found: readonly FoundTile[], kept: readonly FoundTile[]): readonly FoundTile[] {
  if (kept.length === 0) return [];
  const usual = middleWidth(kept);
  return found.filter((tile) => widthOf(tile.quad) > usual * FAR_SIDE && !kept.some(({ quad }) => quad === tile.quad));
}

/**
 * Wood grain or a patterned cloth can pass for a tile. Leave those out: read without confidence,
 * apart from every real tile, and cut off by the edge of the photo or much smaller than the rest.
 * Anything next to a real tile stays, because a tile that goes missing is harder to notice than a doubtful one.
 */
export function withoutGhosts(found: readonly FoundTile[], width: number, height: number): readonly FoundTile[] {
  const sureOf = (tile: FoundTile) => tile.bonus?.confidence ?? tile.guesses[0]!.confidence;
  const real = found.filter((tile) => sureOf(tile) >= LIKELY);
  // Too few to compare with.
  if (real.length < 3) return found.filter((tile) => !tile.faint);
  const printed = real.filter((tile) => tile.edges);
  const usual = middleWidth(real);
  const margin = Math.max(width, height) * EDGE;
  const besideReal = ({ quad: own }: FoundTile, within = 0.95, among: readonly FoundTile[] = real) => {
    const [x, y] = centerOf(own);
    return among.some(({ quad }) => {
      const [u, v] = centerOf(quad);
      return quad !== own && Math.hypot(x - u, y - v) < lengthOf(quad) * within;
    });
  };
  const blanks = found.filter((tile) => !tile.edges && !tile.faint && tile.guesses[0]!.tile.kind === BLANK && widthOf(tile.quad) > usual * FAR_SIDE);
  const plain = blanks.filter((tile) => sameFace(tile, printed));
  // Clearly seen but dark is most likely a tile in shadow, and in a set with others like it the color may be off too.
  // Leaving one out could change the whole hand without a word, so it stays, to be asked about.
  const shadowed = new Set(blanks.filter((tile) => !plain.includes(tile) && (sameFace(tile, printed, SHADOWED) || besideReal(tile, NEXT_TO, plain))));
  return found.map((tile) => (shadowed.has(tile) ? { ...tile, shaded: true } : tile)).filter((tile, i) => {
    if (shadowed.has(found[i]!)) return true;
    const blank = tile.edges === undefined && tile.guesses[0]!.tile.kind === BLANK;
    if (tile.faint && !blank) return false;
    if (blank && !sameFace(tile, printed)) return false;
    if (tile.faint) return true;
    if (sureOf(tile) >= LIKELY) return true;
    const cut = tile.quad.some(([x, y]) => x < margin || y < margin || x > width - margin || y > height - margin);
    if (!cut && widthOf(tile.quad) > usual * 0.75) return true;
    return besideReal(tile);
  });
}
