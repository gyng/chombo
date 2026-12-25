import { expect, it } from "vitest";
import { newGame } from "../game/game";
import type { Player } from "../game/game";
import { chooseAct } from "../table/bot";
import { act, deal, legal, viewFor } from "../table/table";
import { seeded, shuffled } from "../table/wall";
import { cuesOf, FEW } from "./cues";

it("says each thing once, when it happens", () => {
  const heard: Record<string, number> = {}, count = (what: string) => { heard[what] = (heard[what] ?? 0) + 1; };
  for (let seed = 1; seed <= 8; seed++) {
    let table = deal(newGame(0), shuffled(seeded(seed)));
    const wanted = { riichi: 0, dora: 0 }, got = { riichi: 0, dora: 0 }, melds = { wanted: 0, got: 0 };
    let few = 0;
    while (table.phase.is !== "over") {
      const by = ([0, 1, 2, 3] as const).find((player) => legal(table, player).length > 0) as Player;
      const did = chooseAct(viewFor(table, by)), before = viewFor(table, 0);
      table = act(table, by, did);
      const after = viewFor(table, 0), cues = cuesOf(before, after, by, did);
      if (did.do === "discard" && did.riichi) wanted.riichi++;
      if (cues.call?.what === "riichi") got.riichi++;
      wanted.dora += after.ending ? 0 : after.dora.length - before.dora.length;
      if (cues.dora) got.dora++;
      const sets = (view: typeof after) => ([0, 1, 2, 3] as const).reduce<number>((sum, player) => sum + view.players[player].melds.length, 0);
      melds.wanted += sets(after) - sets(before);
      if (cues.call && cues.call.what !== "riichi" && did.do !== "addedKan") melds.got++;
      if (cues.ask === "win") expect(after.may.some((may) => may.do === "ron" || may.do === "tsumo")).toBe(true);
      if (cues.ask === "turn") expect(after.turn).toBe(0);
      if (cues.ask === "few") { few++; expect(after.left).toBeLessThanOrEqual(FEW); }
      if (after.ending) expect([cues.ask, cues.dora, cues.drew]).toEqual([null, false, null]);
      if (cues.ask) count(cues.ask);
      if (cues.call) count(cues.call.what);
    }
    expect(got).toEqual(wanted);
    expect(melds.got).toBe(melds.wanted);
    expect(few).toBeLessThanOrEqual(1);
  }
  expect(Object.keys(heard).sort()).toEqual(expect.arrayContaining(["call", "chi", "few", "pon", "riichi", "turn", "win"]));
}, 60_000);
