import { expect, test } from "vitest";
import { scoreHand } from "../score/score";
import type { Situation } from "../score/types";
import { handOf, RIICHI_GUIDE } from "./guide-hands";
import { YAKU } from "../look/words";

const entries = RIICHI_GUIDE.flatMap(([heading, all]) => all.map((entry) => ({ heading, ...entry })));

test("the guide has every yaku once", () => {
  expect(entries.map(({ id }) => id).sort()).toEqual(Object.keys(YAKU).sort());
});

test.each(entries.filter(({ example }) => example))("the example for $id scores it", ({ id, heading, closed, open, example }) => {
  const hand = handOf(example!);
  expect(hand.concealed.length + hand.melds.length * 3).toBe(14);
  // A discard would leave one triplet open, so four concealed ones need a self-draw.
  const win: Situation = { win: id === "suuankou" ? "tsumo" : "ron", seatWind: 1, roundWind: 0 };
  const result = scoreHand(hand, win);
  if (!result.ok) throw new Error(result.message);
  const { yaku, yakuman } = result.score;
  if (heading === "Yakuman") {
    expect(yakuman.map((found) => found.id)).toContain(id);
    return;
  }
  const called = hand.melds.some(({ type }) => type !== "closedKan");
  expect(yaku).toContainEqual({ id, han: called ? open : closed });
  expect(heading).toBe(`${closed} han`);
  if (called) return;
  // Call a set that is already there, and see what it is worth then.
  const { concealed } = hand;
  for (let i = 0; i + 3 <= 12; i++) {
    const set = concealed.slice(i, i + 3), kinds = set.map(({ kind }) => kind);
    const type = kinds.every((kind) => kind === kinds[0]) ? "pon" as const
      : kinds[0]! < 27 && kinds[0]! % 9 <= 6 && kinds.every((kind, at) => kind === kinds[0]! + at) ? "chi" as const : null;
    if (!type) continue;
    // Three concealed triplets are no longer three once one of them is called.
    if (id === "sanankou" && type === "pon") continue;
    const opened = scoreHand({ ...hand, concealed: concealed.filter((_, at) => at < i || at >= i + 3), melds: [{ type, tiles: set }] }, win);
    if (!opened.ok) { if (opened.problem === "noYaku") expect(open).toBeNull(); continue; }
    const found = opened.score.yaku.find((one) => one.id === id);
    if (open === null) expect(found).toBeUndefined();
    else expect(found?.han).toBe(open);
  }
});
