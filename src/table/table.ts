import type { Game, Player } from "../game/game";
import { canRiichi, PLAYERS, recordAbort, recordDraw, recordWins, seatWind, toggleRiichi, turnsAfter } from "../game/game";
import { waitsOf } from "../score/discard";
import { scoreHand } from "../score/score";
import { countKinds, isHonor, isTerminalOrHonor, isWind, rankOf } from "../score/tiles";
import type { Kind, Tile } from "../score/tiles";
import type { Hand, Meld, Score, Situation } from "../score/types";
import { doraAt, LIVE, replacement, uraAt } from "./wall";

/*
 * One hand of riichi being played. A `Table` is plain data that never changes: `act` gives the next one.
 * Whoever runs the game keeps the Table to themselves and gives each player only `viewFor` them.
 */

type Each<T> = readonly [T, T, T, T];

export interface CalledMeld extends Meld {
  /** Null for a closed kan. */
  readonly from: Player | null;
  readonly called: Tile | null;
  /** A pon at first. The last of `tiles` was added later. */
  readonly added?: boolean;
}
export interface Thrown {
  readonly tile: Tile;
  readonly riichi: boolean;
  /** Somebody took it, so it no longer lies here. */
  readonly calledBy: Player | null;
}
interface Seat {
  readonly tiles: readonly Tile[];
  readonly melds: readonly CalledMeld[];
  readonly pond: readonly Thrown[];
  readonly riichi: { readonly double: boolean; readonly ippatsu: boolean } | null;
  /** Let a winning tile go by, so cannot win on a discard until their next draw, or ever after riichi. */
  readonly passed: boolean;
}

export type Act =
  | { readonly do: "discard"; readonly tile: Tile; readonly riichi?: true }
  | { readonly do: "tsumo" | "ron" | "pass" | "nineOrphans" }
  /** The two or three tiles from their own hand. */
  | { readonly do: "chi" | "pon" | "openKan"; readonly using: readonly Tile[] }
  | { readonly do: "closedKan" | "addedKan"; readonly kind: Kind };

export type Won = { readonly winner: Player; readonly hand: Hand; readonly score: Score };
export type Ending =
  | { readonly how: "win"; readonly wins: readonly Won[]; readonly from: Player | null }
  | { readonly how: "draw"; readonly ready: readonly Player[] }
  | { readonly how: "abort"; readonly why: "nineOrphans" | "fourWinds" | "fourRiichi" | "fourKans" };

type Phase =
  /** `turn` is to discard. */
  | { readonly is: "turn"; readonly turn: Player; /** Null after a chi or pon. */ readonly drew: Tile | null; readonly afterKan: boolean; /** Can't be thrown straight after a call. */ readonly barred: readonly Kind[] }
  /** Others may take this tile. */
  | { readonly is: "offer"; readonly from: Player; readonly tile: Tile; /** It was being added to a pon. */ readonly robbing: boolean; readonly answers: Each<Act | null> }
  | { readonly is: "over"; readonly ending: Ending };

export interface Table {
  /** Points and winds. Once the hand is over, as they stand for the next one. */
  readonly game: Game;
  readonly wall: readonly Tile[];
  readonly drawn: number;
  readonly kans: number;
  /** Dora indicators showing. */
  readonly shown: number;
  readonly seats: Each<Seat>;
  /** Nobody has called anything, which the first-turn yaku need. */
  readonly untouched: boolean;
  readonly phase: Phase;
}

const same = (a: Tile, b: Tile) => a.kind === b.kind && a.red === b.red;
const next = (player: Player, by = 1) => ((player + by) % 4) as Player;
const each = <T>(value: (player: Player) => T): Each<T> => [value(0), value(1), value(2), value(3)];
const byKind = (a: Tile, b: Tile) => a.kind - b.kind || Number(a.red) - Number(b.red);
const without = (tiles: readonly Tile[], gone: readonly Tile[]): Tile[] => {
  const left = [...tiles];
  for (const tile of gone) left.splice(left.findIndex((other) => same(other, tile)), 1);
  return left;
};
const seated = (table: Table, player: Player, change: Partial<Seat>): Table =>
  ({ ...table, seats: each((p) => (p === player ? { ...table.seats[p], ...change } : table.seats[p])) });
/** The different ones, with a red five apart from a plain one. */
const distinct = (tiles: readonly Tile[]) => tiles.filter((tile, at) => tiles.findIndex((other) => same(other, tile)) === at);

export const left = ({ drawn, kans }: Pick<Table, "drawn" | "kans">): number => LIVE - drawn - kans;

/** Deal a hand. `wall` is every tile, shuffled. */
export function deal(game: Game, wall: readonly Tile[]): Table {
  const seats = each((player): Seat => {
    const at = ((player - game.dealer + 4) % 4) * 13;
    return { tiles: wall.slice(at, at + 13).sort(byKind), melds: [], pond: [], riichi: null, passed: false };
  });
  return draw({
    game, wall, seats, drawn: 52, kans: 0, shown: 1, untouched: true,
    phase: { is: "turn", turn: game.dealer, drew: null, afterKan: false, barred: [] },
  }, game.dealer);
}

function draw(table: Table, player: Player, afterKan = false): Table {
  const drew = afterKan ? replacement(table.wall, table.kans - 1) : table.wall[table.drawn]!;
  const seat = table.seats[player];
  return {
    ...seated(table, player, { tiles: [...seat.tiles, drew], passed: seat.riichi !== null && seat.passed }),
    drawn: table.drawn + (afterKan ? 0 : 1),
    phase: { is: "turn", turn: player, drew, afterKan, barred: [] },
  };
}

/** Waiting on something they threw, even if it was called. */
const isFuriten = ({ tiles, pond, passed }: Seat): boolean => {
  const waits = waitsOf(tiles) ?? [];
  return waits.length > 0 && (passed || pond.some(({ tile }) => waits.includes(tile.kind)));
};

/** What a win would score, or null if it can't. */
function winFor(table: Table, player: Player): Won | null {
  const { phase, game, seats, wall, shown, untouched } = table, seat = seats[player];
  if (phase.is === "over") return null;
  const drawn = phase.is === "turn";
  const winningTile = drawn ? phase.drew : phase.tile;
  if (winningTile === null) return null;
  const concealed = drawn ? seat.tiles : [...seat.tiles, winningTile];
  const hand: Hand = { concealed, melds: seat.melds.map(({ type, tiles }) => ({ type, tiles })), winningTile };
  const last = left(table) === 0;
  // Only the first of several winners collects honba and riichi sticks. `finish` sees to that.
  const situation: Situation = {
    win: drawn ? "tsumo" : "ron", seatWind: seatWind(game, player), roundWind: game.roundWind,
    ...(seat.riichi && { riichi: seat.riichi.double ? "double" : "single", ippatsu: seat.riichi.ippatsu }),
    afterKan: drawn && phase.afterKan, robbedKan: !drawn && phase.robbing,
    lastTile: last && !(drawn ? phase.afterKan : phase.robbing),
    firstTurn: drawn && untouched && seat.pond.length === 0,
    doraIndicators: Array.from({ length: shown }, (_, nth) => doraAt(wall, nth)),
    uraIndicators: seat.riichi ? Array.from({ length: shown }, (_, nth) => uraAt(wall, nth)) : [],
    honba: game.honba, riichiSticks: game.sticks,
  };
  const result = scoreHand(hand, situation);
  return result.ok ? { winner: player, hand, score: result.score } : null;
}

const inRow = (kind: Kind, by: number) => !isHonor(kind) && rankOf(kind) + by >= 1 && rankOf(kind) + by <= 9;

/** After taking `tile` for a set, the kinds that would only swap it for another. */
function barredBy(tile: Tile, using: readonly Tile[]): Kind[] {
  const kinds = [tile, ...using].map(({ kind }) => kind).sort((a, b) => a - b);
  if (kinds[0] === kinds[1]) return [tile.kind];
  if (tile.kind === kinds[0] && inRow(tile.kind, 3)) return [tile.kind, tile.kind + 3];
  if (tile.kind === kinds[2] && inRow(tile.kind, -3)) return [tile.kind, tile.kind - 3];
  return [tile.kind];
}

function callsFor({ tiles, riichi }: Seat, tile: Tile, isNext: boolean, kansLeft: boolean): Act[] {
  if (riichi) return [];
  const acts: Act[] = [], matching = tiles.filter(({ kind }) => kind === tile.kind).sort(byKind);
  // Something else has to be left to throw.
  const add = (what: "chi" | "pon", using: readonly Tile[]) => {
    const barred = barredBy(tile, using);
    if (without(tiles, using).some(({ kind }) => !barred.includes(kind))) acts.push({ do: what, using });
  };
  if (matching.length >= 2) {
    add("pon", matching.slice(0, 2));
    // With a red five there is a choice of whether to show it.
    if (matching.at(-1)!.red && matching.length > 2) add("pon", matching.slice(-2));
  }
  if (matching.length === 3 && kansLeft) acts.push({ do: "openKan", using: matching });
  if (isNext) {
    for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]] as const) {
      if (!inRow(tile.kind, a) || !inRow(tile.kind, b)) continue;
      const options = (by: number) => distinct(tiles.filter(({ kind }) => kind === tile.kind + by));
      for (const one of options(a)) for (const two of options(b)) add("chi", [one, two]);
    }
  }
  return acts;
}

/** Everything a player may do now. Empty when it isn't up to them. */
export function legal(table: Table, player: Player): readonly Act[] {
  const { phase, game } = table, seat = table.seats[player];
  if (phase.is === "over") return [];
  const kansLeft = table.kans < 4 && left(table) > 0;
  if (phase.is === "offer") {
    if (player === phase.from || phase.answers[player] !== null) return [];
    const acts: Act[] = [];
    if (!isFuriten(seat) && winFor(table, player)) acts.push({ do: "ron" });
    if (!phase.robbing && left(table) > 0) acts.push(...callsFor(seat, phase.tile, player === next(phase.from), kansLeft));
    return acts.length > 0 ? [...acts, { do: "pass" }] : [];
  }
  if (player !== phase.turn) return [];
  const { drew, barred } = phase, acts: Act[] = [];
  if (winFor(table, player)) acts.push({ do: "tsumo" });
  const counts = countKinds(seat.tiles);
  if (drew && kansLeft) {
    counts.forEach((count, kind) => {
      if (count !== 4) return;
      // After riichi, only with the tile just drawn, and only if the waits stay the same.
      const before = without(seat.tiles, [drew]), after = seat.tiles.filter((tile) => tile.kind !== kind);
      if (!seat.riichi || (drew.kind === kind && String(waitsOf(before)) === String(waitsOf(after)))) acts.push({ do: "closedKan", kind });
    });
    for (const { type, tiles } of seat.melds) if (type === "pon" && counts[tiles[0]!.kind]! > 0) acts.push({ do: "addedKan", kind: tiles[0]!.kind });
  }
  if (drew && table.untouched && seat.pond.length === 0 && counts.filter((count, kind) => count > 0 && isTerminalOrHonor(kind)).length >= 9) acts.push({ do: "nineOrphans" });
  if (seat.riichi) return [...acts, { do: "discard", tile: drew! }];
  const choices = distinct(seat.tiles).filter(({ kind }) => !barred.includes(kind));
  acts.push(...choices.map((tile): Act => ({ do: "discard", tile })));
  if (drew && left(table) >= 4 && canRiichi(game, player) && seat.melds.every(({ type }) => type === "closedKan")) {
    for (const tile of choices) if ((waitsOf(without(seat.tiles, [tile])) ?? []).length > 0) acts.push({ do: "discard", tile, riichi: true });
  }
  return acts;
}

const isSame = (a: Act, b: Act) => JSON.stringify(a) === JSON.stringify(b);
/** The tile order a player sends doesn't matter. */
const tidy = (act: Act): Act => {
  if (act.do === "discard") return { do: "discard", tile: { kind: act.tile.kind, red: act.tile.red }, ...(act.riichi && { riichi: true }) };
  if ("using" in act) return { do: act.do, using: act.using.map(({ kind, red }) => ({ kind, red })).sort(byKind) };
  return "kind" in act ? { do: act.do, kind: act.kind } : { do: act.do };
};

const over = (table: Table, ending: Ending, game: Game): Table => ({ ...table, game, phase: { is: "over", ending } });
const abort = (table: Table, why: Extract<Ending, { how: "abort" }>["why"]) => over(table, { how: "abort", why }, recordAbort(table.game));

function finish(table: Table, winners: readonly Player[], from: Player | null): Table {
  const { game } = table;
  const inTurn = from === null ? winners : winners.toSorted((a, b) => turnsAfter(from, a) - turnsAfter(from, b));
  const wins = inTurn.map((winner, at) => winFor(at === 0 ? table : { ...table, game: { ...game, honba: 0, sticks: 0 } }, winner)!);
  return over(table, { how: "win", wins, from }, recordWins(game, wins.map(({ winner, score }) => ({ winner, discarder: from, payment: score.payment }))));
}

/** Any call or kan spoils ippatsu and the first-turn yaku. */
const disturbed = (table: Table): Table =>
  ({ ...table, untouched: false, seats: each((p) => ({ ...table.seats[p], riichi: table.seats[p].riichi && { ...table.seats[p].riichi, ippatsu: false } })) });

/** Set a kan down and draw again. A closed one turns a dora at once, and the others with the next discard. */
function kan(table: Table, player: Player, melds: readonly CalledMeld[], tiles: readonly Tile[], closed: boolean): Table {
  const kans = table.kans + 1;
  return draw(disturbed({ ...seated(table, player, { melds, tiles }), kans, shown: closed ? kans + 1 : table.shown }), player, true);
}

/** Nobody took the tile, or nobody could. */
function goOn(table: Table, from: Player, riichi: boolean): Table {
  // The stick is only paid once the discard is safe.
  const paid = riichi ? { ...table, game: toggleRiichi(table.game, from) } : table;
  const { seats, untouched } = paid;
  const first = seats.map(({ pond }) => pond[0]?.tile.kind);
  if (untouched && seats.every(({ pond }) => pond.length === 1) && isWind(first[0]!) && first.every((kind) => kind === first[0])) return abort(paid, "fourWinds");
  if (seats.every((seat) => seat.riichi)) return abort(paid, "fourRiichi");
  if (paid.kans === 4 && !seats.some(({ melds }) => melds.filter(({ tiles }) => tiles.length === 4).length === 4)) return abort(paid, "fourKans");
  if (left(paid) === 0) {
    const ready = PLAYERS.filter((player) => (waitsOf(seats[player].tiles) ?? []).length > 0);
    return over(paid, { how: "draw", ready }, recordDraw(paid.game, ready));
  }
  return draw(paid, next(from));
}

const riichiNow = ({ seats }: Table, player: Player) => seats[player].pond.at(-1)?.riichi === true;

/** Everybody who could take the tile has answered. A win comes first, then a pon or kan, then a chi. */
function settle(table: Table): Table {
  const phase = table.phase as Extract<Phase, { is: "offer" }>;
  if (PLAYERS.some((player) => legal(table, player).length > 0)) return table;
  const { from, tile, robbing, answers } = phase;
  const winners = PLAYERS.filter((player) => answers[player]?.do === "ron");
  if (winners.length > 0) return finish(table, winners, from);
  // Anybody waiting on it who said nothing can't win on the next one either.
  const passed: Table = { ...table, seats: each((p) => (p !== from && waitsOf(table.seats[p].tiles)?.includes(tile.kind) ? { ...table.seats[p], passed: true } : table.seats[p])) };
  if (robbing) {
    const seat = passed.seats[from];
    const melds = seat.melds.map((meld): CalledMeld => (meld.type === "pon" && meld.tiles[0]!.kind === tile.kind ? { ...meld, type: "openKan", tiles: [...meld.tiles, tile], added: true } : meld));
    return kan(passed, from, melds, without(seat.tiles, [tile]), false);
  }
  const caller = PLAYERS.find((player) => ["pon", "openKan"].includes(answers[player]?.do ?? "")) ?? PLAYERS.find((player) => answers[player]?.do === "chi");
  if (caller === undefined) return goOn(passed, from, riichiNow(passed, from));
  const act = answers[caller] as Extract<Act, { using: readonly Tile[] }>;
  const paid = riichiNow(passed, from) ? { ...passed, game: toggleRiichi(passed.game, from) } : passed;
  const pond = paid.seats[from].pond.map((thrown, at, all) => (at === all.length - 1 ? { ...thrown, calledBy: caller } : thrown));
  const taken = seated(paid, from, { pond }), seat = taken.seats[caller];
  const melds = [...seat.melds, { type: act.do, tiles: [tile, ...act.using].sort(byKind), from, called: tile }];
  const tiles = without(seat.tiles, act.using);
  if (act.do === "openKan") return kan(taken, caller, melds, tiles, false);
  return { ...disturbed(seated(taken, caller, { melds, tiles, passed: false })), phase: { is: "turn", turn: caller, drew: null, afterKan: false, barred: barredBy(tile, act.using) } };
}

/** The table after somebody acts. Throws if they may not, so whatever a player sends can be passed straight in. */
export function act(table: Table, player: Player, wanted: Act): Table {
  const chosen = tidy(wanted);
  if (!legal(table, player).some((may) => isSame(tidy(may), chosen))) throw new Error(`Player ${player} may not ${JSON.stringify(chosen)} now`);
  const { phase } = table, seat = table.seats[player];
  if (phase.is === "offer") return settle({ ...table, phase: { ...phase, answers: each((p) => (p === player ? chosen : phase.answers[p])) } });
  switch (chosen.do) {
    case "tsumo": return finish(table, [player], null);
    case "nineOrphans": return abort(table, "nineOrphans");
    case "closedKan": {
      const tiles = seat.tiles.filter(({ kind }) => kind === chosen.kind);
      return kan(table, player, [...seat.melds, { type: "closedKan", tiles, from: null, called: null }], without(seat.tiles, tiles), true);
    }
    case "addedKan": {
      const tile = seat.tiles.find(({ kind }) => kind === chosen.kind)!;
      return settle({ ...table, phase: { is: "offer", from: player, tile, robbing: true, answers: [null, null, null, null] } });
    }
    case "discard": {
      const { tile, riichi = false } = chosen;
      const thrown = seated(table, player, {
        tiles: without(seat.tiles, [tile]).sort(byKind), pond: [...seat.pond, { tile, riichi, calledBy: null }],
        riichi: riichi ? { double: table.untouched && seat.pond.length === 0, ippatsu: true } : seat.riichi && { ...seat.riichi, ippatsu: false },
      });
      return settle({ ...thrown, shown: table.kans + 1, phase: { is: "offer", from: player, tile, robbing: false, answers: [null, null, null, null] } });
    }
    default: throw new Error(`Nothing was offered to ${chosen.do}`);
  }
}

/** What one player can see. Safe to send to them: it has nobody else's tiles, and nothing from the wall. */
export interface View {
  readonly me: Player;
  readonly game: Game;
  readonly tiles: readonly Tile[];
  /** The tile just drawn, if it is their turn. */
  readonly drew: Tile | null;
  readonly players: Each<{ readonly held: number; readonly melds: readonly CalledMeld[]; readonly pond: readonly Thrown[]; readonly riichi: boolean }>;
  readonly dora: readonly Tile[];
  readonly left: number;
  readonly turn: Player | null;
  /** The tile that may be taken. It doesn't say who could, as that gives hands away. */
  readonly offered: { readonly tile: Tile; readonly from: Player } | null;
  readonly may: readonly Act[];
  readonly furiten: boolean;
  /** Tiles are only shown by those who won, or were ready at a draw. */
  readonly ending: { readonly ending: Ending; readonly shown: Each<readonly Tile[] | null>; readonly ura: readonly Tile[] } | null;
}
export function viewFor(table: Table, me: Player): View {
  const { phase, seats, game, wall, shown } = table;
  const ending = phase.is === "over" ? phase.ending : null;
  const shows = (player: Player) => ending?.how === "win" ? ending.wins.some(({ winner }) => winner === player) : ending?.how === "draw" && ending.ready.includes(player);
  const underneath = ending?.how === "win" && ending.wins.some(({ winner }) => seats[winner].riichi);
  return {
    me, game, tiles: seats[me].tiles, left: left(table), may: legal(table, me), furiten: isFuriten(seats[me]),
    drew: phase.is === "turn" && phase.turn === me ? phase.drew : null,
    players: each((p) => ({ held: seats[p].tiles.length, melds: seats[p].melds, pond: seats[p].pond, riichi: seats[p].riichi !== null })),
    dora: Array.from({ length: shown }, (_, nth) => doraAt(wall, nth)),
    turn: phase.is === "turn" ? phase.turn : null,
    offered: phase.is === "offer" ? { tile: phase.tile, from: phase.from } : null,
    ending: ending && {
      ending, shown: each((p) => (shows(p) ? seats[p].tiles : null)),
      ura: underneath ? Array.from({ length: shown }, (_, nth) => uraAt(wall, nth)) : [],
    },
  };
}
