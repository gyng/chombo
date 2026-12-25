import { expect, it } from "vitest";
import { canBe, scoreCounted } from "./points";
import type { Rules, Situation } from "./types";
import hands from "./reference-hands.json";

it("rules out no score that a real hand has had", () => {
  const seen = (hands as unknown as { situation: { win: "ron" | "tsumo" }; expected: { han?: number; fu?: number } }[])
    .filter(({ expected: { han, fu } }) => han && fu && han < 5);
  expect(seen.length).toBeGreaterThan(500);
  expect(seen.filter(({ situation, expected }) => !canBe(expected.han!, expected.fu!, situation.win))).toEqual([]);
});

it("pays what the reference scorer does, given only han and fu", () => {
  const counted = (hands as unknown as { situation: Situation; rules: Partial<Rules>; expected: { han?: number; fu?: number; total: number } }[])
    .filter(({ rules, expected: { han, fu } }) => han && fu && han < 13 && !rules.roundUpMangan);
  expect(counted.length).toBeGreaterThan(500);
  expect(counted.filter(({ situation, expected: { han, fu, total } }) =>
    scoreCounted(han!, han! < 5 ? fu! : null, situation)?.total !== total)).toEqual([]);
  expect(scoreCounted(3, null, counted[0]!.situation)).toBeNull();
});
