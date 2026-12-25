import { expect, test } from "vitest";
import { rankDiscards, stepsToReady, waitsOf } from "./discard";
import reference from "./reference-steps.json";
import { countKinds, parseTile, parseTiles, tileName } from "./tiles";
import type { Meld } from "./types";

const seat = { seatWind: 1, roundWind: 0 } as const;
const rank = (hand: string, dora = "", melds: Meld[] = []) => rankDiscards(parseTiles(hand), melds, dora ? parseTiles(dora) : [], seat);

test("agrees with another library on 3,000 hands", () => {
  const wrong = (reference as [string, number][]).filter(([hand, steps]) => {
    const tiles = parseTiles(hand);
    return stepsToReady(countKinds(tiles), Math.floor((14 - tiles.length) / 3)) !== steps;
  });
  expect(wrong.slice(0, 8)).toEqual([]);
});

test("throws the stray tile and counts what is left", () => {
  const [best] = rank("234m567p345s6799s1z");
  expect(tileName(best!.tile)).toBe("1z");
  expect(best!.steps).toBe(0);
  // 34567 with a pair waits on three tiles, and one 5s is already in hand.
  expect(best!.useful).toEqual([["2s", 4], ["5s", 3], ["8s", 4]].map(([tile, left]) => ({ kind: parseTile(tile as string).kind, left })));
});

test("indicators and called sets count as seen", () => {
  const [best] = rank("234m567p345s6799s1z", "8s8s");
  expect(best!.left).toBe(9);
});

test("keeps the red five and the dora when it can", () => {
  const five = rank("0555m123p456p789s1z").find(({ tile }) => tile.kind === 4);
  expect(five!.tile.red).toBe(false);
  // Either wind can go, and the west is dora.
  expect(tileName(rank("123m456p78s55s789m23z", "2z")[0]!.tile)).toBe("2z");
});

test("the same tile object several times is still several tiles", () => {
  const one = parseTile("1z"), rest = parseTiles("234m567p345s67s9s");
  expect(rankDiscards([one, one, ...rest], [], [], seat)[0]!.steps).toBe(0);
});

test("a called hand that is ready without a yaku is not recommended", () => {
  const pon: Meld = { type: "pon", tiles: parseTiles("999m") };
  const ready = rank("234m567p6799s1z", "", [pon]).find(({ tile }) => tileName(tile) === "1z")!;
  expect(ready.noYaku).toBe(true);
  const dragon: Meld = { type: "pon", tiles: parseTiles("555z") };
  expect(rank("234m567p6799s1z", "", [dragon])[0]).toMatchObject({ steps: 0, noYaku: false });
});

test("a wait for tiles that are all gone comes after one that can be won", () => {
  const ranked = rank("1111234m567p789s9s");
  expect(ranked[0]!.left).toBeGreaterThan(0);
});

test("is quick enough to run on every tap", () => {
  const start = performance.now();
  // The first hand of a kind is the slow one, so each is different.
  const hands = ["1223344556678m9m", "1123344567889p9p", "1133557799s246m", "2233445566778s8s"];
  for (const hand of hands) rank(hand);
  expect((performance.now() - start) / hands.length).toBeLessThan(150);
});

test("knows what a tenpai hand is waiting for", () => {
  const waits = (hand: string) => waitsOf(parseTiles(hand))?.map((kind) => tileName({ kind, red: false })).join(" ") ?? null;
  expect(waits("234567m33567p78s")).toBe("6s 9s");
  expect(waits("111222333m4455z")).toBe("4z 5z");
  expect(waits("19m19p19s1234567z")?.split(" ").length).toBe(13);
  expect(waits("1112345678999m")?.split(" ").length).toBe(9);
  // Three called sets left out.
  expect(waits("5p67s5p")).toBe("5s 8s");
  expect(waits("7z")).toBe("7z");
  // Already has all four, one short of tenpai, and the wrong number of tiles.
  expect(waits("1111m")).toBe("");
  expect(waits("159m159p159s1234z")).toBe("");
  expect(waits("123m")).toBe(null);
  expect(waits("")).toBe(null);
});
