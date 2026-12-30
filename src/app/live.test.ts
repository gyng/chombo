import { expect, test } from "vitest";
import type { Quad } from "../scan/geometry";
import { follow } from "./live";
import type { Followed } from "./live";

const tileAt = (x: number, y = 0): Quad => [[x, y], [x + 40, y], [x + 40, y + 56], [x, y + 56]];
const watch = () => {
  let last = 0, now: Followed[] = [];
  return (...found: Quad[]) => (now = follow(now, found, 40, () => ++last)).map(({ key }) => key);
};

test("a tile keeps its bracket while the camera drifts", () => {
  const look = watch();
  expect(look(tileAt(0), tileAt(44), tileAt(88))).toEqual([1, 2, 3]);
  // Found in another order, and a little to the side.
  expect(look(tileAt(98), tileAt(10), tileAt(54))).toEqual([3, 1, 2]);
});

test("a tile that blinks out for one look is still the same tile", () => {
  const look = watch();
  look(tileAt(0), tileAt(44));
  expect(look(tileAt(0))).toEqual([1, 2]);
  expect(look(tileAt(0), tileAt(44))).toEqual([1, 2]);
  look(tileAt(0));
  expect(look(tileAt(0))).toEqual([1]);
  expect(look(tileAt(0), tileAt(44))).toEqual([1, 3]);
});

test("the camera swinging elsewhere finds new tiles", () => {
  const look = watch();
  look(tileAt(0));
  expect(look(tileAt(300))[0]).toBe(2);
});
