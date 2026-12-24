/**
 * A tile kind is 0-33: 1-9 man, 1-9 pin, 1-9 sou, then East South West North,
 * then White Green Red.
 */
export type Kind = number;

export interface Tile {
  readonly kind: Kind;
  /** A red five, worth one dora. */
  readonly red: boolean;
}

/** 0 East, 1 South, 2 West, 3 North. */
export type Wind = 0 | 1 | 2 | 3;

export const KINDS = 34;
export const EAST = 27;
export const WHITE = 31;
export const GREEN = 32;
export const RED = 33;

const SUITS = "mpsz";

export const isHonor = (kind: Kind): boolean => kind >= EAST;
export const isWind = (kind: Kind): boolean => kind >= EAST && kind < WHITE;
export const isDragon = (kind: Kind): boolean => kind >= WHITE;
/** 1-9 within a suit. Meaningless for honors. */
export const rankOf = (kind: Kind): number => (kind % 9) + 1;
/** 0 man, 1 pin, 2 sou, 3 honors. */
export const suitOf = (kind: Kind): number => Math.floor(kind / 9);
export const isTerminal = (kind: Kind): boolean =>
  !isHonor(kind) && (rankOf(kind) === 1 || rankOf(kind) === 9);
export const isTerminalOrHonor = (kind: Kind): boolean => isHonor(kind) || isTerminal(kind);

/** The dora that an indicator points at. */
export function doraFrom(indicator: Kind): Kind {
  if (isDragon(indicator)) return indicator === RED ? WHITE : indicator + 1;
  if (isWind(indicator)) return indicator === EAST + 3 ? EAST : indicator + 1;
  return rankOf(indicator) === 9 ? indicator - 8 : indicator + 1;
}

/**
 * Read standard notation, such as "123m0p11z". 0 is a red five, and z runs
 * East South West North White Green Red.
 */
export function parseTiles(text: string): Tile[] {
  const tiles: Tile[] = [];
  let digits = "";
  for (const char of text.replace(/\s/g, "")) {
    if (/\d/.test(char)) {
      digits += char;
      continue;
    }
    const suit = SUITS.indexOf(char);
    if (suit < 0 || digits === "") throw new Error(`Cannot read tiles: "${text}"`);
    for (const digit of digits) {
      const rank = Number(digit);
      if (suit === 3 && (rank < 1 || rank > 7)) throw new Error(`No such honor tile: ${rank}z`);
      tiles.push(
        rank === 0 ? { kind: suit * 9 + 4, red: true } : { kind: suit * 9 + rank - 1, red: false },
      );
    }
    digits = "";
  }
  if (digits !== "") throw new Error(`Missing suit letter in "${text}"`);
  return tiles;
}

export function parseTile(text: string): Tile {
  const [tile, ...rest] = parseTiles(text);
  if (tile === undefined || rest.length > 0) throw new Error(`Expected one tile, got "${text}"`);
  return tile;
}

export const tileName = (tile: Tile): string =>
  `${tile.red ? 0 : rankOf(tile.kind)}${SUITS[suitOf(tile.kind)]}`;

export function countKinds(tiles: readonly Tile[]): number[] {
  const counts = new Array<number>(KINDS).fill(0);
  for (const { kind } of tiles) counts[kind]!++;
  return counts;
}
