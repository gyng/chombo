import { expect, test } from "vitest";
import { parseTiles } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { luckOf, replay } from "./replay";
import type { Call, Discard, Move, Seat, Side } from "./replay";

type Sides = [Side, Side, Side, Side];
const NONE: Side = { discards: [], calls: [] };
const pond = (text: string, riichi = -1): Discard[] => parseTiles(text).map((tile, i) => ({ tile, sideways: i === riichi }));
const side = (text: string, riichi?: number, calls: Call[] = []): Side => ({ discards: pond(text, riichi), calls });
const pon = (text: string, from: Seat): Call => {
  const tiles = parseTiles(text);
  return { meld: { type: "pon", tiles }, from, tile: tiles[0] };
};
const seats = (moves: readonly Move[]) => moves.map((move) => move.seat).join("");

test("turns pass to the right, and the player due next gave up the winning tile", () => {
  const table: Sides = [side("12m"), side("34m"), side("5m"), side("67m")];
  const found = replay(table, 3)!;
  expect(seats(found.moves)).toBe("3012301");
  expect(found).toMatchObject({ win: "ron", discarder: 2, orders: 1, left: 62 });
  expect(replay([side("1m"), side("2m"), side("3m"), side("4m")], 0)).toMatchObject({ win: "tsumo", discarder: null });
});

test("a call jumps to the caller, and the called tile is put back", () => {
  // The dealer's first discard was taken by the player across.
  const table: Sides = [side("1m"), side(""), side("9s", -1, [pon("777z", 0)]), side("2m")];
  const found = replay(table, 0)!;
  expect(found.moves[0]).toMatchObject({ seat: 0, calledBy: 2, tile: parseTiles("7z")[0] });
  expect(seats(found.moves)).toBe("0230");
  expect(found).toMatchObject({ win: "ron", discarder: 1 });
});

test("a table that cannot happen has no replay", () => {
  expect(replay([side("1m"), NONE, side("123m"), NONE], 0)).toBe(null);
});

test("riichi, double riichi, ippatsu and the last tile are worked out", () => {
  const luck = (table: Sides, dealer: Seat) => luckOf(replay(table, dealer)!, table);
  const early: Sides = [side("1m", 0), side("2m"), side("3m"), side("4m")];
  expect(luck(early, 0)).toEqual({ riichi: "double", ippatsu: true, lastTile: false });
  const late: Sides = [side("123m", 1), side("234m"), side("345m"), side("456m")];
  expect(luck(late, 0)).toEqual({ riichi: "single", ippatsu: false, lastTile: false });
  const quick: Sides = [side("123m", 2), side("234m"), side("345m"), side("45m")];
  expect(luck(quick, 0)).toMatchObject({ riichi: "single", ippatsu: true });
  const closedKan: Call = { meld: { type: "closedKan", tiles: parseTiles("1111z") }, from: null };
  expect(luck([quick[0], { ...quick[1], calls: [closedKan] }, quick[2], quick[3]], 0).ippatsu).toBe(false);
  // 70 draws: the winner takes the last one after 69 discards.
  const long = "1".repeat(18) + "m";
  const full: Sides = [side(long.slice(1)), side(long), side(long.slice(1)), side(long.slice(1))];
  expect(replay(full, 1)).toMatchObject({ left: 0, win: "ron" });
  expect(luck(full, 1).lastTile).toBe(true);
});

test("random games are put back in an order that leaves the same table", () => {
  let state = 11;
  const random = (limit: number) => (state = (state * 48271) % 2147483647) % limit;
  let exact = 0, checked = 0;
  for (let run = 0; run < 400; run++) {
    const dealer = random(4) as Seat;
    const discards: Discard[][] = [[], [], [], []], calls: Call[][] = [[], [], [], []];
    const riichi = [false, false, false, false];
    const truth: string[] = [];
    let seat = dealer, called = false;
    const length = 4 + random(60);
    while (truth.length < length || (seat === 0 && called)) {
      const tile: Tile = { kind: random(34), red: false };
      const by = ((seat + 1 + random(3)) % 4) as Seat;
      if (random(24) === 0 && !riichi[by] && calls[by]!.length < 4) {
        const type = (["pon", "openKan"] as const)[random(4) === 0 ? 1 : 0]!;
        calls[by]!.push({ meld: { type, tiles: [tile, tile, tile] }, from: seat, tile });
        truth.push(`${seat}:${tile.kind}>${by}`);
        seat = by;
        called = type === "pon";
      } else {
        const declares = !riichi[seat] && calls[seat]!.length === 0 && random(20) === 0;
        if (declares) riichi[seat] = true;
        discards[seat]!.push({ tile, sideways: declares });
        truth.push(`${seat}:${tile.kind}`);
        seat = ((seat + 1) % 4) as Seat;
        called = false;
      }
    }
    const table = [0, 1, 2, 3].map((s) => ({ discards: discards[s]!, calls: calls[s]! })) as unknown as Sides;
    const found = replay(table, dealer)!;
    const got = found.moves.map((m) => `${m.seat}:${m.tile!.kind}${m.calledBy === undefined ? "" : `>${m.calledBy}`}`);
    expect([...got].sort()).toEqual([...truth].sort());
    // Every turn and call moves play on by a fixed amount, so these hold for any order that fits.
    expect(found.discarder).toBe(seat === 0 ? null : seat);
    expect(found.left).toBe(70 - (truth.length + 1 - calls.flat().filter((call) => call.meld.type === "pon").length));
    checked++;
    if (found.orders === 1) {
      exact++;
      expect(got).toEqual(truth);
    }
  }
  console.log(`${exact} of ${checked} random games had only one possible order`);
  expect(exact).toBeGreaterThan(50);
});
