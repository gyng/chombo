import { expect, it } from "vitest";
import { canBe } from "./points";
import hands from "./reference-hands.json";

it("rules out no score that a real hand has had", () => {
  const seen = (hands as unknown as { situation: { win: "ron" | "tsumo" }; expected: { han?: number; fu?: number } }[])
    .filter(({ expected: { han, fu } }) => han && fu && han < 5);
  expect(seen.length).toBeGreaterThan(500);
  expect(seen.filter(({ situation, expected }) => !canBe(expected.han!, expected.fu!, situation.win))).toEqual([]);
});
