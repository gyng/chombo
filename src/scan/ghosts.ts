import { centerOf } from "./geometry";
import type { Quad } from "./geometry";
import type { FoundTile } from "./recognize";

/** Less sure than this, something that looks out of place is taken for part of the table. */
const LIKELY = 0.6;
const EDGE = 0.004;

const sideOf = (from: number) => (quad: Quad) => {
  const a = quad[from]!, b = quad[(from + 1) % 4]!;
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
const widthOf = (quad: Quad) => Math.min(sideOf(0)(quad), sideOf(1)(quad));
const lengthOf = (quad: Quad) => Math.max(sideOf(0)(quad), sideOf(1)(quad));

/**
 * Wood grain or a patterned cloth can pass for a tile. Leave those out: read without confidence,
 * apart from every real tile, and cut off by the edge of the photo or much smaller than the rest.
 * Anything next to a real tile stays, because a tile that goes missing is harder to notice than a doubtful one.
 */
export function withoutGhosts(found: readonly FoundTile[], width: number, height: number): readonly FoundTile[] {
  const sureOf = (tile: FoundTile) => tile.bonus?.confidence ?? tile.guesses[0]!.confidence;
  const real = found.filter((tile) => sureOf(tile) >= LIKELY);
  // Too few to compare with.
  if (real.length < 3) return found;
  const usual = real.map(({ quad }) => widthOf(quad)).sort((a, b) => a - b)[Math.floor(real.length / 2)]!;
  const margin = Math.max(width, height) * EDGE;
  return found.filter((tile) => {
    if (sureOf(tile) >= LIKELY) return true;
    const cut = tile.quad.some(([x, y]) => x < margin || y < margin || x > width - margin || y > height - margin);
    if (!cut && widthOf(tile.quad) > usual * 0.75) return true;
    const [x, y] = centerOf(tile.quad);
    return real.some(({ quad }) => {
      const [u, v] = centerOf(quad);
      return Math.hypot(x - u, y - v) < lengthOf(quad) * 0.95;
    });
  });
}
