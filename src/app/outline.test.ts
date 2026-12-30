import { expect, test } from "vitest";
import type { Quad } from "../scan/geometry";
import { outlineOf, UNDER } from "./outline";

// Sizes and thinnest lines as on a phone: near and far in the camera, at two and three pixels to the point, and on a photo.
test.each([[30, 0], [16, 1.5], [44, 3], [48, 4.5], [13, 1.3], [200, 11]])("a tile %d wide keeps its border inside, so touching ones never overlap", (wide, least) => {
  const quad: Quad = [[100, 50], [100 + wide, 50], [100 + wide, 50 + wide * 1.35], [100, 50 + wide * 1.35]];
  const { line, thick } = outlineOf(quad, least);
  const all = line.match(/-?[\d.]+/g)!.map(Number), xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1);
  // Half of the dark edge, which is the widest, lies outside the path.
  const spill = (thick * UNDER) / 2;
  expect([Math.min(...xs) - spill >= 100, Math.max(...xs) + spill <= 100 + wide, Math.min(...ys) - spill >= 50, Math.max(...ys) + spill <= 50 + wide * 1.35]).toEqual([true, true, true, true]);
  expect(thick).toBeGreaterThan(0);
});

test("nor do the borders of tiles that lean", () => {
  const quad: Quad = [[0, 0], [30, 0], [54, 32], [24, 32]], { line, thick } = outlineOf(quad);
  const all = line.match(/-?[\d.]+/g)!.map(Number);
  // How far each point is inside each side, seen straight on.
  const clear = quad.flatMap(([x, y], i) => {
    const [u, v] = quad[(i + 1) % 4]!, long = Math.hypot(u - x, v - y);
    return all.flatMap((_, k) => (k % 2 ? [] : [((u - x) * (all[k + 1]! - y) - (v - y) * (all[k]! - x)) / long]));
  });
  expect(Math.min(...clear)).toBeGreaterThanOrEqual((thick * UNDER) / 2);
});
