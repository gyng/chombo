import { expect, test } from "vitest";
import { givePlace, isPastGame, placesOf, totalsOf } from "./results";
import type { PastGame } from "./results";

const game = (names: string, points: number[] | null, places = placesOf(points!)): PastGame => ({ id: names, at: 0, names: names.split(" "), points, places });

test("places follow points, and a tie goes to whoever is listed first", () => {
  expect(placesOf([25000, 40000, 25000, 10000])).toEqual([1, 0, 2, 3]);
});
test("taking a place gives up the old one", () => {
  expect(givePlace([0, 1, 2, 3], 3, 0)).toEqual([3, 1, 2, 0]);
});
test("totals follow the name, not the seat, and leave points out of games without any", () => {
  const totals = totalsOf([
    game("Aki Ben Chie Dan", [40000, 30000, 20000, 10000]),
    game("ben Aki Dan Eri", [35000, 25000, 25000, 15000]),
    game("Aki Ben Chie Dan", null, [3, 0, 1, 2]),
  ]);
  const of = (name: string) => totals.find((total) => total.name === name)!;
  expect(of("Aki")).toEqual({ name: "Aki", places: [1, 1, 0, 1], average: 7 / 3, gain: 15000 });
  expect(of("Ben")).toMatchObject({ places: [2, 1, 0, 0], gain: 15000 });
  expect(of("Eri")).toMatchObject({ places: [0, 0, 0, 1], average: 4, gain: -10000 });
  expect(totals.reduce((sum, { gain }) => sum + gain!, 0)).toBe(0);
});
test("damaged saves are noticed", () => {
  const good = game("a b c d", [1, 2, 3, 4]);
  expect(isPastGame(good)).toBe(true);
  for (const bad of [null, {}, { ...good, places: [0, 0, 1, 2] }, { ...good, points: [1] }, { ...good, names: [1, 2, 3, 4] }]) expect(isPastGame(bad)).toBe(false);
});
