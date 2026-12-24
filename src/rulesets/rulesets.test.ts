import { expect, test } from "vitest";
import { parseTile, parseTiles } from "../score/tiles";
import type { MeldType } from "../score/types";
import { scoreAmerican, scoreRegional } from "./index";
import type { RegionalId, RegionalWin } from "./index";

type Melds = readonly (readonly [MeldType, string])[];
const defaults: Record<RegionalId, Record<string, number>> = {
  hongkong: { minimum: 0, limit: 13, fullSpicy: 0 }, singapore: { minimum: 0, limit: 5 }, taiwan: { base: 3, each: 1 }, china: { minimum: 8 },
};
/** The winning tile is last. West seat and East round, from a discard, unless told otherwise. */
function score(id: RegionalId, tiles: string, melds: Melds = [], how: Partial<RegionalWin> = {}, house = {}) {
  const concealed = parseTiles(tiles);
  const last = tiles.replaceAll(" ", "").slice(-2);
  const outcome = scoreRegional(id, {
    hand: { concealed, winningTile: parseTile(last), melds: melds.map(([type, text]) => ({ type, tiles: parseTiles(text) })) },
    selfDrawn: false, seatWind: 2, roundWind: 0, lastTile: false, afterKong: false, robbedKong: false, firstTurn: false,
    lastOfKind: false, flowers: [], animals: [], repeats: 0, dealerDiscarded: false, ...how,
  }, { ...defaults[id], ...house });
  return outcome.ok
    ? { total: outcome.total, pays: outcome.pays.map(([who, amount]) => `${who} ${amount}`).join(", "), collected: outcome.collected, names: outcome.lines.map(({ name }) => name) }
    : outcome.message;
}
const total = (...args: Parameters<typeof score>) => { const result = score(...args); return typeof result === "string" ? result : result.total; };
/** An open pong or chow of no interest, so the hand is not concealed. */
const open: Melds = [["chi", "234p"]];
const someFlower = { flowers: [0] }; // Plum is East's, so nothing for West.

test("Hong Kong hands", () => {
  expect(total("hongkong", "123m678s99p456s", open, someFlower)).toBe(1); // Common hand.
  expect(total("hongkong", "123m678s99p456s", open)).toBe(2); // And no flowers.
  expect(total("hongkong", "123m678s99p456s", [["chi", "234p"]], { flowers: [2, 6] })).toBe(3); // Both of West's own.
  expect(total("hongkong", "123m678s99p456s", open, { flowers: [0, 1, 2, 3] })).toBe(3); // A set instead of its own flower.
  expect(total("hongkong", "111m999s44p555p", [["pon", "222p"]], someFlower)).toBe(3); // All in triplets.
  expect(total("hongkong", "123p567p44p111z", [["chi", "234p"]], someFlower)).toBe(4); // Mixed one suit, and East in the East round.
  expect(total("hongkong", "123p567p44p888p", [["chi", "234p"]], someFlower)).toBe(7); // All one suit.
  expect(total("hongkong", "777z678p888m66z", [["pon", "555z"]], someFlower)).toBe(5); // Small dragons.
  expect(total("hongkong", "777z567s11p66z6z", [["pon", "555z"]], someFlower)).toBe(8); // Great dragons.
  expect(total("hongkong", "1122p77p99m55s1122z", [], someFlower)).toBe(4); // Seven pairs, never paid as concealed too.
  expect(total("hongkong", "222z333z77z44z4z", [["pon", "666z"]], someFlower)).toBe(10); // All honors, and nothing for the seat wind.
  expect(total("hongkong", "19p19s19m12345677z")).toBe(13);
  expect(total("hongkong", "111222333m444p55p", [], { ...someFlower, selfDrawn: true })).toBe(11); // Concealed triplets and self-pick.
  expect(total("hongkong", "123m678s99p456s", open, { ...someFlower, selfDrawn: true, afterKong: true })).toBe(3);
});

test("Hong Kong payments", () => {
  const three = ["111m999s44p555p", [["pon", "222p"]], someFlower] as const;
  expect(score("hongkong", ...three)).toMatchObject({ pays: "Discarder pays 8", collected: 8 });
  expect(score("hongkong", "123p567p44p888p", [["chi", "234p"]], someFlower)).toMatchObject({ pays: "Discarder pays 48" });
  expect(score("hongkong", "123p567p44p888p", [["chi", "234p"]], someFlower, { fullSpicy: 1 })).toMatchObject({ pays: "Discarder pays 128" });
  // 3 faan drawn is 4 faan with the self-pick, and each pays half.
  expect(score("hongkong", "111m999s44p555p", [["pon", "222p"]], { ...someFlower, selfDrawn: true })).toMatchObject({ pays: "Everyone pays 8", collected: 24 });
  expect(score("hongkong", "123m678s99p456s", open, someFlower, { minimum: 3 })).toBe("Complete, but only 1 faan. It needs 3 to win.");
});

test("Singapore hands", () => {
  expect(total("singapore", "123m678s99p456s", open)).toBe(4); // Ping hu.
  expect(total("singapore", "123m678s99p456s", open, someFlower)).toBe(1); // Not with a flower.
  expect(total("singapore", "123m678s99p456s", open, { animals: [0, 1] })).toBe(3);
  expect(total("singapore", "123m678s99p46s5s", open)).toBe(0); // From a discard with only one wait.
  expect(total("singapore", "123m678s99p46s5s", open, { selfDrawn: true })).toBe(4);
  expect(total("singapore", "123m678s33z456s", open)).toBe(0); // The pair is West's own wind.
  expect(total("singapore", "123m678s22z456s", open)).toBe(4); // South is nobody's here.
  expect(total("singapore", "111m999s44p555p", [["pon", "222p"]])).toBe(2);
  expect(total("singapore", "123p567p44p111z", [["chi", "234p"]])).toBe(3);
  expect(total("singapore", "777z678p888m66z", [["pon", "555z"]])).toBe(3); // Two dragons and one extra.
  expect(total("singapore", "111m999s44p555p", [["pon", "222p"]], { animals: [0, 1, 2, 3] })).toBe(7);
  expect(total("singapore", "1122p77p99m55s1122z")).toBe("These tiles do not make a complete hand.");
});

test("Singapore payments", () => {
  // The worked example at singaporemahjong.com: 3 tai is 16 from the discarder and 8 from the others.
  expect(score("singapore", "123p567p44p111z", [["chi", "234p"]])).toMatchObject({ pays: "Discarder pays 16, Others pay 8", collected: 32 });
  expect(score("singapore", "123p567p44p111z", [["chi", "234p"]], { selfDrawn: true })).toMatchObject({ pays: "Everyone pays 16", collected: 48 });
  expect(score("singapore", "19p19s19m12345677z")).toMatchObject({ total: 8, pays: "Everyone pays 64" }); // Cut to 5 tai.
});

test("Taiwanese hands", () => {
  const called: Melds = [["chi", "234p"], ["chi", "567p"]];
  expect(total("taiwan", "123m678s99p456s", called)).toBe(2); // Ping hu.
  expect(total("taiwan", "123m678s99p456s", called, someFlower)).toBe(0);
  expect(total("taiwan", "123m678s99p456s", called, { selfDrawn: true })).toBe(1);
  expect(total("taiwan", "123m678s99p46s5s", called)).toBe(1); // Single wait.
  expect(total("taiwan", "123m456m789m123p678s99p9p")).toBe("These tiles do not make a complete hand.");
  expect(total("taiwan", "123m456m789m123p99p678s", [], { ...someFlower, selfDrawn: true })).toBe(3); // Concealed self-draw.
  expect(total("taiwan", "111m222m333m444p99p55s5s", [], someFlower)).toBe(10); // Four concealed 5, all pongs 4, concealed 1.
  expect(total("taiwan", "111m222m333m444p99p555s", [], { ...someFlower, selfDrawn: true })).toBe(15); // Five 8, all pongs 4, concealed self-draw 3.
  expect(total("taiwan", "9p9p", [["chi", "123m"], ["chi", "456m"], ["pon", "777s"], ["chi", "234p"], ["chi", "567p"]])).toBe(2); // All begged.
  expect(total("taiwan", "777z678p888m66z", [["pon", "555z"], ["chi", "123s"]], someFlower)).toBe(5); // Small dragons 4, single wait 1.
  expect(total("taiwan", "123m678s99p456s", called, { flowers: [0, 1, 2, 3, 6] })).toBe(3); // A set, and West's own season.
});

test("Taiwanese payments", () => {
  const hand = ["123m678s99p456s", [["chi", "234p"], ["chi", "567p"]]] as const;
  expect(score("taiwan", ...hand)).toMatchObject({ pays: "Discarder pays 5" }); // 3 + 2.
  expect(score("taiwan", ...hand, { dealerDiscarded: true, repeats: 2 })).toMatchObject({ pays: "Discarder pays 10" }); // 5 more tai.
  expect(score("taiwan", ...hand, { selfDrawn: true })).toMatchObject({ pays: "Dealer pays 5, Others pay 4", collected: 13 });
  expect(score("taiwan", ...hand, { seatWind: 0, selfDrawn: true, repeats: 1 })).toMatchObject({ total: 4, pays: "Everyone pays 7", collected: 21 });
});

test("Chinese payments", () => {
  // Full flush 24 and pure straight 16 among others. Flowers are paid but don't help reach 8.
  const hand = score("china", "123m456m789m23m55m4m", [], { flowers: [0, 1] });
  expect(hand).toMatchObject({ names: expect.arrayContaining(["Full flush", "Flowers ×2"]) as string[] });
  if (typeof hand !== "string") {
    expect(hand.pays).toBe(`Discarder pays ${8 + hand.total}, Others pay 8`);
    expect(hand.collected).toBe(24 + hand.total);
  }
  expect(total("china", "123m678s99p456s", open, { flowers: [0, 1, 2, 3, 4, 5, 6, 7] })).toMatch(/It needs 8 to win/);
});

test("American payments", () => {
  const pays = (value: number, selfDrawn: boolean, jokerless: boolean) => {
    const outcome = scoreAmerican(value, { selfDrawn, jokerless });
    return outcome.ok ? [outcome.pays.map(([, amount]) => amount), outcome.collected] : null;
  };
  expect(pays(25, false, false)).toEqual([[50, 25], 100]);
  expect(pays(25, true, false)).toEqual([[50], 150]);
  expect(pays(25, false, true)).toEqual([[100, 50], 200]);
  expect(pays(25, true, true)).toEqual([[100], 300]);
});

test("orphans and pairs need exactly fourteen tiles", () => {
  expect(total("taiwan", "19m19p19s1234567z123m1z")).toBe("These tiles do not make a complete hand.");
  expect(total("taiwan", "1133557799m1133557p")).toBe("These tiles do not make a complete hand.");
});
