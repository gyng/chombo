import type { Tile } from "../score/tiles";
import type { Meld } from "../score/types";
import { isWinning } from "../score/readings";
import type { Shape } from "../score/readings";
import type { Draft } from "../hand/draft";
import { countKinds } from "../score/tiles";
import { arrange, groupTouching, place, splitSets } from "./arrange";
import type { FoundTile } from "./recognize";

/** A tile read with more confidence than this is never second-guessed. */
const DOUBTED = 0.9;
/** Another guess has to be at least this likely, next to the first one. */
const PLAUSIBLE = 0.03;
/** More wrong tiles than this, and there is no telling. */
const MOST = 3;
/** Two or three called sets may touch. A longer row is the hand. */
const MOST_CALLED = 9;
/** What is changed always asks to be checked. */
const ASK = 0.5;

interface Swap { readonly tile: FoundTile; readonly guess: number; readonly odds: number }

const swapsFor = (tile: FoundTile): Swap[] => {
  const [first, ...rest] = tile.guesses;
  if (!first || first.confidence > DOUBTED) return [];
  return rest.flatMap(({ tile: { kind }, confidence }, i) => {
    const odds = confidence / first.confidence;
    return odds >= PLAUSIBLE && kind !== first.tile.kind ? [{ tile, guess: i + 1, odds }] : [];
  });
};

function apply(found: readonly FoundTile[], swaps: readonly Swap[]): FoundTile[] {
  return found.map((tile) => {
    const swap = swaps.find((one) => one.tile === tile);
    if (!swap) return tile;
    const chosen = tile.guesses[swap.guess]!;
    const others = tile.guesses.filter((guess) => guess !== chosen).map((guess) => ({ ...guess, confidence: Math.min(guess.confidence, ASK) }));
    return { ...tile, guesses: [{ ...chosen, confidence: ASK }, ...others] };
  });
}

interface Mended { readonly swaps: readonly Swap[]; readonly odds: number }

/** The likeliest few changes that make it work, or null. */
function likeliest(doubted: readonly FoundTile[], works: (swaps: readonly Swap[]) => boolean): Mended | null {
  const options = doubted.map(swapsFor).filter((swaps) => swaps.length > 0).slice(0, 8);
  let best: Mended | null = null;
  const go = (from: number, swaps: readonly Swap[], odds: number) => {
    if (odds <= (best?.odds ?? 0)) return;
    if (swaps.length > 0 && works(swaps)) { best = { swaps, odds }; return; }
    if (swaps.length === MOST) return;
    for (let i = from; i < options.length; i++) for (const swap of options[i]!) go(i + 1, [...swaps, swap], odds * swap.odds);
  };
  go(0, [], 1);
  return best;
}

export interface Reading {
  readonly concealed: readonly Tile[];
  readonly melds: readonly Meld[];
  /** Everything else that is part of the deal, such as the dora indicators. */
  readonly aside: readonly Tile[];
}

/**
 * People photograph hands that won. When one doesn't add up because of a tile the reader
 * doubted, and its next guess would make it right, that is the likelier one. It is still
 * marked to be checked.
 */
export function mend(found: readonly FoundTile[], read: (found: readonly FoundTile[]) => Reading, whole: Shape): readonly FoundTile[] {
  const wins = ({ concealed, melds, aside }: Reading) => {
    const all = [...concealed, ...melds.flatMap(({ tiles }) => tiles), ...aside];
    // There are only four of each, and one red five in a suit.
    return isWinning(concealed, melds, whole) && countKinds(all).every((count) => count <= 4)
      && countKinds(all.filter(({ red }) => red)).every((count) => count <= 1);
  };
  if (wins(read(found))) return found;

  /** What to change in the hand itself, if these are read as they are. */
  const inHand = (base: readonly FoundTile[]): Mended | null => {
    const reading = read(base);
    if (wins(reading)) return { swaps: [], odds: 1 };
    if (reading.concealed.length !== (whole.sets - reading.melds.length) * 3 + 2) return null;
    const own = new Map(base.map((tile) => [tile.guesses[0]!.tile, tile]));
    const tiles = reading.concealed.flatMap((tile) => own.get(tile) ?? []);
    return likeliest(tiles.filter((tile) => tile.guesses[0]!.confidence <= DOUBTED), (some) => (
      wins({ ...reading, concealed: apply(tiles, some).map((tile) => tile.guesses[0]!.tile) })
    ));
  };
  const plain = inHand(found);

  // A misread called set is no set at all, and then nothing adds up.
  const inSets: Mended[] = [];
  const placed = place(found), by = new Map(placed.map((one, i) => [one, found[i]!]));
  for (const group of groupTouching(placed)) {
    const tiles = group.map((one) => by.get(one)!);
    const asSets = (some: readonly Swap[]) => splitSets(apply(tiles, some).map((tile, i) => ({ ...group[i]!, tile: tile.guesses[0]!.tile }))) !== null;
    if (tiles.length < 3 || tiles.length > MOST_CALLED || asSets([])) continue;
    const mended = likeliest(tiles, asSets);
    if (mended) inSets.push(mended);
  }
  // Only those that end up in a called set. The rest may be indicators or discards, which owe nobody a set.
  const all = inSets.flatMap(({ swaps }) => swaps);
  const called = new Set(all.length === 0 ? [] : read(apply(found, all)).melds.flatMap(({ tiles }) => tiles));
  const used = all.filter(({ tile, guess }) => called.has(tile.guesses[guess]!.tile));
  if (used.length > 0) {
    const better = apply(found, used), then = inHand(better);
    const odds = (then?.odds ?? 0) * used.reduce((product, swap) => product * swap.odds, 1);
    // Changing less is likelier, if that will do.
    if (then && odds > (plain?.odds ?? 0)) return apply(better, then.swaps);
  }
  return plain ? apply(found, plain.swaps) : found;
}

/** Ura dora only count after riichi, which an open hand cannot declare. */
export const uraFor = (melds: readonly Meld[], ura: readonly Tile[]) => (melds.every(({ type }) => type === "closedKan") ? ura : []);

/** As above, for a photo without outlines. */
export const mendLoose = (found: readonly FoundTile[], whole: Shape, kept: Pick<Draft, "dora" | "ura"> = { dora: [], ura: [] }) => mend(found, (some) => {
  const { concealed, melds, dora } = arrange(some, whole);
  return { concealed, melds, aside: [...(dora.length > 0 ? dora : kept.dora), ...uraFor(melds, kept.ura)] };
}, whole);
