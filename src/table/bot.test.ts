import { expect, it } from "vitest";
import { newGame, PLAYERS } from "../game/game";
import { parseTiles, tileName } from "../score/tiles";
import { chooseAct } from "./bot";
import { act, deal, legal, viewFor } from "./table";
import type { View } from "./table";
import { seeded, shuffled } from "./wall";

it("plays a game to the end by itself, and wins hands", () => {
  const random = seeded(5), ended: Record<string, number> = {};
  const thought: number[] = [];
  let game = newGame(0);
  for (let hand = 0; hand < 25 && !game.over; hand++) {
    let table = deal(game, shuffled(random));
    while (table.phase.is !== "over") {
      const player = PLAYERS.find((p) => legal(table, p).length > 0)!, started = performance.now();
      const chosen = chooseAct(viewFor(table, player));
      thought.push(performance.now() - started);
      table = act(table, player, chosen);
    }
    ended[table.phase.ending.how] = (ended[table.phase.ending.how] ?? 0) + 1;
    game = table.game;
  }
  expect(game.over).toBe(true);
  expect(ended["win"]).toBeGreaterThan(1);
  // Nobody should notice it thinking, even on a much slower phone. One in a hundred may be held up by something else.
  const usual = thought.sort((a, b) => a - b)[Math.floor(thought.length * 0.99)]!;
  if (process.env["SHOW"]) console.log(`thinks for ${thought[Math.floor(thought.length / 2)]!.toFixed(1)} ms, at most ${usual.toFixed(1)} ms`);
  expect(usual).toBeLessThan(150);
}, 60_000);

const player = { held: 13, melds: [], pond: [], riichi: false };
const view = (change: Partial<View>): View => ({
  me: 0, game: newGame(0), tiles: [], drew: null, players: [player, player, player, player], dora: parseTiles("9s"), left: 50, turn: 0,
  offered: null, may: [], furiten: false, ending: null, ...change,
});

it("throws a safe tile against a riichi when it is far from ready", () => {
  const tiles = parseTiles("147m258p369s12345z");
  const pond = parseTiles("4m").map((tile) => ({ tile, riichi: true, calledBy: null }));
  const chosen = chooseAct(view({
    tiles, may: tiles.map((tile) => ({ do: "discard" as const, tile })),
    players: [player, { ...player, riichi: true, pond }, player, player],
  }));
  expect(chosen.do === "discard" && tileName(chosen.tile)).toBe("4m");
});

it("calls dragons, but not a set that would leave it without a yaku", () => {
  const tiles = parseTiles("123m456p78s1199m55z");
  const offer = (tile: string, using: string, how: "pon" | "chi") => chooseAct(view({
    tiles, turn: null, offered: { tile: parseTiles(tile)[0]!, from: 3 }, may: [{ do: how, using: parseTiles(using) }, { do: "pass" }],
  })).do;
  expect(offer("5z", "55z", "pon")).toBe("pon");
  expect(offer("9m", "99m", "pon")).toBe("pass");
  expect(offer("9s", "78s", "chi")).toBe("pass");
});
