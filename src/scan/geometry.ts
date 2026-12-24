export type Point = readonly [x: number, y: number];
/** Four corners, in order around the tile. */
export type Quad = readonly [Point, Point, Point, Point];

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (o: Point, a: Point, b: Point) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export const centerOf = (quad: Quad): Point => [
  quad.reduce((sum, p) => sum + p[0], 0) / 4,
  quad.reduce((sum, p) => sum + p[1], 0) / 4,
];

export function area(points: readonly Point[]): number {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return Math.abs(sum) / 2;
}

/** The corners in clockwise order on screen, or null if they do not form a proper four-sided shape. */
export function asQuad(points: readonly Point[]): Quad | null {
  const cx = points.reduce((sum, p) => sum + p[0], 0) / 4;
  const cy = points.reduce((sum, p) => sum + p[1], 0) / 4;
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx),
  );
  const convex = sorted.every((p, i) => cross(p, sorted[(i + 1) % 4]!, sorted[(i + 2) % 4]!) > 0);
  return convex ? (sorted as unknown as Quad) : null;
}

/** Shared area as a fraction of the smaller shape. Both must be clockwise. */
export function overlap(a: Quad, b: Quad): number {
  let shape: Point[] = [...a];
  b.forEach((from, i) => {
    const to = b[(i + 1) % 4]!;
    const next: Point[] = [];
    shape.forEach((p, j) => {
      const q = shape[(j + 1) % shape.length]!;
      const sp = cross(from, to, p);
      const sq = cross(from, to, q);
      if (sp >= 0) next.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    shape = next;
  });
  return shape.length < 3 ? 0 : area(shape) / Math.max(1, Math.min(area(a), area(b)));
}

const turn = ([a, b, c, d]: Quad): Quad => [b, c, d, a];

/** Reorder the corners so the long sides run down, starting from the end nearer the top left. */
export function upright(quad: Quad): Quad {
  const across = distance(quad[0], quad[1]) + distance(quad[2], quad[3]);
  const down = distance(quad[1], quad[2]) + distance(quad[3], quad[0]);
  const long = across > down ? turn(quad) : quad;
  const flipped = turn(turn(long));
  const top = (q: Quad) => q[0][0] + q[0][1] + q[1][0] + q[1][1];
  return top(long) <= top(flipped) ? long : flipped;
}

/** Maps the unit square onto a quad, as [a b c; d e f; g h 1]. */
export function squareToQuad(quad: Quad): readonly number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}
