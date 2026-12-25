import { useEffect, useSyncExternalStore } from "react";
import { newGame, PLAYERS } from "../game/game";
import type { Player } from "../game/game";
import type { Wind } from "../score/tiles";
import { chooseAct } from "../table/bot";
import { act, deal, legal, viewFor } from "../table/table";
import type { Act, Table, View } from "../table/table";
import { shuffled } from "../table/wall";
import { stored } from "./stored";

/** A game on this phone. The screen never sees this, only its own view of it. */
interface Match {
  readonly version: 1;
  readonly me: Player;
  readonly table: Table;
}
/** Saving makes two of the tile that was just drawn, which is one of the hand's own. */
function whole(saved: Match): Match {
  const { table } = saved, { phase } = table;
  if (phase.is !== "turn" || !phase.drew) return saved;
  const { drew } = phase;
  const own = table.seats[phase.turn].tiles.findLast(({ kind, red }) => kind === drew.kind && red === drew.red) ?? drew;
  return { ...saved, table: { ...table, phase: { ...phase, drew: own } } };
}
const match = stored("chombo.play", (saved): Match | null => ((saved as Match | null)?.version === 1 ? whole(saved as Match) : null));
export const isPlaying = () => { const now = match.get(); return now !== null && !now.table.game.over; };

const chance = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** What the screen needs, whoever is at the other end: this phone, a friend's, or a server. */
export interface Playing {
  readonly view: View | null;
  readonly send: (act: Act) => void;
  /** The next hand, once this one is over. */
  readonly next: () => void;
  readonly begin: (lastRound: Wind) => void;
  readonly leave: () => void;
}

/** What happened, as this player saw it. */
export type Watcher = (before: View, after: View, by: Player, did: Act) => void;

/** Three players run by this phone. They wait while something covers the table. */
export function usePlay(waiting: boolean, onMove: Watcher): Playing {
  const now = useSyncExternalStore(match.watch, match.get);
  const move = (from: Match, player: Player, did: Act) => {
    const table = act(from.table, player, did);
    match.set({ ...from, table });
    onMove(viewFor(from.table, from.me), viewFor(table, from.me), player, did);
  };

  useEffect(() => {
    if (!now || waiting) return;
    const { table, me } = now, { phase } = table;
    const next = PLAYERS.find((player) => player !== me && legal(table, player).length > 0);
    const mine = legal(table, me);
    // After riichi there is nothing left to choose, except to win or make a kan.
    const forced = next === undefined && mine.length === 1 && table.seats[me].riichi ? mine[0] : undefined;
    if (next === undefined && !forced) return;
    const pace = phase.is === "offer" ? 120 : phase.is === "turn" && phase.drew === null ? 500 : 620;
    const timer = setTimeout(() => {
      if (forced) move(now, me, forced);
      else move(now, next!, chooseAct(viewFor(table, next!)));
    }, pace);
    return () => clearTimeout(timer);
  });

  return {
    view: now && viewFor(now.table, now.me),
    send: (did) => {
      // A second tap may come after the turn has passed.
      if (now && legal(now.table, now.me).some((may) => may.do === did.do)) move(now, now.me, did);
    },
    next: () => { if (now && !now.table.game.over) match.set({ ...now, table: deal(now.table.game, shuffled(chance)) }); },
    begin: (lastRound) => match.set({ version: 1, me: Math.floor(chance() * 4) as Player, table: deal(newGame(lastRound), shuffled(chance)) }),
    leave: () => match.set(null),
  };
}
