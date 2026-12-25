import { expect, it } from "vitest";
import type { Game, Player } from "../game/game";
import { newGame, PLAYERS } from "../game/game";
import { rankDiscards, waitsOf } from "../score/discard";
import { parseTile, parseTiles, tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import type { Act, Table, View } from "./table";
import { act, deal, left, legal, viewFor } from "./table";
import { doraAt, fullSet, LIVE, seeded, shuffled, uraAt } from "./wall";

const names = (tiles: readonly Tile[]) => tiles.map(tileName).sort().join(" ");
const every = names(fullSet());

/** Where all the tiles are, counted from the table rather than the wall. */
function whereabouts({ seats, wall, drawn, kans }: Table): Tile[] {
  return [
    ...seats.flatMap(({ tiles, melds, pond }) => [...tiles, ...melds.flatMap((meld) => meld.tiles), ...pond.filter(({ calledBy }) => calledBy === null).map(({ tile }) => tile)]),
    ...wall.slice(drawn, LIVE), ...wall.slice(LIVE + kans),
  ];
}

/** Wins and declares when it can, throws well, and calls now and then. */
function choose(view: View, random: () => number): Act {
  const { may } = view, of = (...kinds: Act["do"][]) => may.find((one) => kinds.includes(one.do));
  const win = of("tsumo", "ron");
  if (win && random() < 0.95) return win;
  const kan = of("closedKan", "addedKan");
  if (kan && random() < 0.7) return kan;
  if (view.offered) {
    const calls = may.filter(({ do: what }) => what !== "pass" && what !== "ron");
    return calls.length > 0 && random() < 0.3 ? calls[Math.floor(random() * calls.length)]! : { do: "pass" };
  }
  const nine = of("nineOrphans");
  if (nine && random() < 0.5) return nine;
  const riichi = may.filter((one) => one.do === "discard" && one.riichi);
  if (riichi.length > 0 && random() < 0.8) return riichi[Math.floor(random() * riichi.length)]!;
  const throws = may.filter((one): one is Extract<Act, { do: "discard" }> => one.do === "discard" && !one.riichi);
  if (throws.length === 1 || random() < 0.05) return throws[Math.floor(random() * throws.length)]!;
  const best = rankDiscards(view.tiles, view.players[view.me].melds, view.dora, { seatWind: 0, roundWind: 0 });
  return throws.find(({ tile }) => best.some((one, at) => at === 0 && one.tile.kind === tile.kind)) ?? throws[0]!;
}

const worthOf = ({ points, sticks }: Game) => points.reduce((sum, value) => sum + value, sticks * 1000);

/** More for a longer look: TABLE_GAMES=12 npx vitest run src/table. Give TABLE_FIRST too to split it up. */
const GAMES = Number(process.env["TABLE_GAMES"] ?? 1), FIRST = Number(process.env["TABLE_FIRST"] ?? 0);

it("plays whole games without losing a tile or a point, or showing anybody too much", () => {
  const seen = new Map<string, number>(), note = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
  for (let match = 0; match < GAMES; match++) {
    const random = seeded(FIRST + match);
    let game = newGame(1);
    for (let hand = 0; hand < 30 && !game.over; hand++) {
      const wall = shuffled(random), log: [Player, Act][] = [];
      let table = deal(game, wall);
      while (table.phase.is !== "over") {
        const who = PLAYERS.filter((player) => legal(table, player).length > 0);
        // Somebody can always go on, and whoever could take a tile may answer in any order.
        expect(who.length).toBeGreaterThan(0);
        const player = who[Math.floor(random() * who.length)]!, view = viewFor(table, player);
        const chosen = choose(view, random);
        log.push([player, chosen]);
        table = act(table, player, chosen);
        if (chosen.do !== "discard" && chosen.do !== "pass") note(chosen.do);
        expect(worthOf(table.game)).toBe(100000);
        if (log.length % 9 === 0) expect(names(whereabouts(table))).toBe(every);
        for (const { tiles, melds, riichi } of table.seats) {
          expect(tiles.length + melds.length * 3 - 13).toBeLessThanOrEqual(1);
          if (riichi && tiles.length % 3 === 1) expect(waitsOf(tiles)!.length).toBeGreaterThan(0);
        }
      }
      expect(left(table)).toBeGreaterThanOrEqual(0);
      const { ending } = table.phase;
      note(ending.how === "abort" ? ending.why : ending.how);
      if (ending.how === "win") { if (ending.wins.length > 1) note("several winners"); for (const { score } of ending.wins) for (const { id } of [...score.yaku, ...score.yakuman]) note(id); }
      // The same moves on the same wall give the same hand, also after a trip over the network.
      const again = log.reduce((now, [player, move]) => act(now, player, JSON.parse(JSON.stringify(move)) as Act), JSON.parse(JSON.stringify(deal(game, wall))) as Table);
      expect(again).toEqual(table);
      game = table.game;
    }
  }
  if (GAMES > 1) console.log([...seen].sort((a, b) => b[1] - a[1]).map(([what, count]) => `${what} ${count}`).join(", "));
  for (const what of ["win", "chi", "pon", "riichi"]) expect(seen.get(what) ?? 0, what).toBeGreaterThan(0);
}, 110_000);

/** A wall that deals these hands, East first, and then draws these tiles. */
function rigged(hands: readonly string[], draws: string, dora = "9m"): Table {
  const spare = fullSet();
  const take = (tile: Tile) => spare.splice(spare.findIndex((other) => other.kind === tile.kind && other.red === tile.red), 1)[0]!;
  const front = [...hands, draws].flatMap((text) => parseTiles(text).map(take)), indicator = take(parseTile(dora));
  const wall = [...front, ...spare];
  wall.splice(LIVE + 4, 0, indicator);
  return deal(newGame(1), wall);
}
const JUNK = ["147m258p369s1234z", "258m369p147s1234z", "369m147p258s1234z"];
const go = (table: Table, ...moves: readonly (readonly [Player, Act])[]) => moves.reduce((now, [player, move]) => act(now, player, move), table);
const discard = (tile: string, riichi?: true): Act => ({ do: "discard", tile: parseTile(tile), ...(riichi && { riichi }) });
const may = (table: Table, player: Player) => legal(table, player).map(({ do: what }) => what);

it("lets nobody win on what they threw themselves", () => {
  // Waits on 1 and 4 man, but threw a 1 man, so only a draw will do.
  const start = rigged(["23m456p789p45688s", ...JUNK], "1m4m");
  const thrown = go(start, [0, discard("1m")]);
  expect(viewFor(thrown, 0).furiten).toBe(true);
  const four = thrown.phase.is === "offer" ? go(thrown, ...PLAYERS.filter((p) => may(thrown, p).length > 0).map((p) => [p, { do: "pass" }] as const)) : thrown;
  expect(may(go(four, [1, discard("4m")]), 0)).not.toContain("ron");
});

it("scores double riichi, ippatsu and the dora it points to", () => {
  const start = rigged(["23m456p789p45688s", ...JUNK], "9s4m", "4z");
  const won = go(start, [0, discard("9s", true)], [1, discard("4m")]);
  const ended = go(won, [0, { do: "ron" }]);
  if (ended.phase.is !== "over" || ended.phase.ending.how !== "win") throw new Error("no win");
  const { score } = ended.phase.ending.wins[0]!;
  expect(score.yaku.map(({ id }) => id)).toEqual(expect.arrayContaining(["doubleRiichi", "ippatsu", "pinfu"]));
  // The stick is paid, and comes back with the win.
  expect(ended.game.points[0] - 25000).toBe(score.total - 1000);
});

it("doesn't let a call be swapped for the same thing", () => {
  const start = rigged(["1199m147p258s123z", "3456m258p369s123z", ...JUNK.slice(1)], "3m");
  const called = go(start, [0, discard("3m")], [1, { do: "chi", using: parseTiles("45m") }]);
  const throws = legal(called, 1).flatMap((one) => (one.do === "discard" ? [tileName(one.tile)] : []));
  expect(throws).not.toContain("3m");
  expect(throws).not.toContain("6m");
});

it("refuses a move that isn't allowed", () => {
  const start = rigged(["147m258p369s1234z", ...JUNK.slice(1), "147m258p369s1235z"], "5z");
  expect(() => act(start, 1, discard("1z"))).toThrow();
  expect(() => act(start, 0, { do: "tsumo" })).toThrow();
  expect(() => act(start, 0, discard("9m"))).toThrow();
});

it("keeps other hands and the wall to itself", () => {
  const table = deal(newGame(1), shuffled(seeded(7)));
  for (const me of PLAYERS) {
    const text = JSON.stringify(viewFor(table, me));
    for (const other of PLAYERS) if (other !== me) expect(text).not.toContain(JSON.stringify(table.seats[other].tiles));
    expect(Object.keys(viewFor(table, me))).not.toContain("wall");
    expect(viewFor(table, me).dora).toEqual([doraAt(table.wall, 0)]);
    expect(text).not.toContain(`"ura":[${JSON.stringify(uraAt(table.wall, 0))}`);
  }
});
