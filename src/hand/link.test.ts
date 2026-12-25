import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { scoreHand } from "../score/score";
import { parseTiles } from "../score/tiles";
import { scoreRegional } from "../rulesets";
import { EMPTY, toHand, toSituation, toWin, underRules } from "./draft";
import type { Draft } from "./draft";
import { handIn, linkTo } from "./link";

const riichi = (own: Partial<Draft>, tiles: string): Draft => ({ ...EMPTY, ...own, concealed: parseTiles(tiles), winning: null });
const again = (draft: Draft) => handIn(`?${linkTo({ rules: "riichi", draft, settings: {} })}`)!;

test("a hand comes back worth the same", () => {
  const hands = [
    riichi({ riichi: "single", ippatsu: true, dora: parseTiles("1m"), ura: parseTiles("3p"), honba: 2, riichiSticks: 1, seatWind: 1 }, "234067m345p678s88s"),
    riichi({ win: "tsumo", roundWind: 1, melds: [{ type: "pon", tiles: parseTiles("777z") }, { type: "closedKan", tiles: parseTiles("1111p") }] }, "234567m99s"),
    riichi({ melds: [{ type: "chi", tiles: parseTiles("340s") }, { type: "openKan", tiles: parseTiles("5550m") }], win: "tsumo", afterKan: true }, "234p678s22p"),
    riichi({ win: "tsumo", firstTurn: true }, "19m19p19s12345677z"),
  ];
  for (const draft of hands) {
    const back = again(draft);
    expect(scoreHand(toHand(back.draft)!, toSituation(back.draft))).toEqual(scoreHand(toHand(draft)!, toSituation(draft)));
    expect(back.draft.concealed).toEqual(draft.concealed);
  }
});

test("the address is short and can be read", () => {
  expect(linkTo({ rules: "riichi", settings: {}, draft: riichi({ dora: parseTiles("1m"), seatWind: 1 }, "234567m345p678s88s") }))
    .toBe("hand=234567m345p67888s&dora=1m&seat=s");
});

test("other rules bring their settings along", () => {
  const draft = { ...underRules(EMPTY, "singapore"), concealed: parseTiles("111222333m444p55p"), flowers: [0, 1], animals: [2] };
  const settings = { minimum: 0, limit: 8 };
  const back = handIn(`?${linkTo({ rules: "singapore", draft, settings })}`)!;
  expect(back.rules).toBe("singapore");
  expect(back.settings).toEqual(settings);
  expect(scoreRegional("singapore", toWin("singapore", back.draft)!, back.settings)).toEqual(scoreRegional("singapore", toWin("singapore", draft)!, settings));
});

test("nonsense is refused, not shown", () => {
  for (const bad of ["", "hello", "11111m234p567p88s", "123m", "9z", "00m234567p234s88s", "234567m345p678s88s&call=p777z", "23456m88s234p&call=c135m", "234567m345p678s88s&dora=88888s",
    "234567m345p678s88s&rules=american", "234567m345p678s88s&rules=mars", "234567m345p678s88s&call=x111m", `${"1".repeat(5000)}m`]) expect(handIn(`?hand=${bad}`), bad).toBeNull();
  expect(handIn("?do=scan")).toBeNull();
  const odd = handIn("?hand=234567m345p678s88s&honba=-3&riichiSticks=1e9&seat=x&round=&riichi=7&with=__proto__.ippatsu")!.draft;
  expect([odd.honba, odd.riichiSticks, odd.seatWind, odd.roundWind, odd.riichi]).toEqual([0, 0, 0, 0, "none"]);
});

test("the page and the app agree on which addresses skip the home screen", () => {
  expect(readFileSync("index.html", "utf8")).toContain("/[?&](do|hand)=/");
});
