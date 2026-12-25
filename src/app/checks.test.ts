import { expect, test } from "vitest";
import type { FoundTile } from "../scan/recognize";
import { scoreHand } from "../score/score";
import { parseTile, parseTiles, tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { correct, doubtsIn, overused } from "./checks";
import { addTile, EMPTY, throwTile, toHand, toSituation } from "../hand/draft";
import type { Draft } from "../hand/draft";

const quad = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
/** A scanned hand. `odd` gives some tiles, by position, their own confidence and other guesses. */
function scanned(text: string, odd: Record<number, [number, ...(readonly [string, number])[]]> = {}, rest: Partial<Draft> = {}) {
  const concealed = parseTiles(text);
  const reads = new Map(concealed.map((tile, i): [Tile, FoundTile] => {
    const [confidence = 0.99, ...others] = odd[i] ?? [];
    return [tile, { quad, guesses: [{ tile, confidence }, ...others.map(([name, likely]) => ({ tile: parseTile(name), confidence: likely }))] }];
  }));
  return { draft: { ...EMPTY, concealed, ...rest }, reads };
}
const wins = (draft: Draft) => {
  const hand = toHand(draft);
  if (!hand) return true;
  const result = scoreHand(hand, toSituation(draft));
  return result.ok || result.problem === "noYaku";
};
const WIN = "234m345678p34s88s5s";
const doubts = ({ draft, reads }: ReturnType<typeof scanned>, checked = new Set<Tile>()) =>
  doubtsIn(draft, reads, checked, false, wins).map(({ tile, why, to }) => [tileName(tile), why, to && tileName(to)].filter(Boolean).join(" "));

test("a tile that was hard to read is asked about once", () => {
  const hand = scanned(WIN, { 9: [0.6, ["2s", 0.3]] });
  expect(doubts(hand)).toEqual(["3s unsure"]);
  expect(doubts(hand, new Set([hand.draft.concealed[9]!]))).toEqual([]);
});

test("a sure but wrong tile is found when another reading completes the hand", () => {
  expect(doubts(scanned("234m345678p36s88s5s", { 10: [0.95, ["4s", 0.04]] }))).toEqual(["6s misread 4s"]);
  // A hand that is simply one tile short is left alone.
  expect(doubts(scanned("234m345678p36s88s5s", { 10: [0.999, ["4s", 0.001]] }))).toEqual([]);
  expect(doubts(scanned("234m345678p36s88s5s"))).toEqual([]);
});

test("a hand that already wins is not second-guessed", () => {
  expect(doubts(scanned(WIN, { 10: [0.9, ["1s", 0.09]] }))).toEqual([]);
});

test("a fifth copy means the least sure one is wrong", () => {
  const { draft, reads } = scanned("234m345678p88888s", { 10: [0.85], 12: [0.9] });
  expect(doubts({ draft, reads })).toEqual(["8s tooMany"]);
  expect(doubtsIn(draft, reads, new Set(), false, wins)[0]!.tile).toBe(draft.concealed[10]);
  expect(overused(draft.concealed)).toBe(parseTile("8s").kind);
  // Typed tiles are what somebody meant.
  expect(doubtsIn(draft, new Map(), new Set(), false, wins)).toEqual([]);
});

test("correcting a tile keeps its place, and the winning tile", () => {
  const { draft } = scanned(WIN);
  const { draft: next, swapped } = correct(draft, draft.concealed[0]!, parseTile("9m"));
  expect(next.concealed.map(tileName).slice(0, 3)).toEqual(["9m", "3m", "4m"]);
  expect(tileName(toHand(next)!.winningTile)).toBe("5s");
  expect(swapped).toHaveLength(1);
});

test("two of the same tile typed in are corrected apart", () => {
  const five = parseTile("5m");
  const draft = addTile(addTile(EMPTY, five, "hand"), five, "hand");
  expect(correct(draft, draft.concealed[0]!, parseTile("6m")).draft.concealed.map(tileName)).toEqual(["6m", "5m"]);
});

test("a called set follows its corrected tile", () => {
  const meldOf = (type: "chi" | "pon" | "closedKan", tiles: string, at: number, to: string) => {
    const draft: Draft = { ...EMPTY, melds: [{ type, tiles: parseTiles(tiles) }] };
    const { draft: next, swapped } = correct(draft, draft.melds[0]!.tiles[at]!, parseTile(to));
    const [meld] = next.melds;
    return `${meld!.type} ${meld!.tiles.map(tileName).join(" ")} ${swapped.length}`;
  };
  expect(meldOf("pon", "666p", 1, "9p")).toBe("pon 9p 9p 9p 3");
  expect(meldOf("closedKan", "6666p", 0, "9p")).toBe("closedKan 9p 9p 9p 9p 4");
  expect(meldOf("chi", "345p", 0, "6p")).toBe("chi 6p 4p 5p 1");
  expect(meldOf("pon", "555p", 0, "0p")).toBe("pon 0p 5p 5p 1");
});

test("after a discard, the next tile drawn is the winning tile", () => {
  const { draft } = scanned("234m345678p34s88s1z", {}, { winning: 13 });
  const next = addTile(throwTile({ ...draft, winning: 3 }, 13), parseTile("5s"), "hand");
  expect(tileName(toHand(next)!.winningTile)).toBe("5s");
});
