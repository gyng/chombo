import { readingsOf } from "../score/readings";
import { countKinds, isHonor, isTerminalOrHonor, isWind, KINDS, suitOf } from "../score/tiles";
import type { Kind, Tile, Wind } from "../score/tiles";
import type { Group, Hand, Wait } from "../score/types";

/** A complete hand and how it was won, for every ruleset but riichi. */
export interface Win {
  readonly hand: Hand;
  readonly selfDrawn: boolean;
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  /** The last tile of the wall, or the discard after it. */
  readonly lastTile: boolean;
  /** On the tile drawn to replace a kong. */
  readonly afterKong: boolean;
  readonly robbedKong: boolean;
  /** Before anyone has claimed a tile, on the winner's first turn. */
  readonly firstTurn: boolean;
  /** 0-3 plum, orchid, chrysanthemum, bamboo, then 4-7 spring to winter. Each four go East to North. */
  readonly flowers: readonly number[];
  /** 0 cat, 1 mouse, 2 rooster, 3 centipede. */
  readonly animals: readonly number[];
}

/** One thing the hand scores for. */
export interface Line {
  readonly name: string;
  readonly why: string;
  readonly value: number;
}

export interface Way {
  readonly shape: "standard" | "sevenPairs" | "thirteenOrphans";
  /** Everything but the pair. */
  readonly sets: readonly Group[];
  readonly pair: Kind | null;
  readonly wait: Wait;
}

export const allTiles = ({ concealed, melds }: Hand): Tile[] => [...concealed, ...melds.flatMap((meld) => meld.tiles)];

/** Every way to read the hand as sets and a pair, or as thirteen orphans. */
export const waysOf = (hand: Hand, selfDrawn: boolean): Way[] =>
  readingsOf(hand, selfDrawn ? "tsumo" : "ron").map(({ shape, groups, wait }) => ({
    shape, wait,
    sets: shape === "standard" ? groups.filter(({ type }) => type !== "pair") : [],
    pair: shape === "standard" ? groups.find(({ type }) => type === "pair")!.kind : null,
  }));

/** The tiles that would have finished the hand. */
export function waitsOf(hand: Hand, complete: (hand: Hand) => boolean = (h) => readingsOf(h, "tsumo").length > 0): Kind[] {
  const { concealed, winningTile } = hand;
  const at = concealed.findIndex((tile) => tile.kind === winningTile.kind);
  const before = concealed.filter((_, index) => index !== at);
  return Array.from({ length: KINDS }, (_, kind) => kind).filter((kind) => {
    const tile = { kind, red: false };
    return complete({ ...hand, concealed: [...before, tile], winningTile: tile });
  });
}

export const isClosed = ({ melds }: Hand): boolean => melds.every(({ type }) => type === "closedKan");
export const isTriplet = ({ type }: Group): boolean => type !== "run";
export const isKong = ({ type }: Group): boolean => type === "kan";

/** What the tiles have in common, however they are split. */
export function flavorOf(tiles: readonly Tile[]) {
  const kinds = tiles.map(({ kind }) => kind);
  const suits = new Set(kinds.filter((kind) => !isHonor(kind)).map(suitOf));
  const honors = kinds.some(isHonor);
  return {
    honors,
    suits: suits.size,
    oneSuit: suits.size === 1 && !honors,
    halfSuit: suits.size === 1 && honors,
    allHonors: suits.size === 0,
    allTerminals: !honors && kinds.every(isTerminalOrHonor),
    terminalsAndHonors: kinds.every(isTerminalOrHonor),
  };
}

export const windSets = (sets: readonly Group[]) => sets.filter((set) => isTriplet(set) && isWind(set.kind));
export const dragonSets = (sets: readonly Group[]) => sets.filter((set) => isTriplet(set) && set.kind >= 31);
export const isDragonPair = (pair: Kind | null) => pair !== null && pair >= 31;
export const isWindPair = (pair: Kind | null) => pair !== null && isWind(pair);

/** 1112345678999 in one suit before the winning tile, with nothing called. */
export function isNineGates({ concealed, melds, winningTile }: Hand): boolean {
  if (melds.length > 0 || isHonor(winningTile.kind) || concealed.length !== 14) return false;
  const counts = countKinds(concealed);
  counts[winningTile.kind]!--;
  const start = suitOf(winningTile.kind) * 9;
  return counts.every((count, kind) =>
    count === (kind < start || kind > start + 8 ? 0 : kind === start || kind === start + 8 ? 3 : 1));
}

export const sum = (lines: readonly Line[]): number => lines.reduce((total, { value }) => total + value, 0);

/** The reading that scores most. */
export const best = (all: readonly (readonly Line[])[]): readonly Line[] =>
  all.reduce((a, b) => (sum(b) > sum(a) ? b : a));

/** Collects what a hand scores for, leaving out anything worth nothing. */
export function tally() {
  const lines: Line[] = [];
  return {
    lines,
    add: (when: boolean | number, value: number, name: string, why: string) => {
      const times = Number(when);
      if (times > 0) lines.push({ name: times > 1 ? `${name} ×${times}` : name, why, value: value * times });
    },
  };
}
