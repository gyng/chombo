import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseTiles } from "../score/tiles";
import type { Wind } from "../score/tiles";
import type { MeldType } from "../score/types";
import { scoreChina } from "./china";
import type { ChinaWin } from "./china";
import { sum } from "./shared";

// Hands scored by an unrelated implementation. See tools/make_china_fixtures.py.
interface Case {
  melds: [MeldType, number][]; tiles: number[]; winning: number; drawn: boolean; ofKind: boolean; kong: boolean; last: boolean;
  seat: Wind; round: Wind; fans: Record<string, [points: number, times: number]>;
}
const cases = JSON.parse(readFileSync(new URL("./china-hands.json", import.meta.url), "utf8")) as Case[];

const tile = (kind: number) => ({ kind, red: false });
const winOf = (c: Case): ChinaWin => ({
  hand: {
    concealed: [...c.tiles, c.winning].map(tile), winningTile: tile(c.winning),
    melds: c.melds.map(([type, kind]) => ({
      type, tiles: (type === "chi" ? [kind, kind + 1, kind + 2] : Array<number>(type === "pon" ? 3 : 4).fill(kind)).map(tile),
    })),
  },
  selfDrawn: c.drawn, seatWind: c.seat, roundWind: c.round, lastTile: c.last, lastOfKind: c.ofKind,
  afterKong: c.kong && c.drawn, robbedKong: c.kong && !c.drawn, firstTurn: false, flowers: [], animals: [],
});

/** The reference follows a later Chinese reading, which pays less than the 2006 rulebook in these places. */
const THEIRS = { points: { twoConcealedKongs: 6, mixedKongs: 5 }, closedByNature: true };

test(`agrees with the reference scorer on ${cases.length} Chinese hands`, () => {
  const wrong = cases.flatMap((c) => {
    const lines = scoreChina(winOf(c), THEIRS) ?? [];
    const theirs = Object.entries(c.fans).reduce((total, [, [points, times]]) => total + points * times, 0);
    return sum(lines) === theirs ? [] : [{ hand: JSON.stringify(c), ours: lines.map(({ name, value }) => `${name} ${value}`).join(", "), theirs }];
  });
  expect(wrong.slice(0, 12)).toEqual([]);
  expect(wrong.length).toBe(0);
}, 30_000);

test("refuses tiles that are not a hand", () => {
  const concealed = parseTiles("123m456p789s1234z5z");
  expect(scoreChina({ ...winOf(cases[0]!), hand: { concealed, melds: [], winningTile: concealed[13]! } })).toBeNull();
});
