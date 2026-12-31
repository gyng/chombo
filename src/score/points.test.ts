import { expect, it } from "vitest";
import { canBe, scoreCounted, workingsOf } from "./points";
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

it("shows a sum that ends in what the reference scorer pays", () => {
  const counted = (hands as unknown as { situation: Situation; rules: Partial<Rules>; expected: { han?: number; fu?: number; total: number } }[])
    .filter(({ rules, expected: { han, fu } }) => han && fu && han < 13 && !rules.roundUpMangan);
  expect(counted.length).toBeGreaterThan(500);
  const paid = ({ situation, expected: { han, fu } }: (typeof counted)[number]) => {
    const { shares, sticks } = workingsOf({ han: han!, fu: fu!, yakuman: [] }, situation);
    const payers = { discarder: 1, everyone: 3, dealer: 1, others: 2 };
    return shares.reduce((sum, { who, rounded, honba }) => sum + (rounded + honba) * payers[who], sticks);
  };
  expect(counted.filter((hand) => paid(hand) !== hand.expected.total)).toEqual([]);
  expect(workingsOf({ han: 2, fu: 30, yakuman: [] }, { ...counted[0]!.situation, win: "ron", seatWind: 0, honba: 0, riichiSticks: 0 }))
    .toEqual({ raw: 480, base: 480, shares: [{ who: "discarder", times: 6, exact: 2880, rounded: 2900, honba: 0 }], sticks: 0 });
});
