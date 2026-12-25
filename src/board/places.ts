import { PLAYERS } from "../game/game";
import type { Player } from "../game/game";
import type { Tile } from "../score/tiles";
import type { MeldType } from "../score/types";
import type { View } from "../table/table";

/*
 * Where every tile lies. One tile is 1 wide. Each player has the same table in front of them: x to their right, z towards them.
 * `seat` then turns it: 0 for whoever is looking, then right, across and left.
 */
export const TILE = { wide: 1, tall: 1.34, thick: 0.72 };
/** Half the middle display. */
export const MIDDLE = 3.1;
const POND = MIDDLE + 0.3 + TILE.tall / 2, ROW = TILE.tall + 0.05, COLUMN = TILE.wide + 0.03;
export const HAND = POND + 2 * ROW + TILE.tall / 2 + 0.95;

/** How far right called sets go. The next player's tiles start just beyond. */
const CORNER = HAND - 0.75;

export type Pose = "up" | "down" | "standing";
export interface Place {
  /** The same tile keeps its key while it stays in the same part of the table. */
  readonly key: string;
  readonly tile: Tile | null;
  readonly seat: number;
  readonly x: number;
  readonly z: number;
  readonly pose: Pose;
  /** Turned on its side, like the tile that declares riichi. */
  readonly sideways: boolean;
  /** The called set it belongs to, and the middle of that set. */
  readonly set?: { readonly n: number; readonly x: number; readonly z: number; readonly type: MeldType };
  /** The one tile of a set that makes the noise. */
  readonly leads?: boolean;
  /** Where it comes from when it first appears: somebody's hand, or the end of their discards. */
  readonly from: { readonly seat: number; readonly x: number; readonly z: number; readonly pose: Pose };
}

const seatOf = (me: Player, player: Player) => (player - me + 4) % 4;

/** Discards in rows of six. The third row takes whatever is left. */
function pondSpots(turned: readonly boolean[]): { x: number; z: number }[] {
  let row = 0, x = -3 * COLUMN, inRow = 0;
  return turned.map((sideways) => {
    if (inRow === 6 && row < 2) { row++; inRow = 0; x = -3 * COLUMN; }
    const wide = sideways ? TILE.tall + 0.03 : COLUMN, spot = { x: x + wide / 2, z: POND + row * ROW };
    x += wide;
    inRow++;
    return spot;
  });
}

export function placesOf(view: View): Place[] {
  const { me, players, ending } = view, out: Place[] = [];
  for (const player of PLAYERS) {
    const { pond, melds, held } = players[player], seat = seatOf(me, player), shown = ending?.shown[player];
    const hand = { seat, x: 0, z: seat === 0 ? HAND + 2.5 : HAND, pose: "standing" as const };

    // A tile somebody called has left. It was the last one at the time, so nothing else moves.
    const lying = pond.map((thrown, i) => ({ ...thrown, i })).filter(({ calledBy }) => calledBy === null);
    const spots = pondSpots(lying.map(({ riichi }) => riichi));
    lying.forEach(({ tile, riichi, i }, at) => out.push({
      key: `pond ${player} ${i}`, tile, seat, ...spots[at]!, pose: "up", sideways: riichi, from: { ...hand, x: ((i * 7) % 11) - 5 },
    }));

    // Hands start at the left. Called sets go in the right-hand corner, the first one furthest in, so none of them ever has to move.
    const count = seat === 0 ? 0 : held, sets: Place[] = [];
    let right = CORNER;
    melds.forEach((meld, n) => {
      const { called, type } = meld, giver = meld.from === null ? 0 : seatOf(player, meld.from);
      // A tile added to a pon later lies above the one that was called.
      const extra = meld.added ? 1 : 0, row = meld.tiles.length - extra;
      // The called tile lies on its side, on the side of whoever threw it.
      const at = giver === 3 ? 0 : giver === 2 ? 1 : row - 1;
      const rest = [...meld.tiles];
      if (called) rest.splice(rest.findIndex(({ kind, red }) => kind === called.kind && red === called.red), 1);
      const added = extra ? rest.pop()! : null;
      const tiles = called ? [...rest.slice(0, at), called, ...rest.slice(at)] : rest;
      const wide = row * COLUMN + (called ? TILE.tall - TILE.wide : 0);
      // After three kans a fourth set has no room left in the row. It goes beside the discards.
      const full = right - wide < -7, z = full ? HAND - ROW - 0.03 : HAND;
      let x = full ? -7.6 : right - wide;
      const set = { n, x: x + wide / 2, z, type };
      tiles.forEach((tile, i) => {
        const sideways = Boolean(called) && i === at, own = sideways ? TILE.tall + 0.03 : COLUMN;
        const hidden = type === "closedKan" && (i === 0 || i === 3);
        const lies = { tile, seat, x: x + own / 2, z: z + (sideways ? (TILE.tall - TILE.wide) / 2 : 0), sideways, set };
        sets.push({
          ...lies, key: `meld ${player} ${n} ${i}`, pose: hidden ? "down" : "up", leads: called ? sideways : i === 1,
          from: sideways ? { seat: (seat + giver) % 4, x: 0, z: POND + ROW, pose: "up" } : { ...hand, x: (i - 1) * 2 },
        });
        if (added && sideways) sets.push({ ...lies, tile: added, key: `meld ${player} ${n} added`, pose: "up", leads: true, z: lies.z - COLUMN, from: hand });
        x += own;
      });
      if (!full) right -= wide + 0.3;
    });
    let x = Math.min(-6.5 * COLUMN, (melds.length > 0 ? right : CORNER) - count * COLUMN);
    for (let i = 0; i < count; i++) {
      out.push({ key: `hand ${player} ${i}`, tile: shown?.[i] ?? null, seat, x: x + COLUMN / 2, z: HAND, pose: shown ? "up" : "standing", sideways: false, from: { seat, x: 0, z: 0, pose: "down" } });
      x += COLUMN;
    }
    out.push(...sets);
  }
  return out;
}
