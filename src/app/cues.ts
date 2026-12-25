import { PLAYERS } from "../game/game";
import type { Player } from "../game/game";
import type { Act, View } from "../table/table";

/** Once this few tiles are left, the hand is nearly over. */
export const FEW = 10;

export type Call = "chi" | "pon" | "kan" | "riichi";
export interface Cues {
  /** Somebody called out. */
  readonly call: { readonly by: Player; readonly what: Call } | null;
  /** Another dora indicator was turned over. */
  readonly dora: boolean;
  /** Somebody else picked up a tile, or this player did. */
  readonly drew: "me" | "other" | null;
  /** The one thing most worth looking up for. */
  readonly ask: "win" | "call" | "turn" | "furiten" | "few" | null;
}

const CALLS: Partial<Record<Act["do"], Call>> = { chi: "chi", pon: "pon", openKan: "kan", closedKan: "kan", addedKan: "kan" };

/** What there is to hear and see about a move, from what one player saw before and after it. */
export function cuesOf(before: View, after: View, by: Player, did: Act): Cues {
  // An offer is only taken once everybody has answered, so go by what is on the table.
  const caller = PLAYERS.find((player) => after.players[player].melds.length > before.players[player].melds.length);
  const call = did.do === "discard" ? (did.riichi ? { by, what: "riichi" as const } : null)
    : caller !== undefined ? { by: caller, what: CALLS[after.players[caller].melds.at(-1)!.type as Act["do"]] ?? "kan" }
    : did.do === "addedKan" ? { by, what: "kan" as const } : null;
  if (after.ending) return { call: before.ending ? null : call, dora: false, drew: null, ask: null };

  const has = (view: View, ...what: readonly Act["do"][]) => view.may.some((may) => what.includes(may.do));
  const mine = after.drew !== null && after.drew !== before.drew;
  const other = after.turn !== null && after.turn !== after.me && after.left < before.left;
  // After riichi every tile but a winning one is thrown straight away.
  const choice = after.may.length > 1;
  return {
    call, dora: after.dora.length > before.dora.length, drew: mine ? "me" : other ? "other" : null,
    ask: has(after, "ron", "tsumo") && (mine || !has(before, "ron", "tsumo")) ? "win"
      : has(after, "chi", "pon", "openKan") && !has(before, "chi", "pon", "openKan") ? "call"
      : after.furiten && !before.furiten ? "furiten"
      : before.left > FEW && after.left <= FEW ? "few"
      : mine && choice ? "turn" : null,
  };
}
