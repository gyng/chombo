import { countKinds, isHonor } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { isWaiting, isWinning } from "../score/readings";
import type { Shape } from "../score/readings";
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
  /** Tiles whose place was a guess, so they need checking however well they were read. */
  readonly guessed: readonly Tile[];
}

/** A tile once the picture is turned level. */
export interface Placed {
  readonly tile: Tile;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** How far it is turned from the rows, up to an eighth of a turn either way. Lying on its side counts as straight. */
  readonly askew: number;
  readonly confidence: number;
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

const askewBy = (angle: number) => {
  const turn = Math.abs(angle) % (HALF_TURN / 2);
  return Math.min(turn, HALF_TURN / 2 - turn);
};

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

/** Five sets of four. */
const MOST_IN_SETS = 20;

/** Split touching tiles into whole sets, or null if some are left over. */
export function splitSets(group: readonly Placed[]): { meld: Meld; tiles: readonly Placed[] }[] | null {
  if (group.length > MOST_IN_SETS) return null;
  /** Places from which the rest cannot be split. */
  const stuck = new Set<number>();
  const from = (start: number): { meld: Meld; tiles: readonly Placed[] }[] | null => {
    if (start === group.length) return [];
    if (stuck.has(start)) return null;
    for (const size of [3, 4, 2]) {
      const tiles = group.slice(start, start + size);
      const meld = tiles.length === size ? asMeld(tiles.map(({ tile }) => tile)) : null;
      const rest = meld && from(start + size);
      if (meld && rest) return [{ meld, tiles }, ...rest];
    }
    stuck.add(start);
    return null;
  };
  return from(0);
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
      askew: askewBy(angleOf(turned as unknown as Quad)), confidence: guesses[0]!.confidence,
    };
  });
}

/** Called sets among tiles known to be nothing else, and how many groups made no sense. */
export function meldsIn(found: readonly FoundTile[]): { melds: Meld[]; unread: number } {
  if (found.length === 0) return { melds: [], unread: 0 };
  const read = groupTouching(place(found)).map((group) => asMelds(group));
  return { melds: read.flatMap((melds) => melds ?? []), unread: read.filter((melds) => melds === null).length };
}

type Row = readonly Placed[];
const tilesOf = (group: Row) => group.map(({ tile }) => tile);
const middleOf = (group: Row) => (group[0]!.top + group[0]!.bottom) / 2;
/** Loose tiles and patches of table are often read without confidence. */
const LIKELY = 0.6;
/** Indicators are set down in line with everything else, a discard that slid away is not. A low angle bends both, and a wrong one is marked to be checked while a missing one is not, so allow for some. */
const LINED_UP = 0.25;
/** With outlines on screen there are no discards about, so anything roughly straight will do. */
export const ROUGHLY = 0.4;
/** The winning tile is within this many tile widths of the hand, or further along the same row. */
const WITHIN = 2.5, ALONG = 6;
/** A gap this wide sets a tile apart, when no other in the row comes close to it. */
const APART = 0.2;

interface Box { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }
const boxOf = (group: Row): Box => ({
  left: Math.min(...group.map((t) => t.left)), right: Math.max(...group.map((t) => t.right)),
  top: Math.min(...group.map((t) => t.top)), bottom: Math.max(...group.map((t) => t.bottom)),
});
const across = (a: Box, b: Box) => Math.max(0, a.left - b.right, b.left - a.right);
const down = (a: Box, b: Box) => Math.max(0, a.top - b.bottom, b.top - a.bottom);

/** Sets the tile at either end of a row apart when the gap before it stands out, however small it is. */
function withEndsApart(group: Placed[]): Placed[][] {
  if (group.length < 5) return [group];
  const width = group.reduce((sum, t) => sum + t.right - t.left, 0) / group.length;
  const gaps = group.slice(1).map((tile, i) => (tile.left - group[i]!.right) / width);
  const standsOut = (gap: number, others: readonly number[]) => gap > APART && gap > Math.max(...others) + 0.12;
  if (standsOut(gaps.at(-1)!, gaps.slice(0, -1))) return [group.slice(0, -1), group.slice(-1)];
  return standsOut(gaps[0]!, gaps.slice(1)) ? [group.slice(0, 1), group.slice(1)] : [group];
}

interface Call { readonly group: Row; readonly melds: readonly Meld[]; readonly cost: number }
/** There are only four of each tile, so any more than that is a very poor excuse. */
const FIFTH = 20;
const tooMany = (tiles: readonly Tile[]) => countKinds(tiles).reduce((sum, count) => sum + Math.max(0, count - 4), 0) * FIFTH;
/** Called sets worth trying, cheapest first. */
const MOST_CALLS = 12;
/** The groups that make up exactly this many called sets for the least cost, or null. `others` gives all other tiles in play. */
function cheapest(calls: readonly Call[], sets: number, others: (calls: readonly Call[]) => readonly Tile[]): { readonly calls: readonly Call[]; readonly cost: number } | null {
  const sorted = [...calls].sort((a, b) => a.cost - b.cost).slice(0, MOST_CALLS);
  let best: { calls: readonly Call[]; cost: number } | null = null;
  const go = (from: number, chosen: readonly Call[], left: number, cost: number) => {
    if (cost >= (best?.cost ?? Infinity)) return;
    if (left === 0) {
      const total = cost + tooMany([...others(chosen), ...chosen.flatMap(({ melds }) => melds.flatMap(({ tiles }) => tiles))]);
      if (total < (best?.cost ?? Infinity)) best = { calls: chosen, cost: total };
      return;
    }
    for (let i = from; i < sorted.length; i++) {
      const call = sorted[i]!;
      if (call.melds.length <= left) go(i + 1, [...chosen, call], left - call.melds.length, cost + call.cost);
    }
  };
  go(0, [], sets, 0);
  return best;
}

/** Leaving out a called set is less likely than a gap or two in the hand. */
const OMITTED = 2.5;
/** Another tile that could have won, and costs no more than this besides, means there is no telling. */
const TOO_CLOSE = 1.2;
/** The same for a row that could be split in another way. */
const TOO_CLOSE_A_SPLIT = 3;

const wideness = (t: Placed) => (t.right - t.left) / (t.bottom - t.top);
/** Tells rows with a claimed tile, which lies on its side as nothing in the hand does. */
function claimedNextTo(upright: readonly Placed[]) {
  const usual = upright.map(wideness).sort((a, b) => a - b)[Math.floor(upright.length / 2)]!;
  return (group: Row) => group.length > 1 && group.some((t) => wideness(t) > usual * 1.35);
}

/** Whether a row is nothing but called sets. A pair of tiles would be a closed kan, which has no claimed one. */
function onlyCalls(group: Row, most: number): boolean {
  const sets = group.length > 2 ? splitSets(group) : null;
  return sets !== null && sets.length <= most && sets.every(({ tiles }) => tiles.length > 2);
}

/**
 * Every way to see a row with a claimed tile in it. Called sets may touch the hand, and a tile
 * on its side at the end may have won instead.
 */
function waysToSee(group: Placed[], claimed: (group: Row) => boolean, sets: number): Placed[][][] {
  const calls = (some: Row) => onlyCalls(some, sets);
  if (!claimed(group) || calls(group)) return [[group]];
  const plain = (some: Row) => !claimed([...some, ...some]);
  const cuts = Array.from({ length: group.length - 1 }, (_, i) => i + 1).filter((at) => {
    const [before, after] = [group.slice(0, at), group.slice(at)];
    return (plain(before) && (calls(after) || after.length === 1)) || (plain(after) && (calls(before) || before.length === 1));
  });
  return [...cuts.map((at) => [group.slice(0, at), group.slice(at)]), [group]];
}
/** Seldom is there more than one such row. */
const MOST_WAYS = 8;

/** Rows left over that could be the dora indicators. */
function indicatorsIn(spare: readonly Row[], linedUp: number): readonly Tile[] {
  if (linedUp < 0) return [];
  const rows = spare.filter((group) => group.length > 1 || group[0]!.askew < linedUp);
  return rows.length === 1 && rows[0]!.length <= 5 ? tilesOf(rows[0]!) : [];
}

/** The longest row that is not made of called sets, which can be longer than what is left of the hand. */
function mainOf(groups: readonly Row[], sets: number): Row {
  const claimed = claimedNextTo(groups.flat()), longest = (some: readonly Row[]) => some.reduce((a, b) => (b.length > a.length ? b : a));
  const own = groups.filter((group) => group.length > 1 && !(claimed(group) && onlyCalls(group, sets)));
  return longest(own.length > 0 ? own : groups);
}

/** One way to explain the photo. The lowest cost is the likeliest. */
interface Idea { readonly cost: number; /** The part of it for not being a winning hand. */ readonly lost: number; readonly body: readonly Row[]; readonly lone: Row | undefined; readonly melds: readonly Meld[]; readonly spare: readonly Row[] }

/**
 * Every way the tiles add up to a full hand. People leave gaps, use two rows, and put the
 * winning tile on any side, so no single rule fits. What forms a winning hand is preferred,
 * then what needs the fewest excuses.
 */
function ideasFor(groups: readonly Row[], main: Row, width: number, whole: Shape, linedUp: number, tenpai: boolean): Idea[] {
  const { sets } = whole;
  const boxes = new Map(groups.map((group) => [group, boxOf(group)])), meldsOf = new Map(groups.map((group) => [group, asMelds(group)]));
  const full = sets * 3 + (tenpai ? 1 : 2), box = boxes.get(main)!, height = main.reduce((sum, t) => sum + t.bottom - t.top, 0) / main.length;
  const claimed = claimedNextTo(main);
  const level = (group: Row, row: Box) => middleOf(group) > row.top && middleOf(group) < row.bottom;

  /** Pieces of one row with gaps between them, from the piece given. */
  const chain = (start: Row) => {
    const row = groups.filter((group) => group === start || (level(group, boxOf(start)) && !claimed(group))).sort((a, b) => a[0]!.left - b[0]!.left);
    const near = (a: Row, b: Row) => b[0]!.left - a.at(-1)!.right < width * HOLE;
    let from = row.indexOf(start), to = from;
    while (from > 0 && near(row[from - 1]!, row[from]!)) from--;
    while (to < row.length - 1 && near(row[to]!, row[to + 1]!)) to++;
    return { row: row.slice(from, to + 1), at: row.indexOf(start) - from };
  };
  const sizeOf = (body: readonly Row[]) => body.reduce((sum, group) => sum + group.length, 0);
  const first = chain(main), bodies: { body: Row[]; cost: number }[] = [];
  const windows = ({ row, at }: typeof first) => {
    const all: Row[][] = [];
    for (let from = 0; from <= at; from++) for (let to = at + 1; to <= row.length; to++) {
      const some = row.slice(from, to);
      if (sizeOf(some) > full) break;
      all.push(some);
    }
    return all;
  };
  const alone = windows(first);
  for (const body of alone) bodies.push({ body, cost: body.length - 1 });
  // A second row, right above or below the first. Called sets are left out of a waiting hand, so there it is hardly anything else.
  for (const other of groups) {
    const there = boxes.get(other)!, shared = Math.min(box.right, there.right) - Math.max(box.left, there.left);
    if (other === main || other.length < 3 || claimed(other) || level(other, box)) continue;
    if (down(box, there) > height * 0.6 || shared < (there.right - there.left) * 0.4) continue;
    const second = windows(chain(other));
    for (const one of alone) for (const two of second) {
      // A crooked tile can be level with both rows.
      if (sizeOf(one) + sizeOf(two) > full || two.some((group) => one.includes(group))) continue;
      bodies.push({ body: there.top < box.top ? [...two, ...one] : [...one, ...two], cost: one.length + two.length - (tenpai ? 2 : 0.5) });
    }
  }

  const ideas: Idea[] = [];
  for (const { body, cost } of bodies) {
    const own = sizeOf(body), parts = body.map((group) => boxes.get(group)!);
    const others = groups.filter((group) => !body.includes(group));
    const far = new Map(others.map((group) => {
      const there = boxes.get(group)!;
      return [group, Math.min(...parts.map((one) => Math.hypot(across(one, there), down(one, there)))) / width];
    }));
    const away = (group: Row) => far.get(group)!;
    const inLine = (group: Row, within = Infinity) => parts.some((one) => level(group, one) && across(one, boxes.get(group)!) < width * within);
    const beside = (group: Row) => inLine(group, 1);
    const lones = tenpai ? [] : others.filter((group) => group.length === 1 && away(group) < (inLine(group) ? ALONG : WITHIN));
    const most = (full - own) / 3;
    // Those who show a waiting hand may leave their called sets out.
    const goals = [...lones, undefined].flatMap((lone) => Array.from({ length: tenpai && most > 0 ? Math.floor(most) + 1 : 1 }, (_, omitted) => ({ lone, omitted })));
    for (const { lone, omitted } of goals) {
      const missing = (full - own - (lone ? 1 : 0)) / 3 - omitted;
      if (missing < 0 || !Number.isInteger(missing)) continue;
      // What is right beside the hand belongs to it, unless it may not even be a tile.
      const must = (group: Row) => beside(group) && (group.length > 1 || group[0]!.confidence >= LIKELY);
      const required: Call[] = [], optional: Call[] = [];
      for (const group of missing === 0 ? [] : others) {
        const melds = meldsOf.get(group);
        // The back of a closed kan leaves the same gap as a tile that was missed, so close by it is taken for that, which asks.
        if (group === lone || !melds || (group.length === 2 && inLine(group, HOLE))) continue;
        const cost = away(group) * 0.1 + (claimed(group) ? 0 : melds.length + (beside(group) ? 2 : 0));
        (must(group) ? required : optional).push({ group, melds, cost });
      }
      const tiles = [...body.flatMap(tilesOf), ...(lone ? tilesOf(lone) : [])];
      const always = required.flatMap((call) => call.melds);
      if (always.length > missing) continue;
      const chosen = cheapest(optional, missing - always.length, (some) => [
        ...tiles, ...always.flatMap((meld) => meld.tiles),
        ...indicatorsIn(others.filter((group) => group !== lone && ![...required, ...some].some((call) => call.group === group)), linedUp),
      ]);
      if (!chosen) continue;
      const calls = [...required, ...chosen.calls], melds = calls.flatMap((call) => call.melds);
      const spare = others.filter((group) => group !== lone && !calls.some((call) => call.group === group));
      if (spare.some(must)) continue;
      let lost = 0, excuses = cost + omitted * OMITTED + body.filter(claimed).length * 4 + chosen.cost + required.reduce((sum, call) => sum + call.cost, 0);
      excuses += spare.filter(beside).length * 4;
      if (lone) excuses += away(lone) * 0.5 + (inLine(lone) ? 0 : 1.5) + (lone[0]!.confidence < LIKELY ? 1 : 0);
      else excuses += 2;
      if (!(tenpai ? isWaiting : isWinning)(tiles, melds, { ...whole, sets: sets - omitted })) lost = 10;
      ideas.push({ cost: excuses + lost, lost, body, lone, melds, spare });
    }
  }
  return ideas;
}

/**
 * Work out which tiles are the hand, which one won, and which are called sets.
 * If a single short row is left after that, it is taken as the dora indicators.
 * With more left over it is probably discards, so all are ignored.
 * With `tenpai` the hand is still waiting, so it is a tile short and has no winning one.
 */
export function arrange(found: readonly FoundTile[], whole: Shape = { sets: 4 }, { linedUp: straight = LINED_UP, tenpai = false } = {}): Arrangement {
  // Nothing lies straight enough to be an indicator where there are none.
  const linedUp = whole.dora === false ? -1 : straight;
  const nothing = { concealed: [], melds: [], dora: [], complete: false, winnerClear: false, guessed: [] };
  if (found.length === 0) return nothing;
  const placed = place(found), claimed = claimedNextTo(placed);
  let ways: Placed[][][] = [[]];
  for (const group of groupTouching(placed)) {
    const seen = waysToSee(group, claimed, whole.sets);
    ways = ways.flatMap((way) => seen.map((parts) => [...way, ...parts.flatMap((part) => (claimed(part) ? [part] : withEndsApart(part)))])).slice(0, MOST_WAYS);
  }
  const rowsOf = (groups: Placed[][]) => {
    const main = mainOf(groups, whole.sets), { left, right } = boxOf(main);
    return { groups, main, width: (right - left) / main.length };
  };
  const ideas = ways.flatMap((way) => {
    const { groups, main, width } = rowsOf(way);
    return ideasFor(groups, main, width, whole, linedUp, tenpai).map((idea) => ({ ...idea, way }));
  });
  if (ideas.length > 0) {
    const best = ideas.reduce((a, b) => (b.cost < a.cost ? b : a)), { body, lone, melds, spare, way } = best;
    const dora = indicatorsIn(spare, linedUp), { width } = rowsOf(way);
    const rivals = !lone ? [] : ideas.filter((idea) => (idea.way !== way && idea.melds.length !== melds.length ? idea.cost < best.cost + TOO_CLOSE_A_SPLIT
      // How well one was read says nothing about where it lies.
      : idea.lone && idea.lone[0] !== lone[0] && (idea.cost - (idea.lone[0]!.confidence < LIKELY ? 1 : 0) < best.cost + TOO_CLOSE
        // One that lies as well, and would perhaps win if it was not misread. Or one that lies better, if another in the hand was.
        || (idea.lone[0]!.confidence <= 0.9 && idea.cost - idea.lost < best.cost + TOO_CLOSE)
        || (idea.body.flat().some(({ confidence }) => confidence <= 0.9) && idea.cost - idea.lost < best.cost))));
    // A tile on its side was claimed, so if it still seems to be in the hand, something is off.
    const odd = body.filter(claimed);
    // With a tile apart at the end of the row, or a hole where one was missed, that may have won, and this be an indicator that fills in for one that was missed.
    const inRow = (group: Row) => body.some((part) => { const { top, bottom } = boxOf(part); return middleOf(group) > top && middleOf(group) < bottom; });
    const endsRow = (group: Row) => {
      const { top, bottom } = boxOf(group), row = body.filter((other) => middleOf(other) > top && middleOf(other) < bottom).sort((a, b) => a[0]!.left - b[0]!.left);
      return row.length > 1 && (row[0] === group || row.at(-1) === group);
    };
    const holed = body.some((group) => {
      const { top, bottom } = boxOf(group), right = group.at(-1)!.right;
      const next = body.filter((other) => other[0]!.left > group[0]!.left && middleOf(other) > top && middleOf(other) < bottom).map((other) => other[0]!.left);
      return next.length > 0 && Math.min(...next) - right > width * 0.85;
    });
    const standsIn = lone !== undefined && !inRow(lone) && (holed || body.some((group) => group.length === 1 && endsRow(group)));
    const doubted = lone !== undefined && (rivals.length > 0 || odd.length > 0 || standsIn);
    // Upright sets that may as well be a second row of the hand.
    const inHand = new Set(ideas.filter((idea) => idea.lone?.[0] === lone?.[0] && idea.melds.length < melds.length && idea.cost < best.cost + TOO_CLOSE)
      .flatMap((idea) => idea.body.flatMap(tilesOf)));
    // Right above or below the hand they may be that too, however wide the gap.
    const close = new Set(way.filter((group) => !claimed(group) && !body.includes(group) && body.some((row) => {
      const [one, other] = [boxOf(row), boxOf(group)], shared = Math.min(one.right, other.right) - Math.max(one.left, other.left);
      return shared > 0 && down(one, other) > 0 && down(one, other) < Math.max(one.bottom - one.top, width * 1.9);
    })).flatMap(tilesOf));
    const disputed = melds.filter(({ type }) => type !== "closedKan").flatMap(({ tiles }) => tiles).filter((tile) => inHand.has(tile) || close.has(tile));
    return {
      concealed: [...body.flatMap(tilesOf), ...(lone ? tilesOf(lone) : [])], melds, dora, complete: true,
      winnerClear: lone !== undefined && !doubted, guessed: [...dora, ...(doubted ? tilesOf(lone) : []), ...odd.flatMap(tilesOf), ...disputed],
    };
  }
  // It doesn't add up. A tile that was missed leaves a hole, so take in what is just across one,
  // and keep any that are too many, because there is no telling which one is wrong.
  const { groups, main, width } = rowsOf(ways[0]!), { top, bottom } = boxOf(main);
  const inRow = (group: Row) => middleOf(group) > top && middleOf(group) < bottom;
  const row = groups.filter(inRow).sort((a, b) => a[0]!.left - b[0]!.left);
  const called = row.filter((group) => group !== main && group.length > 2 && asMelds(group));
  const parts = row.filter((group) => !called.includes(group));
  const near = (a: Row, b: Row) => b[0]!.left - a.at(-1)!.right < width * HOLE;
  let from = parts.indexOf(main as Placed[]), to = from;
  while (from > 0 && near(parts[from - 1]!, parts[from]!)) from--;
  while (to < parts.length - 1 && near(parts[to]!, parts[to + 1]!)) to++;
  const pieces = parts.slice(from, to + 1);
  const lone = pieces.length < 2 ? undefined : [pieces.at(-1)!, pieces[0]!].find((group) => group.length === 1);
  const concealed = [...pieces.filter((group) => group !== lone).flatMap(tilesOf).slice(0, MOST_IN_ROW), ...(lone ? tilesOf(lone) : [])];
  // One beside a whole waiting hand is not part of it.
  const waiting = concealed.slice(0, -1);
  if (tenpai && waiting.length === whole.sets * 3 + 1) {
    const [last, first] = [waiting, concealed.slice(1)].map((some) => isWaiting(some, [], whole));
    if (last || (first && !lone)) return { ...nothing, concealed: last ? waiting : concealed.slice(1), guessed: last && first && !lone ? [concealed[0]!] : [] };
  }
  const melds = called.flatMap((group) => asMelds(group)!).slice(0, whole.sets);
  return { ...nothing, concealed, melds, winnerClear: lone !== undefined };
}
