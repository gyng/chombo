import type { Point, Quad } from "../scan/geometry";

/** How thick the line is for a tile of size one, and the most it can be when it has to be seen. */
const THICK = 0.065, THICKEST = 0.1;
/** How much thicker the dark edge beneath it is. */
export const UNDER = 1.8;
const ROUND = 0.17;

const between = ([x, y]: Point, [u, v]: Point) => Math.hypot(u - x, v - y);
const towards = ([x, y]: Point, [u, v]: Point, by: number): Point => {
  const long = Math.hypot(u - x, v - y) || 1;
  return [x + ((u - x) / long) * by, y + ((v - y) / long) * by];
};
const say = (point: Point) => point.map((value) => value.toFixed(2)).join(" ");

/**
 * The border around a tile that was found, the same in the live picture and on the photo:
 * a line with rounded corners like the tile's own, as thick as the tile is big, or `least` if that is thicker.
 * It lies just inside the edge, so that the borders of touching tiles stay apart.
 */
export function outlineOf(quad: Quad | readonly Point[], least = 0): { readonly line: string; readonly thick: number } {
  const at = (i: number) => quad[(i + 4) % 4]!;
  const area = [0, 1, 2, 3].reduce((sum, i) => sum + at(i)[0] * at(i + 1)[1] - at(i + 1)[0] * at(i)[1], 0) / 2;
  // How far apart the closer two sides are, which is less than a side is long if the tile leans.
  const size = Math.abs(area) / Math.max(between(at(0), at(1)) + between(at(2), at(3)), between(at(1), at(2)) + between(at(3), at(0)), 1e-6) * 2;
  const thick = Math.min(Math.max(size * THICK, least), size * THICKEST), inset = (thick * UNDER) / 2 + size * 0.005;
  /** The side from this corner to the next, moved inwards. */
  const side = (i: number) => {
    const [x, y] = at(i), [u, v] = at(i + 1), long = (Math.hypot(u - x, v - y) || 1) * Math.sign(area || 1);
    return { x: x - ((v - y) / long) * inset, y: y + ((u - x) / long) * inset, dx: u - x, dy: v - y };
  };
  const inner = [0, 1, 2, 3].map((i): Point => {
    const a = side(i - 1), b = side(i), cross = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(cross) < 1e-6) return [b.x, b.y];
    const along = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / cross;
    return [a.x + a.dx * along, a.y + a.dy * along];
  });
  const bends = inner.map((here, i) => `${say(towards(here, inner[(i + 3) % 4]!, size * ROUND))}Q${say(here)} ${say(towards(here, inner[(i + 1) % 4]!, size * ROUND))}`);
  return { line: `M${bends.join("L")}Z`, thick };
}
