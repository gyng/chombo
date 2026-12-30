import { t } from "../i18n/i18n";
import type { Draft } from "../hand/draft";
import { luckOf, replay } from "../replay/replay";
import type { Replay, Seat } from "../replay/replay";
import type { Tile, Wind } from "../score/tiles";
import { isWaiting, isWinning } from "../score/readings";
import type { Shape } from "../score/readings";
import { arrange, inOrder, levelOf } from "./arrange";
import type { Level } from "./arrange";
import type { Quad } from "./geometry";
import { amongIndicators, areaOf, readGuided, RIICHI } from "./guide";
import type { Deal } from "./guide";
import { recognize } from "./reader";
import { blurry } from "./blur";
import { blanksLeftOut, leftOutOf, withoutGhosts } from "./ghosts";
import { mend, mendLoose, uraFor } from "./mend";
import type { Bonus, FoundTile, Progress } from "./recognize";
import { readTable } from "./table";
import type { Table } from "./table";

export type ScanTarget = "hand" | "dora" | "ura";

export interface ScanOptions {
  readonly target: ScanTarget;
  /** The outlines that were on screen, which make each tile's place say what it is. */
  readonly layout?: "hand" | "table" | undefined;
  /** With a table, the winner's seat. */
  readonly seatWind?: Wind | undefined;
  readonly deal?: Deal | undefined;
  /** A hand that is waiting. It has no winning tile, and nothing is changed to make it one. */
  readonly tenpai?: boolean | undefined;
  /** Indicators that were already entered. They stay unless the photo shows others. */
  readonly kept?: Pick<Draft, "dora" | "ura"> | undefined;
  /** Called as the photo is read, for something to watch. */
  readonly onProgress?: ((seen: Seen) => void) | undefined;
}

/** A photo that is still being read. */
export interface Seen {
  readonly width: number;
  readonly height: number;
  /** Every tile found, and what it is once that is known. Null is not a tile after all. */
  readonly tiles: readonly { readonly quad: Quad; readonly read?: FoundTile | null }[];
  /** Turns the photo so the hand runs across. */
  readonly level: Level;
}

export interface Scan {
  readonly width: number;
  readonly height: number;
  readonly found: readonly FoundTile[];
  /** What to fill in, leaving everything else as it was. */
  readonly change: Partial<Draft>;
  /** The other guesses for each tile, to offer when correcting it. */
  readonly reads: ReadonlyMap<Tile, FoundTile>;
  readonly message: string;
  /** Whether the photo showed which tile won. */
  readonly winnerClear?: boolean;
  /** Flowers and animals that may be wrong, numbered as in the hand. */
  readonly unsure?: Pick<Draft, "flowers" | "animals">;
  readonly replay?: Replay | undefined;
  /** Everyone with a sideways discard, counted from the winner. */
  readonly riichi?: readonly Seat[];
}

const MOST_INDICATORS = 5;

/** Always ask about this one, however sure the reader is. */
const doubtful = (tile: FoundTile): FoundTile => ({
  ...tile, guesses: tile.guesses.map((guess) => ({ ...guess, confidence: Math.min(guess.confidence, 0.5) })),
  ...(tile.bonus && { bonus: { ...tile.bonus, confidence: Math.min(tile.bonus.confidence, 0.5) } }),
});

/** Without red fives in the game, a five that looks red is just a five. */
const withoutReds = (tile: FoundTile): FoundTile => ({
  ...tile,
  guesses: tile.guesses
    .map((guess) => ({ ...guess, tile: { ...guess.tile, red: false } }))
    .filter((guess, index, all) => all.findIndex((other) => other.tile.kind === guess.tile.kind) === index),
});

/** Below this, ask for a second look. The same as for the tiles of a hand. */
const SURE = 0.8;

/** Which flowers and animals to fill in. Each is in the set once, so a repeat means one was misread. */
export function bonusesIn(found: readonly FoundTile[], { bonus: allowed }: Deal) {
  const all = found.flatMap(({ bonus }) => (bonus ? [bonus] : []));
  const held = all.filter(({ type }) => type === "flower" || (type === "animal" && allowed === "flowers and animals"));
  const pick = (type: Bonus["type"]) =>
    [...new Set(held.filter((bonus) => bonus.type === type).map(({ index }) => index))].sort((a, b) => a - b);
  const flowers = pick("flower"), animals = pick("animal");
  const change: Partial<Draft> = { ...(flowers.length > 0 && { flowers }), ...(animals.length > 0 && { animals }) };
  const what = animals.length === 0 ? "flowers" : flowers.length === 0 ? "animals" : "flowers and animals";
  const doubt = flowers.length + animals.length < held.length || held.some(({ confidence }) => confidence < SURE);
  const message =
    (held.length === 0 ? "" : doubt ? t(" Some {what} were hard to read, so check them below.", { what }) : t(" Filled in the {what} too.", { what })) +
    // Animals are easily taken for jokers, so where there are animals, don't claim to know.
    (!all.some(({ type }) => type === "joker") ? ""
      : allowed === "flowers and animals" ? t(" Some tiles laid aside could not be read. If they are animals, tap them below.")
      : t(" Jokers can’t be scored, so they were left out."));
  const unsure = (type: Bonus["type"]) => held.filter((bonus) => bonus.type === type
    && (bonus.confidence < SURE || held.filter((other) => other.type === type && other.index === bonus.index).length > 1)).map(({ index }) => index);
  return { change, message, unsure: { flowers: unsure("flower"), animals: unsure("animal") } };
}

/** How each tile was read, to offer when correcting it. */
const readsOf = (found: readonly FoundTile[]) => new Map(found.map((tile) =>
  // A faint one may look just like a blank tile, but whether it is a tile at all was never sure.
  [tile.guesses[0]!.tile, tile.faint || tile.shaded ? doubtful(tile) : tile] as const));

/** However well they were read, tiles whose place was a guess have to be checked. */
function withDoubts<T extends { readonly guessed: readonly Tile[] }>(reads: Map<Tile, FoundTile>, { guessed, ...rest }: T) {
  for (const tile of guessed) reads.set(tile, doubtful(reads.get(tile)!));
  return { reads, ...rest };
}

const handIn = ({ concealed = [], melds = [], dora, ura }: Partial<Draft>, kept: Pick<Draft, "dora" | "ura">) => ({ concealed, melds, aside: [...(dora ?? kept.dora), ...uraFor(melds, ura ?? kept.ura)] });

/** Safari refuses larger canvases than about 16.7 million pixels, and an iPhone's photos can be 24 or 48 million. */
const MOST_PIXELS = 16_000_000;

/** The size to open a photo at. */
export function sizeFor(width: number, height: number) {
  const scale = Math.min(1, Math.sqrt(MOST_PIXELS / (width * height)));
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

async function openPhoto(photo: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(photo);
  try {
    const image = new Image();
    // Enough to know its size. Decoding it here as well would be done twice.
    await new Promise((done, fail) => { image.onload = done; image.onerror = () => fail(new Error("Not a picture")); image.src = url; });
    const { naturalWidth, naturalHeight } = image, size = sizeFor(naturalWidth, naturalHeight);
    if (size.width === naturalWidth) return await createImageBitmap(photo);
    return await createImageBitmap(image, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Blank tiles that were left out for their color go back, to be asked about, if the hand wins with
 * one, if one is an indicator, or if one could have won instead. The same goes for a hand that is waiting.
 */
export function withMissing(found: readonly FoundTile[], blanks: readonly FoundTile[], read: (some: readonly FoundTile[]) => Partial<Draft>, whole: Shape, tenpai = false): readonly FoundTile[] {
  if (blanks.length === 0) return found;
  const { concealed = [], melds = [], dora = [], winning } = read([...found, ...blanks]);
  const right = tenpai ? isWaiting(concealed, [], { ...whole, sets: Math.floor(concealed.length / 3) }) : isWinning(concealed, melds, whole);
  if (!right) return found;
  const without = read(found), own = new Set([...concealed, ...melds.flatMap(({ tiles }) => tiles), ...dora]);
  const doubted = typeof without.winning === "number" && typeof winning !== "number";
  return [...found, ...blanks.filter((tile) => doubted || own.has(tile.guesses[0]!.tile))];
}

export async function scan(photo: Blob, { target, layout, seatWind = 0, deal = RIICHI, tenpai = false, kept = { dora: [], ura: [] }, onProgress }: ScanOptions): Promise<Scan> {
  const bitmap = await openPhoto(photo);
  const { width, height } = bitmap;
  // This hands the picture over, so there is nothing to close.
  let sofar: Seen = { width, height, tiles: [], level: (point) => point };
  const watch = (progress: Progress) => {
    if ("found" in progress) {
      const { found: quads } = progress;
      sofar = { ...sofar, tiles: quads.map((quad) => ({ quad })), ...(quads.length > 0 && { level: levelOf(quads) }) };
    } else {
      sofar = { ...sofar, tiles: sofar.tiles.map((tile, i) => (i >= progress.from && i < progress.from + progress.read.length ? { ...tile, read: progress.read[i - progress.from]! } : tile)) };
    }
    onProgress!(sofar);
  };
  const sighted = await recognize(bitmap, layout && areaOf(layout, width, height, deal), deal.bonus !== undefined, onProgress && watch);
  const real = withoutGhosts(sighted, width, height);
  const read = layout ? [...real, ...amongIndicators(blanksLeftOut(sighted, real), width, height, layout, deal)] : real;
  const blurred = blurry(read);
  // A blurred tile can look just like another one, so don't claim to be sure of any.
  const seen = blurred ? read.map(doubtful) : read;
  const warning = blurred ? t(" The photo is blurry, so check every tile or take it again.") : "";
  // Riichi has no use for flowers. They may be in the box, or used as spare tiles.
  const kinds = seen.filter(({ bonus }) => !bonus).map((tile) => (deal.dora ? tile : withoutReds(tile)));
  const ordinary = target === "hand" && layout !== "table" && !blurred
    ? withMissing(kinds, blanksLeftOut(sighted, read), (some) => (layout ? readGuided(tenpai ? some : mend(some, (one) => handIn(readGuided(one, width, height, deal).change, kept), deal), width, height, deal).change
      : interpret(tenpai ? some : mendLoose(some, deal, kept), target, deal, tenpai).change), deal, tenpai)
    : target !== "hand" ? [...kinds, ...blanksLeftOut(sighted, read)] : kinds;
  const found = target !== "hand" || layout === "table" || blurred || tenpai ? ordinary
    : layout === "hand" ? mend(ordinary, (some) => handIn(readGuided(some, width, height, deal).change, kept), deal)
    : mendLoose(ordinary, deal, kept);
  const aside = deal.bonus ? seen.filter(({ bonus }) => bonus) : [];
  const reads = readsOf(found);
  const scan = {
    width, height, found: [...found, ...aside],
    ...(layout === "table" ? { reads, ...wonAtTable(found, width, height, seatWind, leftOutOf(sighted, read)) }
      : layout === "hand" ? withDoubts(reads, readGuided(found, width, height, deal))
      : interpret(found, target, deal, tenpai)),
  };
  if (target !== "hand") return { ...scan, message: (scan.message + warning).trim() };
  const extra = bonusesIn(aside, deal);
  return { ...scan, change: { ...scan.change, ...extra.change }, message: (scan.message + extra.message + warning).trim(), unsure: extra.unsure };
}

export function interpret(found: readonly FoundTile[], target: ScanTarget, deal = RIICHI, tenpai = false): Pick<Scan, "change" | "reads" | "message" | "winnerClear"> {
  const tileOf = (tile: FoundTile) => tile.guesses[0]!.tile;
  const reads = readsOf(found);
  if (found.length === 0) {
    // Don't leave the last hand showing under a new photo.
    const change = target === "hand" ? { concealed: [], melds: [], winning: null } : {};
    return { change, reads, message: t("No tiles found. Move closer, or tap the tiles in.") };
  }
  if (target !== "hand") {
    if (found.length > MOST_INDICATORS) {
      const message = t("Found {count} face-up tiles. Move closer so only the indicators show.", { count: found.length });
      return { change: {}, reads: new Map(), message };
    }
    const message = t("Check the {count} indicators.", { count: found.length, one: "Check the indicator." });
    return { change: { [target]: inOrder(found).map(tileOf) }, reads, message };
  }
  const whole = arrange(found, deal, { tenpai });
  // Too many for a waiting hand, perhaps because a patch of table was taken for a tile.
  const less = tenpai && !whole.complete && found.some(({ faint }) => faint) ? arrange(found.filter(({ faint }) => !faint), deal, { tenpai }) : null;
  const { concealed, melds, complete, winnerClear, ...rest } = less?.complete ? less : whole;
  const dora = deal.dora ? rest.dora : [];
  withDoubts(reads, rest);
  const change = { concealed, melds, winning: winnerClear ? concealed.length - 1 : null, ...(dora.length > 0 && { dora }) };
  if (!complete) {
    return { change, reads, winnerClear, message: t("Found {count} tiles, but they don't add up to a full hand. Fix it below or try again.", { count: found.length }) };
  }
  return {
    change, reads, winnerClear,
    message: (winnerClear
      ? ""
      : t("Check the hand and choose the winning tile. Leave a gap before it to have it picked for you.")),
  };
}

/** The same for a photo. How the hand was won follows from every single discard, so none of them may be in doubt. */
export function wonAtTable(found: readonly FoundTile[], width: number, height: number, seatWind: Wind, leftOut: readonly FoundTile[] = []): ReturnType<typeof interpretTable> {
  const read = (some: readonly FoundTile[]) => interpretTable(readTable(some, width, height), seatWind);
  const all = read(found), clear = found.filter(({ faint, shaded }) => !faint && !shaded);
  if (clear.length === found.length && leftOut.length === 0) return all;
  const how = ({ change: { riichi, ippatsu, lastTile, win }, riichi: declared, replay }: typeof all) => JSON.stringify([riichi, ippatsu, lastTile, win, declared, replay?.discarder]);
  if (how(all) === how(read(clear)) && how(all) === how(read([...found, ...leftOut]))) return all;
  const { win: _, ...change } = all.change;
  return {
    change: { ...change, riichi: "none", ippatsu: false, lastTile: false }, winnerClear: all.winnerClear ?? false, riichi: [],
    message: t("One of the discards was hard to make out, so there is no replay. Set how the hand was won below."),
  };
}

/** Fill in everything the table shows about the win. */
export function interpretTable(table: Table, seatWind: Wind): Pick<Scan, "change" | "message" | "winnerClear" | "replay" | "riichi"> {
  const { sides, unread } = table;
  const melds = sides[0].calls.map((call) => call.meld).slice(0, 4);
  const concealed = [...table.hand, ...table.winning], winnerClear = table.winning.length === 1;
  const dealer = ((4 - seatWind) % 4) as Seat;
  const played = unread === 0 && sides.some(({ discards }) => discards.length > 0) ? replay(sides, dealer) : null;
  const luck = played && luckOf(played, sides);
  const change: Partial<Draft> = {
    concealed, melds, winning: winnerClear ? concealed.length - 1 : null, seatWind,
    // Even without an order of play, a sideways discard means riichi.
    riichi: luck ? luck.riichi : sides[0].discards.some((discard) => discard.sideways) ? "single" : "none",
    ippatsu: luck?.ippatsu ?? false, lastTile: luck?.lastTile ?? false,
    ...(played && { win: played.win }),
    ...(table.dora.length > 0 && { dora: table.dora.slice(0, 5) }),
    // Only counted after riichi, which the discards settle.
    ...(table.ura.length > 0 && { ura: table.ura.slice(0, 5) }),
  };
  const short = 14 - melds.length * 3 - concealed.length;
  const message =
    concealed.length === 0 ? t("No hand found in the outlines. Try again, or tap the tiles in.")
    : short !== 0 ? short > 0 ? t("The hand is {count} tiles short. Fix it below, or try again.", { count: short, one: "The hand is 1 tile short. Fix it below, or try again." })
      : t("The hand is {count} tiles over. Fix it below, or try again.", { count: -short, one: "The hand is 1 tile over. Fix it below, or try again." })
    : unread > 0 ? t("A called set could not be read, so there is no replay. Set how the hand was won below.")
    : !played ? t("The discards don’t fit any order of play, so there is no replay. Set how the hand was won below.")
    : "";
  const riichi = ([0, 1, 2, 3] as const).filter((seat) => sides[seat].discards.some((discard) => discard.sideways));
  return { change, message, winnerClear, riichi, ...(played && { replay: played }) };
}
