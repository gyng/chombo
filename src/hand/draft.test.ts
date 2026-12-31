import { expect, test } from "vitest";
import { scoreHand } from "../score/score";
import { parseTile, parseTiles, tileName } from "../score/tiles";
import { addTile, canAdd, chooseWinning, layDown, moveTile, setsWith, takeBack, EMPTY, possible, removeConcealed, toHand, toSituation } from "./draft";
import type { Draft } from "./draft";

const withHand = (text: string, rest: Partial<Draft> = {}): Draft => ({
  ...EMPTY, concealed: parseTiles(text), ...rest,
});

test("the last tile added wins unless another is chosen", () => {
  const draft = withHand("123m456p789s11z222z");
  expect(toHand(draft)?.winningTile).toEqual(parseTile("2z"));
  expect(toHand({ ...draft, winning: 0 })?.winningTile).toEqual(parseTile("1m"));
});

test("removing a tile keeps the chosen winning tile", () => {
  expect(removeConcealed(withHand("123m", { winning: 2 }), 0).winning).toBe(1);
  expect(removeConcealed(withHand("123m", { winning: 1 }), 1).winning).toBe(null);
});

test("the winning tile is always last", () => {
  const names = (draft: Draft) => draft.concealed.map(tileName).join(" ");
  const full = withHand("123m456p789s11z222z");
  const chosen = chooseWinning(full, 0);
  expect(names(chosen)).toBe("2m 3m 4p 5p 6p 7s 8s 9s 1z 1z 2z 2z 2z 1m");
  expect(toHand(chosen)?.winningTile).toEqual(parseTile("1m"));
  // Fixing another tile leaves it the winner.
  for (const start of [full, chosen]) {
    const fixed = addTile(removeConcealed(start, 4), parseTile("9p"), "hand");
    expect(toHand(fixed)?.winningTile).toEqual(toHand(start)?.winningTile);
    expect(fixed.winning).toBe(13);
  }
  // Dragging one away from the end, or to it, makes another the winner.
  expect(toHand(moveTile(chosen, 13, 0))?.winningTile).toEqual(parseTile("2z"));
  expect(toHand(moveTile(chosen, 2, 13))?.winningTile).toEqual(parseTile("4p"));
  expect(toHand(moveTile(chosen, 2, 5))?.winningTile).toEqual(parseTile("1m"));
  // While typing, it is still whichever comes last.
  const typing = moveTile(withHand("123m456p789s11z22z"), 0, 3);
  expect(toHand(addTile(typing, parseTile("2z"), "hand"))?.winningTile).toEqual(parseTile("2z"));
});

test("a fifth copy, a second red five and an overfull hand are refused", () => {
  expect(canAdd(withHand("1111m"), parseTile("1m"), "dora")).toBe(false);
  expect(canAdd(withHand("11m"), parseTile("1m"), "pon")).toBe(false);
  expect(canAdd(withHand("0m"), parseTile("0m"), "hand")).toBe(false);
  expect(canAdd(withHand("0m"), parseTile("5m"), "hand")).toBe(true);
  expect(canAdd(withHand("123m456p789s11z222z"), parseTile("9m"), "hand")).toBe(false);
  expect(canAdd(EMPTY, parseTile("8m"), "chi")).toBe(false);
});

test("whatever is switched on, the situation never contradicts itself", () => {
  const called = addTile(EMPTY, parseTile("7z"), "openKan");
  const closedKan = addTile(EMPTY, parseTile("7z"), "closedKan");
  const flags = ["ippatsu", "lastTile", "afterKan", "robbedKan", "firstTurn"] as const;
  for (const start of [EMPTY, called, closedKan]) {
    const tiles = start.melds.length > 0 ? "123m456p789s11z" : "123m456p789s11z222z";
    for (const win of ["ron", "tsumo"] as const) {
      for (const riichi of ["none", "single", "double"] as const) {
        for (let bits = 0; bits < 32; bits++) {
          const on = Object.fromEntries(flags.map((flag, i) => [flag, (bits & (1 << i)) > 0]));
          const draft: Draft = { ...start, concealed: parseTiles(tiles), win, riichi, ...on };
          const result = scoreHand(toHand(draft)!, toSituation(draft));
          if (!result.ok) expect(result.problem).toBe("noYaku");
        }
      }
    }
  }
  expect(possible(called).riichi).toBe(false);
});

test("a called set goes back into the hand, and the winning tile still wins", () => {
  const pon = { type: "pon", tiles: parseTiles("777z") } as const;
  const draft = withHand("123m456p789s1z1z", { melds: [pon] });
  const back = takeBack(draft, pon);
  expect(back.melds).toEqual([]);
  expect(back.concealed).toHaveLength(14);
  expect(toHand(back)?.winningTile).toEqual(toHand(draft)?.winningTile);
  // A kan would be a tile too many.
  const kan = { type: "openKan", tiles: parseTiles("7777z") } as const;
  const called = withHand("123m456p789s1z1z", { melds: [kan] });
  expect(takeBack(called, kan)).toBe(called);
});

test("tiles of the hand can be laid down as a called set, but never the winning tile", () => {
  const draft = withHand("234m456p789s777z1z1z");
  const dragon = draft.concealed.find((tile) => tileName(tile) === "7z")!;
  const [pon, ...more] = setsWith(draft, dragon);
  expect([pon?.type, more]).toEqual(["pon", []]);
  const laid = layDown(draft, pon!);
  expect([laid.concealed.length, laid.melds.length]).toEqual([11, 1]);
  expect(toHand(laid)?.winningTile).toEqual(toHand(draft)?.winningTile);
  expect(setsWith(draft, draft.concealed[0]!).map(({ tiles }) => tiles.map(tileName).join(" "))).toEqual(["2m 3m 4m"]);
  expect(setsWith(draft, draft.concealed.at(-1)!)).toEqual([]);
});
