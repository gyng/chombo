import { expect, it } from "vitest";
import { newGame, PLAYERS } from "../game/game";
import type { Player } from "../game/game";
import { chooseAct } from "../table/bot";
import { act, deal, legal, viewFor } from "../table/table";
import type { Table } from "../table/table";
import { shuffled } from "../table/wall";
import { HAND, placesOf, TILE } from "./places";
import type { Place } from "./places";

/** Always the same games. */
function dice(seed: number) {
  let state = seed;
  return () => { state = (state * 1103515245 + 12345) % 2 ** 31; return state / 2 ** 31; };
}
/** The part of the table a tile covers, as left, right, far and near. */
function covers({ seat, x, z, pose, sideways }: Place) {
  const deep = pose === "standing" ? TILE.thick : sideways ? TILE.wide : TILE.tall, wide = sideways ? TILE.tall : TILE.wide;
  const box = [x - wide / 2, x + wide / 2, z - deep / 2, z + deep / 2] as const, [a, b, c, d] = box;
  return ([box, [c, d, -b, -a], [-b, -a, -d, -c], [-d, -c, a, b]] as const)[seat]!;
}
const clash = (a: Place, b: Place) => {
  const [l, r, t, u] = covers(a), [l2, r2, t2, u2] = covers(b);
  return l < r2 - 0.02 && l2 < r - 0.02 && t < u2 - 0.02 && t2 < u - 0.02;
};

it("finds room for four kans", () => {
  const view = viewFor(deal(newGame(0), shuffled(dice(1))), 0);
  const kan = (kind: number, closed: boolean) => {
    const tiles = [0, 1, 2, 3].map(() => ({ kind, red: false }));
    return closed ? { type: "closedKan" as const, tiles, from: null, called: null } : { type: "openKan" as const, tiles, from: 0 as Player, called: tiles[0]! };
  };
  for (const closed of [true, false]) {
    const melds = [1, 2, 3, 4].map((kind) => kan(kind, closed)), players = view.players.map((one, i) => (i === 1 ? { ...one, melds, held: 2 } : one)) as unknown as typeof view.players;
    const places = placesOf({ ...view, players });
    expect(places.flatMap((a, i) => places.slice(i + 1).filter((b) => clash(a, b)).map((b) => `${a.key} and ${b.key}`))).toEqual([]);
    expect(Math.max(...places.map(({ x }) => Math.abs(x)))).toBeLessThan(HAND + 0.75);
  }
});

it("puts called sets in the corners, where they never move and nothing overlaps", () => {
  const most = [0, 0, 0, 0, 0], wrong = new Set<string>();
  let added = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const random = dice(seed);
    let table: Table = deal(newGame(0), shuffled(random)), before = new Map<string, Place>();
    for (let n = 0; n < 400; n++) {
      const who = PLAYERS.find((player) => legal(table, player).length > 0);
      if (who === undefined) break;
      // Players who call whatever they can.
      const all = legal(table, who), call = all.find(({ do: what }) => /Kan$/.test(what)) ?? all.find(({ do: what }) => what === "pon") ?? all.find(({ do: what }) => what === "chi");
      const melds = PLAYERS.map((player) => table.seats[player].melds.length).join();
      table = act(table, who, call ?? chooseAct(viewFor(table, who)));
      if (melds === PLAYERS.map((player) => table.seats[player].melds.length).join() && call?.do !== "addedKan") continue;
      const places = placesOf(viewFor(table, 0 as Player)), now = new Map(places.map((place) => [place.key, place]));
      expect(now.size).toBe(places.length);
      places.forEach((a, i) => places.slice(i + 1).forEach((b) => { if (clash(a, b)) wrong.add(`${seed}: ${a.key} and ${b.key}`); }));
      for (const [key, { x, z, set }] of before) if (set && now.has(key) && (now.get(key)!.x !== x || now.get(key)!.z !== z)) wrong.add(`${seed}: ${key} moved`);
      for (const { key, x, z } of places) if (Math.abs(x) > HAND + 0.75 || z > HAND + 0.75) wrong.add(`${seed}: ${key} is off the table`);
      for (const player of PLAYERS) most[table.seats[player].melds.length]!++;
      added += places.filter(({ key }) => key.endsWith("added")).length;
      before = now;
    }
  }
  expect([...wrong].slice(0, 8)).toEqual([]);
  // The games really did have full corners and kans made from a pon.
  expect(most[4]).toBeGreaterThan(0);
  expect(added).toBeGreaterThan(0);
}, 30_000);
