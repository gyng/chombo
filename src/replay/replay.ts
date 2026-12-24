import type { Tile } from "../score/tiles";
import type { Meld } from "../score/types";

/** Counted from the winner in turn order, so 1 is the player to their right. */
export type Seat = 0 | 1 | 2 | 3;

export interface Discard {
  readonly tile: Tile;
  readonly sideways: boolean;
}

export interface Call {
  readonly meld: Meld;
  /** Null for a closed kan, and undefined when no tile was turned to show it. */
  readonly from: Seat | null | undefined;
  /** The tile that was turned sideways. */
  readonly tile?: Tile | undefined;
}

/** What one player leaves on the table. */
export interface Side {
  readonly discards: readonly Discard[];
  readonly calls: readonly Call[];
}

export interface Move {
  readonly seat: Seat;
  /** Missing when a set does not show which of its tiles was called. */
  readonly tile: Tile | undefined;
  readonly riichi: boolean;
  /** Who took this discard, if it was called. */
  readonly calledBy?: Seat;
}

export interface Replay {
  readonly moves: readonly Move[];
  /**
   * How many orders fit the table. Above 1, `moves` is only one of them, but the
   * rest is the same for all: every turn and call moves play on by a fixed amount.
   */
  readonly orders: number;
  readonly win: "tsumo" | "ron";
  readonly discarder: Seat | null;
  /** Tiles left to draw when the hand ended. */
  readonly left: number;
}

const DRAWS = 70;
const SEATS: readonly Seat[] = [0, 1, 2, 3];
const after = (seat: Seat, by = 1) => ((seat + by) % 4) as Seat;

interface State {
  readonly taken: readonly number[];
  readonly used: number;
  readonly seat: Seat;
  /** The turn began with a call, so there was no draw to win on. */
  readonly called: boolean;
}

interface Step {
  readonly move: Move;
  readonly next: State;
}

/**
 * Work out the order of play from what is left on the table. Turns pass to the
 * right, except when a call jumps to the caller, and called tiles are missing
 * from the discards. The last discard before a ron is the winning tile, which
 * is in the winner's hand.
 */
export function replay(sides: readonly [Side, Side, Side, Side], dealer: Seat): Replay | null {
  const calls = SEATS.flatMap((by) =>
    sides[by].calls.filter((call) => call.from !== null).map((call) => ({ ...call, by })),
  );
  const riichiAt = sides.map(({ discards }) => discards.findIndex((discard) => discard.sideways));
  const everyCall = (1 << calls.length) - 1;

  const finished = ({ taken, used, seat, called }: State) =>
    used === everyCall && SEATS.every((s) => taken[s] === sides[s].discards.length) && !(seat === 0 && called);

  function steps({ taken, used, seat }: State): Step[] {
    const out: Step[] = [];
    const discard = sides[seat].discards[taken[seat]!];
    if (discard) {
      out.push({
        move: { seat, tile: discard.tile, riichi: discard.sideways },
        next: { taken: taken.map((n, s) => (s === seat ? n + 1 : n)), used, seat: after(seat), called: false },
      });
    }
    calls.forEach(({ by, from, tile, meld }, index) => {
      if (used & (1 << index) || by === seat || (from !== undefined && from !== seat)) return;
      if (meld.type === "chi" && by !== after(seat)) return;
      // Nobody can call after declaring riichi.
      if (riichiAt[by]! >= 0 && taken[by]! > riichiAt[by]!) return;
      out.push({
        move: { seat, tile, riichi: false, calledBy: by },
        // A kan draws a replacement, so it can be won on.
        next: { taken, used: used | (1 << index), seat: by, called: meld.type !== "openKan" },
      });
    });
    return out;
  }

  const key = ({ taken, used, seat, called }: State) => `${taken.join()}|${used}|${seat}|${called}`;
  const known = new Map<string, number>();
  function count(state: State): number {
    const id = key(state);
    const seen = known.get(id);
    if (seen !== undefined) return seen;
    const total = (finished(state) ? 1 : 0) + steps(state).reduce((sum, { next }) => sum + count(next), 0);
    known.set(id, total);
    return total;
  }

  let state: State = { taken: [0, 0, 0, 0], used: 0, seat: dealer, called: false };
  const orders = count(state);
  if (orders === 0) return null;
  const moves: Move[] = [];
  let draws = 0;
  for (;;) {
    // A kan replacement comes from elsewhere, but shortens the wall by one all the same.
    if (!state.called) draws++;
    if (finished(state)) break;
    const step = steps(state).find(({ next }) => count(next) > 0)!;
    moves.push(step.move);
    state = step.next;
  }
  const closedKans = SEATS.flatMap((s) => sides[s].calls).filter((call) => call.from === null).length;
  const win = state.seat === 0 ? "tsumo" : "ron";
  return { moves, orders, win, discarder: win === "ron" ? state.seat : null, left: DRAWS - draws - closedKans };
}

export interface Luck {
  readonly riichi: "none" | "single" | "double";
  readonly ippatsu: boolean;
  readonly lastTile: boolean;
}

/** What the order of play says about the winner's hand. */
export function luckOf({ moves, orders, win, left }: Replay, sides: readonly [Side, Side, Side, Side]): Luck {
  const at = moves.findIndex((move) => move.seat === 0 && move.riichi);
  if (at < 0) return { riichi: "none", ippatsu: false, lastTile: left === 0 };
  const calm = (from: number, to: number) => moves.slice(from, to).every((move) => move.calledBy === undefined);
  const first = moves.findIndex((move) => move.seat === 0) === at && calm(0, at);
  // Nothing on the table shows when a closed kan was made, and one would end ippatsu.
  const kans = sides.some(({ calls }) => calls.some((call) => call.from === null));
  const since = moves.length - 1 - at;
  const soon = win === "tsumo" ? since === 3 : since <= 2;
  return {
    riichi: first && orders === 1 ? "double" : "single",
    // Only claimed when no other order could rule it out.
    ippatsu: orders === 1 && soon && !kans && calm(at, moves.length),
    lastTile: left === 0,
  };
}
