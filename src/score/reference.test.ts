import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { scoreHand } from "./score";
import { parseTile, parseTiles } from "./tiles";
import type { MeldType, Rules, Situation } from "./types";
import { TENHOU } from "./types";

// Hands scored by an unrelated implementation. See tools/make_score_fixtures.py.
interface Case {
  concealed: string;
  winning: string;
  melds: [MeldType, string][];
  dora: string;
  ura: string;
  situation: Situation;
  rules: Partial<Rules>;
  expected:
    | { error: string }
    | {
        han: number; fu: number; main: number; additional: number; total: number;
        bonus: [number, number]; yaku: string[];
      };
}

const cases = JSON.parse(
  readFileSync(new URL("./reference-hands.json", import.meta.url), "utf8"),
) as Case[];

function ours(c: Case) {
  const result = scoreHand(
    {
      concealed: parseTiles(c.concealed),
      winningTile: parseTile(c.winning),
      melds: c.melds.map(([type, tiles]) => ({ type, tiles: parseTiles(tiles) })),
    },
    { ...c.situation, doraIndicators: parseTiles(c.dora), uraIndicators: parseTiles(c.ura) },
    { ...TENHOU, ...c.rules },
  );
  if (!result.ok) return { problem: result.problem };
  const { payment, total, han, fu, yakuman } = result.score;
  const paid =
    payment.type === "ron" ? [payment.discarder, 0]
    : payment.type === "dealerTsumo" ? [payment.each, payment.each]
    : [payment.dealer, payment.others];
  // The library reports yakuman as 13 han each, with an incidental fu.
  return yakuman.length > 0
    ? { yakuman: yakuman.reduce((sum, y) => sum + y.times, 0), paid, total }
    : { han, fu, paid, total };
}

function theirs({ expected }: Case) {
  if ("error" in expected) return { problem: expected.error === "no_yaku" ? "noYaku" : expected.error };
  const { han, fu, main, additional, total, bonus, yaku } = expected;
  const paid = [main + bonus[0], additional + bonus[1]];
  const isYakuman = yaku.some((name) => YAKUMAN.test(name));
  return isYakuman ? { yakuman: han / 13, paid, total } : { han, fu, paid, total };
}

const YAKUMAN =
  /^(Tenhou|Chiihou|Kokushi|Suu ankou|Daisangen|Shousuushii|Dai Suushii|Tsuu Iisou|Chinroutou|Ryuuiisou|(Daburu )?Chuuren|Suu Kantsu)/i;

test(`agrees with the reference scorer on ${cases.length} hands`, () => {
  const wrong = cases.filter((c) => JSON.stringify(ours(c)) !== JSON.stringify(theirs(c)));
  expect(wrong.slice(0, 8).map((c) => ({ hand: c, ours: ours(c) }))).toEqual([]);
  expect(wrong.length).toBe(0);
});
