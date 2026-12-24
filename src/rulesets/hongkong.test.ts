import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { Wind } from "../score/tiles";
import type { MeldType } from "../score/types";
import { scoreHongKong } from "./hongkong";
import { sum } from "./shared";

// Hands scored by an unrelated implementation. See tools/make_hongkong_fixtures.cjs.
interface Case {
  melds: [MeldType, number][]; tiles: number[]; winning: number; drawn: boolean; kong: boolean; last: boolean; robbed: boolean;
  seat: Wind; round: Wind; flowers: number[]; expected: number | string;
}
const cases = JSON.parse(readFileSync(new URL("./hongkong-hands.json", import.meta.url), "utf8")) as Case[];
const tile = (kind: number) => ({ kind, red: false });

test(`agrees with the reference scorer on ${cases.length} Hong Kong hands`, () => {
  const wrong = cases.flatMap((c) => {
    const lines = scoreHongKong({
      hand: {
        concealed: c.tiles.map(tile), winningTile: tile(c.winning),
        melds: c.melds.map(([type, kind]) => ({
          type, tiles: (type === "chi" ? [kind, kind + 1, kind + 2] : Array<number>(type === "pon" ? 3 : 4).fill(kind)).map(tile),
        })),
      },
      selfDrawn: c.drawn, seatWind: c.seat, roundWind: c.round, lastTile: c.last, afterKong: c.kong, robbedKong: c.robbed,
      firstTurn: false, flowers: c.flowers, animals: [],
    }) ?? [];
    // Theirs has no numbers for limit hands, so only check that ours is as big.
    const big = sum(lines) >= 10 || lines.some(({ name }) => name === "Small winds" || name === "Big three dragons");
    // Theirs has no seven pairs, and only counts concealed pongs without kongs, so ours can be worth more.
    const ours = lines[0]?.name === "All concealed pongs" || lines[0]?.name === "Seven pairs";
    const agrees = typeof c.expected === "string" ? big : sum(lines) === c.expected || (ours && sum(lines) > c.expected);
    return agrees ? [] : [{ hand: JSON.stringify(c), ours: lines.map(({ name, value }) => `${name} ${value}`).join(", ") }];
  });
  expect(wrong.slice(0, 8)).toEqual([]);
  expect(wrong.length).toBe(0);
});
