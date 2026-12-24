import type { Call, Seat, Side } from "../replay/replay";
import type { Tile } from "../score/tiles";
import { groupTouching, inOrder, place, splitSets } from "./arrange";
import type { Placed } from "./arrange";
import { centerOf } from "./geometry";
import type { Point } from "./geometry";
import type { Zone, ZoneName } from "./guide";
import type { FoundTile } from "./recognize";

/** A discard pond, or the corner to a player's right where their called sets go. */
export interface TableZone extends Omit<Zone, "name"> {
  readonly name: Exclude<ZoneName, "called"> | "discards" | "called";
  /** The winner is 0, at the bottom of the picture. */
  readonly seat: Seat;
}

const SEATS: readonly Seat[] = [0, 1, 2, 3];
/** In tile widths: half the middle square, and how far the ponds reach from the center. */
const INNER = 3.4;
const OUTER = 9.1;

export const tableTile = (width: number, height: number): number => Math.min(width / 18.8, height / 21.8);

/** Turn a point from how the picture is, to how this player sees the table. */
const facing = (seat: Seat, [x, y]: Point): Point =>
  seat === 0 ? [x, y] : seat === 1 ? [-y, x] : seat === 2 ? [-x, -y] : [y, -x];

const middleOf = (width: number, height: number): Point => {
  const tile = tableTile(width, height);
  return [width / 2, height / 2 - tile * 1.4];
};

/** Where each part of the table goes in a picture taken from above, behind the winner. */
export function tableZones(width: number, height: number): readonly TableZone[] {
  const tile = tableTile(width, height);
  const [cx, cy] = middleOf(width, height);
  const box = (name: TableZone["name"], seat: Seat, x0: number, y0: number, x1: number, y1: number): TableZone => {
    // The corners as this player sees them, turned back to how the picture is.
    const [a, b] = ([[x0, y0], [x1, y1]] as const).map((p) => facing(((4 - seat) % 4) as Seat, p));
    const x = Math.min(a![0], b![0]), y = Math.min(a![1], b![1]);
    return {
      name, seat, x: cx + x * tile, y: cy + y * tile,
      width: Math.abs(a![0] - b![0]) * tile, height: Math.abs(a![1] - b![1]) * tile,
    };
  };
  return [
    box("dora", 0, -2.9, -0.95, 2.9, 0.95),
    box("ura", 0, -2.9, 1.65, 2.9, 3.35),
    ...SEATS.map((seat) => box("discards", seat, -INNER, INNER + 0.1, INNER, OUTER)),
    ...SEATS.map((seat) => box("called", seat, INNER + 0.2, INNER + 0.1, OUTER, OUTER)),
    box("hand", 0, -OUTER, 10.1, 4.9, 12),
    box("winning", 0, 5.6, 10.1, 7.5, 12),
  ];
}

export interface Table {
  readonly hand: readonly Tile[];
  readonly winning: readonly Tile[];
  readonly dora: readonly Tile[];
  readonly ura: readonly Tile[];
  readonly sides: readonly [Side, Side, Side, Side];
  /** Groups in the called corners that are not a set. */
  readonly unread: number;
}

const sideways = (tile: Placed): boolean => tile.right - tile.left > tile.bottom - tile.top;
const middle = (tile: Placed): number => (tile.top + tile.bottom) / 2;

/** Discards run left to right, then down to the next row. */
function inRows(tiles: readonly Placed[], size: number): Placed[] {
  const rows: Placed[][] = [];
  for (const tile of [...tiles].sort((a, b) => middle(a) - middle(b))) {
    const row = rows.at(-1);
    if (row && middle(tile) - row.reduce((sum, other) => sum + middle(other), 0) / row.length < size * 0.7) row.push(tile);
    else rows.push([tile]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.left - b.left));
}

/** The turned tile points at the player it came from. */
function asCall(set: readonly Placed[], meld: Call["meld"], by: Seat): Call {
  if (meld.type === "closedKan") return { meld, from: null };
  const turned = set.findIndex(sideways);
  if (turned < 0) return { meld, from: undefined };
  const away = turned === 0 ? 3 : turned === set.length - 1 ? 1 : 2;
  return { meld, from: ((by + away) % 4) as Seat, tile: set[turned]!.tile };
}

export function readTable(found: readonly FoundTile[], width: number, height: number): Table {
  const zones = tableZones(width, height);
  const size = tableTile(width, height);
  const [cx, cy] = middleOf(width, height);
  const inZone = (name: TableZone["name"], seat: Seat = 0) => {
    const { x, y, width: w, height: h } = zones.find((zone) => zone.name === name && zone.seat === seat)!;
    return found.filter(({ quad }) => {
      const [u, v] = centerOf(quad);
      return u >= x && u <= x + w && v >= y && v <= y + h;
    });
  };
  const row = (name: "hand" | "winning" | "dora" | "ura") => {
    const tiles = inZone(name);
    return tiles.length === 0 ? [] : inOrder(tiles).map((tile) => tile.guesses[0]!.tile);
  };
  let unread = 0;
  const side = (seat: Seat): Side => {
    const see = ([x, y]: Point) => facing(seat, [x - cx, y - cy]);
    const discards = inRows(place(inZone("discards", seat), see), size)
      .map((tile) => ({ tile: tile.tile, sideways: sideways(tile) }));
    const calls = groupTouching(place(inZone("called", seat), see)).flatMap((group) => {
      const sets = splitSets(group);
      if (sets === null) unread++;
      return (sets ?? []).map(({ meld, tiles }) => asCall(tiles, meld, seat));
    });
    return { discards, calls };
  };
  const sides = [side(0), side(1), side(2), side(3)] as const;
  return { hand: row("hand"), winning: row("winning"), dora: row("dora"), ura: row("ura"), sides, unread };
}
