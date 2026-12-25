import type { Wind } from "../score/tiles";
import type { Payment } from "../score/types";

/** Counted from whoever was dealer in the first hand. */
export type Player = 0 | 1 | 2 | 3;
export const PLAYERS: readonly Player[] = [0, 1, 2, 3];

type PerPlayer<T> = readonly [T, T, T, T];

/** Everything about the game between two hands, and the riichi declared in this one. */
export interface Game {
  /** The last round wind that is played. */
  readonly lastRound: Wind;
  readonly points: PerPlayer<number>;
  readonly roundWind: Wind;
  readonly dealer: Player;
  readonly honba: number;
  /** Riichi sticks on the table, each worth 1,000. */
  readonly sticks: number;
  readonly riichi: PerPlayer<boolean>;
  /** What the last hand changed, for showing beside the points. */
  readonly change: PerPlayer<number> | null;
  /** The planned rounds are over, or someone is below zero. */
  readonly over: boolean;
  /** Someone typed in what this says, rather than it being played. */
  readonly corrected?: true | undefined;
  /** Tells saved games apart. */
  readonly id?: string;
}

const STICK = 1000;
const NOBODY: PerPlayer<boolean> = [false, false, false, false];

export const newGame = (lastRound: Wind): Game => ({
  lastRound, points: [25000, 25000, 25000, 25000], roundWind: 0, dealer: 0, honba: 0, sticks: 0,
  riichi: NOBODY, change: null, over: false,
});

const forEach = <T>(value: (player: Player) => T): PerPlayer<T> => [value(0), value(1), value(2), value(3)];

export const seatWind = (game: Game, player: Player): Wind => ((player - game.dealer + 4) % 4) as Wind;

/** 0 for first place. A tie goes to whoever sat earlier at the start. */
export const placeOf = ({ points }: Game, player: Player): number =>
  PLAYERS.filter((other) => points[other] > points[player] || (points[other] === points[player] && other < player)).length;

export const canRiichi = (game: Game, player: Player): boolean =>
  !game.over && (game.riichi[player] || game.points[player] >= STICK);

/** Declare riichi, or take back one declared by mistake. */
export function toggleRiichi(game: Game, player: Player): Game {
  if (!canRiichi(game, player)) return game;
  const paid = game.riichi[player] ? -1 : 1;
  return {
    ...game,
    points: forEach((p) => game.points[p] - (p === player ? paid * STICK : 0)),
    sticks: game.sticks + paid,
    corrected: undefined,
    riichi: forEach((p) => (p === player ? !game.riichi[p] : game.riichi[p])),
  };
}

/** Pay out and move to the next hand. */
function settle(game: Game, paid: PerPlayer<number>, next: { stays: boolean; honba: number; sticks: number }): Game {
  const before = forEach((p) => game.points[p] + paid[p]);
  const { stays, honba } = next;
  const dealer = stays ? game.dealer : (((game.dealer + 1) % 4) as Player);
  const roundEnds = !stays && dealer === 0;
  const over = before.some((value) => value < 0) || (roundEnds && game.roundWind >= game.lastRound);
  // Riichi sticks nobody won go to first place. A tie goes to whoever sat earlier at the start.
  const first = before.indexOf(Math.max(...before));
  const left = over ? next.sticks * STICK : 0;
  const change = forEach((p) => paid[p] + (p === first ? left : 0));
  const points = forEach((p) => game.points[p] + change[p]);
  return {
    ...game, points, honba, sticks: over ? 0 : next.sticks, change, over, riichi: NOBODY, corrected: undefined,
    // Keep showing the final hand once the game is over.
    dealer: over ? game.dealer : dealer,
    roundWind: roundEnds && !over ? (((game.roundWind + 1) % 4) as Wind) : game.roundWind,
  };
}

export interface Win {
  readonly winner: Player;
  /** Null when the winner drew the tile. */
  readonly discarder: Player | null;
  readonly payment: Payment;
}

/** How long after the discarder it would have been someone's turn. */
export const turnsAfter = (discarder: Player, player: Player): number => (player - discarder + 4) % 4;

/** What one win pays, without the riichi sticks. */
function changeFor(game: Game, { winner, discarder, payment }: Win): PerPlayer<number> {
  const owes = (player: Player): number => {
    if (player === winner) return 0;
    if (payment.type === "ron") return player === discarder ? payment.discarder : 0;
    if (payment.type === "dealerTsumo") return payment.each;
    return player === game.dealer ? payment.dealer : payment.others;
  };
  const owed = PLAYERS.reduce<number>((sum, player) => sum + owes(player), 0);
  return forEach((p) => (p === winner ? owed : 0 - owes(p)));
}

export const recordWin = (game: Game, win: Win): Game => recordWins(game, [win]);

/**
 * Several can win on the same discard. Whoever's turn would have come soonest gets the riichi sticks,
 * and theirs is the only payment that should include honba.
 */
export function recordWins(game: Game, wins: readonly Win[]): Game {
  const paid = wins.map((win) => changeFor(game, win));
  const { winner: first } = wins.toSorted((a, b) => (a.discarder === null || b.discarder === null ? 0 : turnsAfter(a.discarder, a.winner) - turnsAfter(b.discarder, b.winner)))[0]!;
  const change = forEach((p) => paid.reduce((sum, each) => sum + each[p], p === first ? game.sticks * STICK : 0));
  const stays = wins.some(({ winner }) => winner === game.dealer);
  return settle(game, change, { stays, honba: stays ? game.honba + 1 : 0, sticks: 0 });
}

/** The wall ran out. Those one tile from winning share 3,000 from the rest. */
export function drawPayments(ready: readonly Player[]): PerPlayer<number> {
  const count = ready.length;
  const shared = count > 0 && count < 4;
  return forEach((p) => (!shared ? 0 : ready.includes(p) ? 3000 / count : -3000 / (4 - count)));
}
export function recordDraw(game: Game, ready: readonly Player[]): Game {
  return settle(game, drawPayments(ready), { stays: ready.includes(game.dealer), honba: game.honba + 1, sticks: game.sticks });
}

/** The hand was called off, such as for four riichi or nine different ones, nines and honors. */
export const recordAbort = (game: Game): Game =>
  settle(game, [0, 0, 0, 0], { stays: true, honba: game.honba + 1, sticks: game.sticks });

/** Put right by hand, when the table and the app disagree. */
export const correct = (game: Game, right: Partial<Pick<Game, "points" | "roundWind" | "dealer" | "honba" | "sticks">>): Game =>
  ({ ...game, ...right, change: null, corrected: true });

export interface PlayedHand extends Pick<Game, "roundWind" | "dealer" | "honba"> {
  /** What the whole hand cost or earned, riichi sticks included. */
  readonly change: PerPlayer<number>;
  /** Not a hand, but points that were changed by hand. */
  readonly corrected?: boolean;
}

/** The hands behind a game's history, which is newest first and also has every riichi in it. */
export function handsPlayed(history: readonly Game[]): PlayedHand[] {
  const hands: PlayedHand[] = [];
  let start = history.at(-1), before = start;
  for (const now of history.toReversed()) {
    const last = before!;
    before = now;
    if (now.corrected && now !== last) {
      const moved = forEach((player) => now.points[player] - last.points[player]);
      if (moved.some((value) => value !== 0)) hands.push({ ...now, change: moved, corrected: true });
      // The rest of this hand counts from the corrected points.
      const from = start!.points;
      start = { ...now, points: forEach((player) => from[player] + moved[player]) };
      continue;
    }
    const { roundWind, dealer, honba } = start!;
    if (now.roundWind === roundWind && now.dealer === dealer && now.honba === honba && now.over === start!.over) continue;
    const from = start!.points;
    hands.push({ roundWind, dealer, honba, change: forEach((player) => now.points[player] - from[player]) });
    start = now;
  }
  return hands;
}
