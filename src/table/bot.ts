import { seatWind } from "../game/game";
import { rankDiscards, stepsToReady } from "../score/discard";
import { countKinds, EAST, isDragon, isHonor, isTerminalOrHonor, rankOf } from "../score/tiles";
import type { Kind, Tile } from "../score/tiles";
import type { Act, View } from "./table";

/*
 * A player run by the computer. It is given a view like anybody else, so it can't peek.
 * It goes for speed, declares riichi whenever it can, calls when that leaves it a yaku, and gives up against a riichi if it is far behind.
 */

type Using = Extract<Act, { using: readonly Tile[] }>;
type Throw = Extract<Act, { do: "discard" }>;

const isSimple = (kind: Kind) => !isTerminalOrHonor(kind);

/** Whether a set of this tile is worth a yaku by itself. */
const isValue = ({ game, me }: View, kind: Kind) =>
  isDragon(kind) || kind === EAST + game.roundWind || kind === EAST + seatWind(game, me);

const stepsOf = (tiles: readonly Tile[], melds: number) => stepsToReady(countKinds(tiles), melds);
const without = (tiles: readonly Tile[], gone: readonly Tile[]) => {
  const left = [...tiles];
  for (const { kind, red } of gone) left.splice(left.findIndex((tile) => tile.kind === kind && tile.red === red), 1);
  return left;
};

/** The call to make on somebody's discard, if any gets closer without losing the way to a yaku. */
function callFor(view: View): Act | null {
  const { tiles, me, players, may, offered } = view, { melds } = players[me];
  if (!offered) return null;
  const now = stepsOf(tiles, melds.length);
  const hasValue = melds.some(({ tiles: [first] }) => isValue(view, first!.kind) && melds.length > 0)
    || Object.entries(countKinds(tiles)).some(([kind, count]) => count >= 3 && isValue(view, Number(kind)));
  const openSimple = melds.every((meld) => meld.tiles.every(({ kind }) => isSimple(kind)));
  const calls = may.filter((act): act is Using => act.do === "pon" || act.do === "chi");
  for (const call of calls) {
    const rest = without(tiles, call.using);
    if (stepsOf(rest, melds.length + 1) >= now) continue;
    const allSimple = openSimple && [offered.tile, ...call.using].every(({ kind }) => isSimple(kind))
      && rest.filter(({ kind }) => !isSimple(kind)).length <= 2;
    if ((call.do === "pon" && isValue(view, offered.tile.kind)) || hasValue || (allSimple && now <= 3)) return call;
  }
  return null;
}

/** How likely a tile is to be what somebody in riichi waits for. 0 is certainly safe. */
function danger(kind: Kind, view: View, seen: readonly number[]): number {
  const threats = view.players.filter((player, at) => player.riichi && at !== view.me);
  return Math.max(0, ...threats.map(({ pond }) => {
    const threw = (other: Kind) => pond.some(({ tile }) => tile.kind === other);
    if (threw(kind)) return 0;
    if (isHonor(kind)) return seen[kind]! >= 3 ? 1 : seen[kind]! === 2 ? 3 : 5;
    // A two-sided wait that takes this also takes the tile three away, so they would be furiten.
    const rank = rankOf(kind), covered = (rank <= 3 || threw(kind - 3)) && (rank >= 7 || threw(kind + 3));
    return covered ? 3 : rank === 1 || rank === 9 ? 5 : 8;
  }));
}

export function chooseAct(view: View): Act {
  const { may, me, game, players, tiles, dora } = view, { melds } = players[me];
  const can = (what: Act["do"]) => may.find((act) => act.do === what);
  const win = can("tsumo") ?? can("ron");
  if (win) return win;
  if (view.offered) return callFor(view) ?? { do: "pass" };
  const redeal = can("nineOrphans");
  // Ten different ones or more could still become thirteen orphans.
  if (redeal && new Set(tiles.filter(({ kind }) => isTerminalOrHonor(kind)).map(({ kind }) => kind)).size < 10) return redeal;

  const threatened = players.some(({ riichi }, at) => riichi && at !== me);
  const now = stepsOf(tiles, melds.length);
  const kan = may.find((act): act is Extract<Act, { kind: Kind }> => {
    if (act.do !== "closedKan" && act.do !== "addedKan") return false;
    if (threatened && now > 0) return false;
    return act.do === "addedKan" || stepsOf(tiles.filter(({ kind }) => kind !== act.kind), melds.length + 1) <= now;
  });
  if (kan) return kan;

  const throws = may.filter((act): act is Throw => act.do === "discard");
  if (throws.length === 1) return throws[0]!;
  const elsewhere = players.flatMap((player, at) => [
    ...(at === me ? [] : player.melds.flatMap((meld) => meld.tiles)),
    ...player.pond.filter(({ calledBy }) => calledBy === null).map(({ tile }) => tile),
  ]);
  const ranked = rankDiscards(tiles, melds, dora, { seatWind: seatWind(game, me), roundWind: game.roundWind }, elsewhere)
    .filter(({ tile }) => throws.some((act) => act.tile.kind === tile.kind));
  const best = ranked[0]!;
  const actFor = (tile: Tile, riichi: boolean) =>
    throws.find((act) => act.tile.kind === tile.kind && act.tile.red === tile.red && (act.riichi ?? false) === riichi);
  if (threatened && best.steps > 0) {
    const seen = countKinds([...tiles, ...melds.flatMap((meld) => meld.tiles), ...dora, ...elsewhere]);
    // One step away is worth a small risk.
    const risk = ({ tile }: { readonly tile: Tile }) => danger(tile.kind, view, seen);
    const safest = Math.min(...ranked.map(risk));
    const chosen = ranked.find((choice) => risk(choice) <= safest + (best.steps === 1 ? 2 : 0))!;
    return actFor(chosen.tile, false)!;
  }
  const ready = best.left > 0 ? actFor(best.tile, true) : undefined;
  return ready ?? actFor(best.tile, false) ?? throws[0]!;
}

