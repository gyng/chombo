import { isHonor } from "../score/tiles";
import type { Tile } from "../score/tiles";
import type { Meld } from "../score/types";
import { centerOf } from "./geometry";
import type { Point, Quad } from "./geometry";
import type { FoundTile } from "./recognize";

export interface Arrangement {
  /** The winning tile is last. */
  readonly concealed: readonly Tile[];
  readonly melds: readonly Meld[];
  /** The one row left over, if it could be the dora indicators. */
  readonly dora: readonly Tile[];
  /** Whether the tiles add up to a full hand. */
  readonly complete: boolean;
  /** Whether one tile was set apart from the hand, marking it as the winning tile. */
  readonly winnerClear: boolean;
}

/** A tile once the picture is turned level. */
export interface Placed {
  readonly tile: Tile;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const HALF_TURN = Math.PI;
/** A longer row than this is not a hand. */
const MOST_IN_ROW = 20;
/** The hole one missed tile leaves, in tile widths, with a little to spare. */
const HOLE = 1.6;
/** Tiles closer than this share of a tile's width are touching. */
const TOUCHING = 0.35;

const angleOf = ([a, b, c, d]: Quad): number =>
  Math.atan2(b[1] - a[1] + c[1] - d[1], b[0] - a[0] + c[0] - d[0]);

/** Difference between two directions, where opposite directions are the same. */
function turnBetween(a: number, b: number): number {
  const turn = Math.abs(a - b) % HALF_TURN;
  return Math.min(turn, HALF_TURN - turn);
}

/** The direction most of these agree on, between a quarter turn either way. */
function commonest(angles: readonly number[]): number {
  let best = 0, votes = -1;
  for (const angle of angles) {
    const near = angles.filter((other) => turnBetween(angle, other) < 0.2).length;
    if (near > votes) { votes = near; best = angle; }
  }
  // Average the agreeing tiles, since any one of them is a degree or two off.
  const near = angles.filter((other) => turnBetween(best, other) < 0.2);
  const lean = (other: number) => {
    const turn = (((other - best) % HALF_TURN) + HALF_TURN * 1.5) % HALF_TURN;
    return turn - HALF_TURN / 2;
  };
  best += near.reduce((sum, other) => sum + lean(other), 0) / near.length;
  if (best > HALF_TURN / 2) return best - HALF_TURN;
  return best < -HALF_TURN / 2 ? best + HALF_TURN : best;
}

export type Level = (point: Point) => Point;
function levelAt(angle: number): Level {
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  return ([x, y]) => [x * cos - y * sin, x * sin + y * cos];
}

/** Turns the picture so the rows run across, and a tilted photo reads like a level one. */
export function leveller(tiles: readonly FoundTile[]): Level {
  const across = tiles.map(({ quad }) => angleOf(quad));
  const usual = commonest(across);
  // From a low angle a tile looks wider than it is tall, so its short side is taken for its long one.
  const other = [...across, ...tiles.map(({ quad: [a, b, c, d] }) => angleOf([b, c, d, a]))]
    .filter((angle) => turnBetween(angle, usual) > 0.6);
  const level = levelAt(usual);
  if (other.length === 0) return level;
  const longest = (way: Level) => Math.max(...groupTouching(place(tiles, way)).map((group) => group.length));
  const turned = levelAt(commonest(other));
  // Rows of called sets also touch the row below, so only a much longer row counts.
  return longest(turned) > longest(level) * 2 ? turned : level;
}

/** The same for tiles that nobody has read yet. */
export const levelOf = (quads: readonly Quad[]): Level =>
  leveller(quads.map((quad) => ({ quad, guesses: [{ tile: { kind: 0, red: false }, confidence: 0 }] })));

/** Tiles that touch side by side, left to right. */
export function groupTouching(tiles: readonly Placed[]): Placed[][] {
  const groups: Placed[][] = [];
  for (const tile of [...tiles].sort((a, b) => a.left - b.left)) {
    const home = groups.find((group) => {
      const last = group.at(-1)!;
      const width = Math.min(last.right - last.left, tile.right - tile.left);
      const shared = Math.min(last.bottom, tile.bottom) - Math.max(last.top, tile.top);
      const height = Math.min(last.bottom - last.top, tile.bottom - tile.top);
      return tile.left - last.right < width * TOUCHING && shared > height * 0.5;
    });
    if (home) home.push(tile);
    else groups.push([tile]);
  }
  return groups;
}

function asMeld(tiles: readonly Tile[]): Meld | null {
  const kinds = tiles.map((tile) => tile.kind).sort((a, b) => a - b);
  const same = kinds.every((kind) => kind === kinds[0]);
  if (same && tiles.length === 3) return { type: "pon", tiles };
  if (same && tiles.length === 4) return { type: "openKan", tiles };
  // A closed kan shows two faces between two backs, and backs are not reported.
  if (same && tiles.length === 2) {
    const back = () => ({ kind: kinds[0]!, red: false });
    return { type: "closedKan", tiles: [...tiles, back(), back()] };
  }
  const run =
    tiles.length === 3 &&
    !isHonor(kinds[0]!) &&
    Math.floor(kinds[0]! / 9) === Math.floor(kinds[2]! / 9) &&
    kinds[1] === kinds[0]! + 1 &&
    kinds[2] === kinds[0]! + 2;
  return run ? { type: "chi", tiles: [...tiles].sort((a, b) => a.kind - b.kind) } : null;
}

/** Split touching tiles into whole sets, or null if some are left over. */
export function splitSets(group: readonly Placed[]): { meld: Meld; tiles: readonly Placed[] }[] | null {
  if (group.length === 0) return [];
  for (const size of [3, 4, 2]) {
    if (group.length < size) continue;
    const tiles = group.slice(0, size);
    const meld = asMeld(tiles.map(({ tile }) => tile));
    const rest = meld && splitSets(group.slice(size));
    if (meld && rest) return [{ meld, tiles }, ...rest];
  }
  return null;
}

const asMelds = (group: readonly Placed[]): Meld[] | null => splitSets(group)?.map(({ meld }) => meld) ?? null;

/** Left to right as the tiles face. */
export function inOrder(found: readonly FoundTile[]): FoundTile[] {
  const level = leveller(found);
  const at = ({ quad }: FoundTile) => level(centerOf(quad))[0];
  return [...found].sort((a, b) => at(a) - at(b));
}

export function place(found: readonly FoundTile[], level = leveller(found)): Placed[] {
  return found.map(({ quad, guesses }): Placed => {
    const turned = quad.map(level);
    // The middles of the two outer pairs of corners. The extreme corners would make
    // a slightly tilted tile look wider, and hide the gap before the winning tile.
    const xs = turned.map((p) => p[0]).sort((a, b) => a - b);
    const ys = turned.map((p) => p[1]).sort((a, b) => a - b);
    const middle = (values: readonly number[], at: number) => (values[at]! + values[at + 1]!) / 2;
    return {
      tile: guesses[0]!.tile,
      left: middle(xs, 0), right: middle(xs, 2), top: middle(ys, 0), bottom: middle(ys, 2),
    };
  });
}

/** Called sets among tiles known to be nothing else, and how many groups made no sense. */
export function meldsIn(found: readonly FoundTile[]): { melds: Meld[]; unread: number } {
  if (found.length === 0) return { melds: [], unread: 0 };
  const read = groupTouching(place(found)).map((group) => asMelds(group));
  return { melds: read.flatMap((melds) => melds ?? []), unread: read.filter((melds) => melds === null).length };
}

/**
 * Work out which tiles are the hand. The longest touching row is the concealed
 * part, a lone tile beside it is the winning tile, and nearby whole sets are
 * calls. If a single short row is left after that, it is taken as the dora
 * indicators. With more left over it is probably discards, so all are ignored.
 */
export function arrange(found: readonly FoundTile[], sets = 4): Arrangement {
  const full = sets * 3 + 2;
  const nothing = { concealed: [], melds: [], dora: [], complete: false, winnerClear: false };
  if (found.length === 0) return nothing;
  const placed = place(found);
  const groups = groupTouching(placed);
  const main = groups.reduce((a, b) => (b.length > a.length ? b : a));
  const top = Math.min(...main.map((t) => t.top)), bottom = Math.max(...main.map((t) => t.bottom));
  const left = main[0]!.left, right = main.at(-1)!.right;
  const width = (right - left) / main.length;
  const awayFrom = (group: readonly Placed[]) => {
    const dx = Math.max(0, group[0]!.left - right, left - group.at(-1)!.right);
    const middle = (group[0]!.top + group[0]!.bottom) / 2;
    return Math.hypot(dx, Math.max(0, top - middle, middle - bottom));
  };
  const inRow = (group: readonly Placed[]) => {
    const middle = (group[0]!.top + group[0]!.bottom) / 2;
    return middle > top && middle < bottom;
  };

  const others = groups.filter((group) => group !== main).sort((a, b) => awayFrom(a) - awayFrom(b));
  const winner = others.find((g) => g.length === 1 && inRow(g) && awayFrom(g) < width * 2.5);
  const tilesOf = (group: readonly Placed[]) => group.map(({ tile }) => tile);

  // Try it with the lone tile first, then without, and take what adds up to a hand.
  // A tile right beside the hand is the winning tile, so never explain it away as something else.
  const beside = winner !== undefined && awayFrom(winner) < width;
  for (const lone of beside ? [winner] : winner ? [winner, undefined] : [undefined]) {
    const concealed = [...tilesOf(main), ...(lone ? [lone[0]!.tile] : [])];
    const missing = (full - concealed.length) / 3;
    if (missing < 0 || !Number.isInteger(missing)) continue;
    const melds: Meld[] = [], spare: (readonly Placed[])[] = [];
    for (const group of others) {
      if (group === lone) continue;
      const calls = asMelds(group);
      if (calls && melds.length + calls.length <= missing) melds.push(...calls);
      else spare.push(group);
    }
    if (melds.length !== missing) continue;
    const dora = spare.length === 1 && spare[0]!.length <= 5 ? tilesOf(spare[0]!) : [];
    return { concealed, melds, dora, complete: true, winnerClear: lone !== undefined };
  }
  // It doesn't add up. A tile that was missed leaves a hole, so take in what is just across one,
  // and keep any that are too many, because there is no telling which one is wrong.
  const row = groups.filter(inRow).sort((a, b) => a[0]!.left - b[0]!.left);
  const called = row.filter((group) => group !== main && group.length > 2 && asMelds(group));
  const parts = row.filter((group) => !called.includes(group));
  const near = (a: readonly Placed[], b: readonly Placed[]) => b[0]!.left - a.at(-1)!.right < width * HOLE;
  let from = parts.indexOf(main), to = from;
  while (from > 0 && near(parts[from - 1]!, parts[from]!)) from--;
  while (to < parts.length - 1 && near(parts[to]!, parts[to + 1]!)) to++;
  const pieces = parts.slice(from, to + 1);
  const lone = pieces.length < 2 ? undefined : [pieces.at(-1)!, pieces[0]!].find((group) => group.length === 1);
  const concealed = [...pieces.filter((group) => group !== lone).flatMap(tilesOf).slice(0, MOST_IN_ROW), ...(lone ? tilesOf(lone) : [])];
  const melds = called.flatMap((group) => asMelds(group)!).slice(0, sets);
  return { ...nothing, concealed, melds, winnerClear: lone !== undefined };
}
