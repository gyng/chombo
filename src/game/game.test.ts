import { expect, test } from "vitest";
import { scoreHand } from "../score/score";
import { parseTiles } from "../score/tiles";
import type { Payment } from "../score/types";
import { correct, handsPlayed, newGame, placeOf, PLAYERS, recordAbort, recordDraw, recordWin, recordWins, seatWind, toggleRiichi } from "./game";
import type { Game, Player } from "./game";

const ron = (discarder: number): Payment => ({ type: "ron", discarder });

test("a non-dealer win takes the sticks, clears honba and passes the deal", () => {
  const start = toggleRiichi(toggleRiichi({ ...newGame(1), honba: 2 }, 1), 3);
  expect(start).toMatchObject({ points: [25000, 24000, 25000, 24000], sticks: 2 });
  const next = recordWin(start, { winner: 1, discarder: 3, payment: ron(4500) });
  expect(next).toMatchObject({
    points: [25000, 30500, 25000, 19500], change: [0, 6500, 0, -4500], sticks: 0, honba: 0, dealer: 1, roundWind: 0,
    riichi: [false, false, false, false],
  });
  expect(PLAYERS.map((p) => seatWind(next, p))).toEqual([3, 0, 1, 2]);
});

test("a dealer win keeps the deal and adds a honba", () => {
  const next = recordWin(newGame(1), { winner: 0, discarder: null, payment: { type: "dealerTsumo", each: 2000 } });
  expect(next).toMatchObject({ points: [31000, 23000, 23000, 23000], honba: 1, dealer: 0 });
});

test("two winners on one discard: the sticks go to whoever is next, and a winning dealer stays", () => {
  const start: Game = { ...newGame(1), dealer: 1, honba: 1, sticks: 2, points: [24000, 25000, 24000, 25000] };
  // 3 threw it. 0 comes right after, and 1 is the dealer.
  const wins = [{ winner: 1, discarder: 3, payment: ron(5800) }, { winner: 0, discarder: 3, payment: ron(2300) }] as const;
  const next = recordWins(start, wins);
  expect(next).toMatchObject({ change: [4300, 5800, 0, -8100], points: [28300, 30800, 24000, 16900], dealer: 1, honba: 2, sticks: 0 });
  expect(recordWins(start, wins.toReversed())).toEqual(next);
  expect(recordWins(start, [{ winner: 0, discarder: 3, payment: ron(1300) }, { winner: 2, discarder: 3, payment: ron(1000) }])).toMatchObject({ dealer: 2, honba: 0 });
});

test("a self-draw charges the dealer more", () => {
  const next = recordWin(newGame(1), { winner: 2, discarder: null, payment: { type: "tsumo", dealer: 2000, others: 1000 } });
  expect(next.points).toEqual([23000, 24000, 29000, 24000]);
});

test.each<[Player[], number[], number]>([
  [[], [0, 0, 0, 0], 1],
  [[0], [3000, -1000, -1000, -1000], 0],
  [[1, 2], [-1500, 1500, 1500, -1500], 1],
  [[0, 1, 3], [1000, 1000, -3000, 1000], 0],
  [[0, 1, 2, 3], [0, 0, 0, 0], 0],
])("a draw with %j ready", (ready, change, dealer) => {
  expect(recordDraw({ ...newGame(1), sticks: 1 }, ready)).toMatchObject({ change, dealer, honba: 1, sticks: 1 });
});

test("an aborted hand repeats with the sticks left on the table", () => {
  expect(recordAbort(toggleRiichi(newGame(1), 2))).toMatchObject({ dealer: 0, honba: 1, sticks: 1, points: [25000, 25000, 24000, 25000] });
});

test("riichi can be taken back, and needs 1,000 points", () => {
  expect(toggleRiichi(toggleRiichi(newGame(1), 2), 2)).toEqual(newGame(1));
  const poor: Game = { ...newGame(1), points: [900, 33000, 33000, 33100] };
  expect(toggleRiichi(poor, 0)).toBe(poor);
});

test("the round wind follows four deals, and the game ends on time", () => {
  for (const lastRound of [0, 1] as const) {
    let game = newGame(lastRound);
    const seen: string[] = [];
    while (!game.over && seen.length < 20) {
      seen.push(`${game.roundWind}${game.dealer}`);
      game = recordDraw(game, []);
    }
    expect(seen).toEqual(["00", "01", "02", "03", "10", "11", "12", "13"].slice(0, (lastRound + 1) * 4));
  }
});

test("the game ends when someone falls below zero, but not at zero", () => {
  expect(recordWin(newGame(1), { winner: 0, discarder: 1, payment: ron(25000) }).over).toBe(false);
  expect(recordWin(newGame(1), { winner: 0, discarder: 1, payment: ron(25100) }).over).toBe(true);
});

test("no points appear or vanish, whatever happens", () => {
  const hand = { concealed: parseTiles("234m340678p34588s"), melds: [], winningTile: parseTiles("8s")[0]! };
  let state = 7;
  const random = (limit: number) => (state = (state * 48271) % 2147483647) % limit;
  let wins = 0;
  for (let run = 0; run < 200; run++) {
    let game = newGame(1);
    for (let turn = 0; turn < 60 && !game.over; turn++) {
      const who = random(4) as Player;
      const act = random(6);
      if (act < 3) game = toggleRiichi(game, who);
      else if (act === 3) game = recordDraw(game, PLAYERS.filter(() => random(2) === 0));
      else {
        const discarder = act === 4 ? (((who + 1 + random(3)) % 4) as Player) : null;
        const result = scoreHand(hand, {
          win: discarder === null ? "tsumo" : "ron", seatWind: seatWind(game, who), roundWind: game.roundWind,
          honba: game.honba, riichiSticks: game.sticks, ...(game.riichi[who] && { riichi: "single" as const }),
        });
        if (!result.ok) throw new Error(result.message);
        const next = recordWin(game, { winner: who, discarder, payment: result.score.payment });
        expect(next.change![who]).toBe(result.score.total);
        game = next;
        wins++;
      }
      expect(game.points.reduce((a, b) => a + b) + game.sticks * 1000).toBe(100000);
    }
  }
  expect(wins).toBeGreaterThan(500);
});

test("sticks left at the end go to first place", () => {
  const last: Game = { ...newGame(0), dealer: 3, points: [24000, 30000, 25000, 20000], sticks: 1 };
  const end = recordDraw(last, [0]);
  expect(end.over).toBe(true);
  expect(end.sticks).toBe(0);
  expect(end.points).toEqual([27000, 30000, 24000, 19000]);
  // With more games to play, they stay on the table.
  expect(recordDraw({ ...last, lastRound: 1 }, [0]).sticks).toBe(1);
});

test("lists each hand once, with its riichi sticks counted", () => {
  const start = newGame(1), declared = toggleRiichi(start, 1);
  const won = recordWin(declared, { winner: 0, discarder: 1, payment: ron(5800) }), drawn = recordDraw(won, []);
  expect(handsPlayed([])).toEqual([]);
  expect(handsPlayed([declared, start])).toEqual([]);
  expect(handsPlayed([drawn, won, declared, start])).toEqual([
    { roundWind: 0, dealer: 0, honba: 0, change: [6800, -6800, 0, 0] },
    { roundWind: 0, dealer: 0, honba: 1, change: [0, 0, 0, 0] },
  ]);
});

test("places players, with ties to the earlier seat", () => {
  const game: Game = { ...newGame(0), points: [20000, 30000, 30000, 20000] };
  expect(PLAYERS.map((player) => placeOf(game, player))).toEqual([2, 0, 1, 3]);
});

test("points, honba and the deal can be put right, without looking like a hand", () => {
  const riichi = toggleRiichi(newGame(1), 0);
  const fixed = correct(riichi, { points: [24000, 26000, 24000, 25000], honba: 3 });
  expect(fixed).toMatchObject({ honba: 3, sticks: 1, riichi: [true, false, false, false], change: null });
  const won = recordWin(fixed, { winner: 1, discarder: 2, payment: ron(1900) });
  const moved = correct(won, { roundWind: 1, dealer: 3 });
  const hands = handsPlayed([moved, won, fixed, riichi, newGame(1)]);
  expect(hands.map(({ corrected, honba, change }) => [corrected ?? false, honba, change])).toEqual([
    [true, 3, [0, 1000, -1000, 0]], [false, 3, [-1000, 2900, -1900, 0]],
  ]);
  expect(recordDraw(moved, []).corrected).toBeUndefined();
});
