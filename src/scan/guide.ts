import { t } from "../i18n/i18n";
import type { Draft } from "../hand/draft";
import { arrange, inOrder, meldsIn, ROUGHLY } from "./arrange";
import { isWinning } from "../score/readings";
import type { Shape } from "../score/readings";
import type { Tile } from "../score/tiles";
import { centerOf } from "./geometry";
import type { Quad } from "./geometry";
import type { Area, FoundTile } from "./recognize";
import { tableTile, tableZones } from "./table";

export type Layout = "hand" | "table";

export type ZoneName = "dora" | "ura" | "hand" | "winning" | "called" | "flowers";

export interface Zone {
  readonly name: ZoneName;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the hand can hold, which decides the outlines. */
export interface Deal extends Shape {
  /** Whether there are dora indicators and red fives. */
  readonly dora: boolean;
  /** Which tiles are laid aside for a bonus, if any are. */
  readonly bonus?: "flowers" | "flowers and animals";
}
export const RIICHI: Deal = { sets: 4, dora: true };

const onSide = (quad: Quad) => {
  const xs = quad.map(([x]) => x), ys = quad.map(([, y]) => y);
  return Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
};

const handTile = (width: number, height: number, { sets }: Deal) => Math.min(width / (sets * 3 + 4.8), height / 9.6);

/** Where to put things in a picture of this size. Everything is measured in tile widths. */
export function zonesFor(width: number, height: number, deal = RIICHI): readonly Zone[] {
  const tile = handTile(width, height, deal);
  const across = deal.sets * 3 + 4, rows = deal.dora || deal.bonus ? 3 : 2;
  const row = tile * 1.9;
  const gap = Math.min(tile * 2, (height - row * rows) / (rows + 1));
  const left = (width - tile * across) / 2;
  const top = (height - row * rows - gap * (rows - 1)) / 2;
  const zone = (name: ZoneName, line: number, from: number, wide: number): Zone => ({
    name, x: left + from * tile, y: top + line * (row + gap), width: wide * tile, height: row,
  });
  return [
    ...(deal.dora ? [zone("dora", 0, 0, 7.8), zone("ura", 0, 8.2, 7.8)] : deal.bonus ? [zone("flowers", 0, 0, across)] : []),
    zone("hand", rows - 2, 0, across - 2.2), zone("winning", rows - 2, across - 1.7, 1.7),
    zone("called", rows - 1, 0, across),
  ];
}

/** The part of the picture with the outlines in it. The rest is not worth reading. */
export function areaOf(layout: Layout, width: number, height: number, deal = RIICHI): Area {
  const zones = layout === "table" ? tableZones(width, height) : zonesFor(width, height, deal);
  const tile = layout === "table" ? tableTile(width, height) : handTile(width, height, deal);
  // Tiles may hang over the outlines, or miss them by some way.
  const room = tile * (layout === "table" ? 1 : 3);
  const x = Math.max(0, Math.floor(Math.min(...zones.map((zone) => zone.x)) - room));
  const y = Math.max(0, Math.floor(Math.min(...zones.map((zone) => zone.y)) - room));
  const right = Math.min(width, Math.ceil(Math.max(...zones.map((zone) => zone.x + zone.width)) + room));
  const bottom = Math.min(height, Math.ceil(Math.max(...zones.map((zone) => zone.y + zone.height)) + room));
  return { tile, region: { x, y, width: right - x, height: bottom - y } };
}

/** So many tiles around those that were found, others of the same hand may lie. */
const AROUND = 4;
/**
 * Where to look for tiles in the live picture, whether or not they are near the outlines. Once some are
 * found, only around them, which is quicker and shows small ones better. Now and then look at `all` of it.
 */
export function liveArea(quads: readonly Quad[], width: number, height: number, deal: Deal, all: boolean): Area {
  const widths = quads.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1])).sort((a, b) => a - b);
  const tile = quads.length < 3 ? handTile(width, height, deal) : widths[Math.floor(widths.length / 2)]!;
  if (all || quads.length < 3) return { tile, region: { x: 0, y: 0, width, height } };
  const xs = quads.flatMap((quad) => quad.map(([x]) => x)), ys = quads.flatMap((quad) => quad.map(([, y]) => y));
  const x = Math.max(0, Math.floor(Math.min(...xs) - tile * AROUND)), y = Math.max(0, Math.floor(Math.min(...ys) - tile * AROUND));
  const right = Math.min(width, Math.ceil(Math.max(...xs) + tile * AROUND)), bottom = Math.min(height, Math.ceil(Math.max(...ys) + tile * AROUND));
  return { tile, region: { x, y, width: right - x, height: bottom - y } };
}

/**
 * What tiles seen live come to by the way they lie together, for a hand that is nowhere near the outlines.
 * "winning" is as sure as it gets. "full" only adds up, perhaps because one is still misread.
 */
export function looseHand(tiles: readonly { readonly quad: Quad; readonly tile: Tile | null }[], deal: Deal): "winning" | "full" | null {
  if (tiles.length < deal.sets * 3 + 2 || tiles.some(({ tile }) => tile === null)) return null;
  const { concealed, melds, complete } = arrange(tiles.map(({ quad, tile }) => ({ quad, guesses: [{ tile: { ...tile! }, confidence: 1 }] })), deal, { linedUp: ROUGHLY });
  return !complete ? null : isWinning(concealed, melds, deal) ? "winning" : "full";
}

export interface Count {
  /** Tiles in each outline. */
  readonly tiles: Readonly<Record<ZoneName, number>>;
  /** Enough for a full hand, with called sets of three or four. */
  readonly complete: boolean;
  readonly message: string;
}

/** How far off the outlines the tiles may lie, in tile widths, nearest first. */
const OFF = [-2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5]
  .flatMap((down) => [-1, -0.5, 0, 0.5, 1].map((across) => ({ across, down })))
  .sort((a, b) => Math.hypot(a.across, a.down) - Math.hypot(b.across, b.down));
/** Any further, as a share of the way from one row of outlines to the next, and tiles may belong to another row. */
const NOT_NEXT = 0.66;

interface Fit {
  readonly zones: readonly Zone[];
  /** Tiles that another fit, just as near, would give another place. */
  readonly disputed: ReadonlySet<Quad>;
  /** Those that only became indicators, joined the hand from well outside its rows, or became upright sets by moving the outlines, with others in place already. */
  readonly gained: ReadonlySet<Quad>;
  /** Those that lie in the outlines for dora and only became part of the hand by moving them, with others in place already. */
  readonly taken: ReadonlySet<Quad>;
}

/**
 * The outlines, moved a little if only then the tiles make a full hand. The live picture and
 * the photo both use this, so what was counted is what is read.
 */
function fitted(quads: readonly Quad[], width: number, height: number, deal: Deal): Fit {
  const zones = zonesFor(width, height, deal), middles = quads.map(centerOf);
  const wide = quads.map((quad) => { const xs = quad.map(([x]) => x).sort((a, b) => a - b); return (xs[2]! + xs[3]! - xs[0]! - xs[1]!) / 2; });
  const placesIn = (some: readonly Zone[]) => middles.map((middle) => zoneAt(some, ...middle));
  const original = placesIn(zones);
  /** Whether the hand is lined up already. Then only what had no place may get one. */
  const alignedWith = (now: readonly (ZoneName | null)[]) => {
    const inHand = now.filter((name) => name === "hand").length, kept = now.filter((name, i) => name === "hand" && original[i] === "hand").length;
    return kept * 2 >= inHand || original.filter((name) => name === "hand").length * 2 >= quads.length;
  };
  /** Moving the outlines must not make up a winner out of the end of a row, or ura dora out of dora. */
  const madeUp = (moved: readonly Zone[], down: number) => {
    // Up or down only, a tile keeps its place along the row.
    const before = placesIn(zones.map((zone) => ({ ...zone, y: zone.y + down })));
    const now = placesIn(moved), tile = handTile(width, height, deal);
    // Tiles nearer to the camera are wider than the outlines expect.
    const near = (i: number, j: number) => {
      const [[x, y], [u, v]] = [middles[i]!, middles[j]!];
      return Math.hypot(x - u, y - v) < Math.max(tile * 1.2, ((wide[i]! + wide[j]!) / 2) * 1.25);
    };
    const split = (some: ZoneName, other: ZoneName) =>
      middles.some((_, i) => now[i] === some && middles.some((_, j) => now[j] === other && near(i, j)));
    return split("hand", "winning") || split("dora", "ura")
      || (alignedWith(now) && now.some((name, i) => original[i] !== null && name !== original[i]))
      || now.some((name, i) => (name === "ura" && before[i] === "dora") || (name === "dora" && before[i] === "ura"));
  };
  if (countIn(zones, quads, deal).complete || quads.length < deal.sets * 3 + 2) return { zones, disputed: new Set(), gained: new Set(), taken: new Set() };
  const tile = handTile(width, height, deal), [upper, lower] = [...new Set(zones.map(({ y }) => y))].sort((a, b) => a - b);
  let best: { zones: readonly Zone[]; places: readonly (ZoneName | null)[]; away: number } | null = null;
  const disputed = new Set<Quad>();
  for (const { across, down } of OFF) {
    const away = Math.hypot(across, down);
    if (best && away > best.away + 0.01) break;
    if (Math.abs(down) * tile > (lower! - upper!) * NOT_NEXT) continue;
    const moved = zones.map((zone) => ({ ...zone, x: zone.x + across * tile, y: zone.y + down * tile }));
    const { complete, tiles } = countIn(moved, quads, deal);
    // Every tile has to have its place, or it may be something else altogether.
    if (complete && Object.values(tiles).reduce((sum, count) => sum + count, 0) === quads.length && !madeUp(moved, down * tile)) {
      const places = placesIn(moved);
      if (best) for (const [i, name] of best.places.entries()) if (places[i] !== name) disputed.add(quads[i]!);
      best ??= { zones: moved, places, away };
    }
  }
  // If any tile kept its place, the photo was not simply off by a row, and whatever changes into
  // an indicator, or stops being one, may not be what it seems.
  const partly = best?.places.some((name, i) => name !== null && original[i] === name) ?? false;
  const indicates = (name: ZoneName | null | undefined) => name === "dora" || name === "ura";
  const changed = (some: (was: ZoneName | null, is: ZoneName | null) => boolean) =>
    new Set(quads.filter((_, i) => best && partly && some(original[i]!, best.places[i]!)));
  const rows = middles.filter((_, i) => original[i] === "hand").map(([, y]) => y);
  const gained = new Set([
    ...changed((was, is) => !indicates(was) && indicates(is)),
    ...quads.filter((_, i) => {
      const is = best?.places[i];
      if (!partly || original[i] !== null || rows.length === 0) return false;
      if (is === "hand" || is === "winning") return rows.every((y) => Math.abs(y - middles[i]![1]) > tile);
      // Upright, it may as well be a second row of the hand. A called set has one on its side.
      return is === "called" && !quads.some((quad, j) => best?.places[j] === "called" && Math.hypot(middles[i]![0] - middles[j]![0], middles[i]![1] - middles[j]![1]) < tile * 3.5 && onSide(quad));
    }),
  ]);
  const taken = changed((was, is) => indicates(was) && !indicates(is));
  return { zones: best?.zones ?? zones, disputed, gained, taken };
}

/** What the live picture shows so far. It counts tiles without knowing what they are. */
export const countTiles = (quads: readonly Quad[], width: number, height: number, deal = RIICHI): Count =>
  countIn(fitted(quads, width, height, deal).zones, quads, deal);

function countIn(zones: readonly Zone[], quads: readonly Quad[], deal: Deal): Count {
  const full = deal.sets * 3 + 2;
  const tiles = { dora: 0, ura: 0, hand: 0, winning: 0, called: 0, flowers: 0 };
  for (const quad of quads) {
    const zone = zoneAt(zones, ...centerOf(quad));
    if (zone) tiles[zone]++;
  }
  const own = tiles.hand + tiles.winning;
  const sets = (full - own) / 3;
  const complete = own >= 2 && Number.isInteger(sets) && sets >= 0 && tiles.called >= sets * 3 && tiles.called <= sets * 4;
  const message =
    own + tiles.called === 0 ? t("Line the tiles up with the outlines. Leave empty any you don’t need.")
    : own > full ? t("{own} tiles in the hand. It should be {full} at most.", { own, full })
    : !complete ? tiles.called > 0 ? t("{own} in the hand, {called} in called sets. Not a full hand yet.", { own, called: tiles.called }) : t("{own} in the hand. Not a full hand yet.", { own })
    : tiles.winning !== 1 ? t("Full hand. Put the winning tile on its own under Win.")
    : deal.dora && tiles.dora === 0 ? t("Full hand. Add the dora indicator, or take the photo.")
    : t("Full hand. Hold still.");
  return { tiles, complete: complete && tiles.winning === 1, message };
}

/** Whether most tiles are where they were, give or take half a tile. */
export function steady(before: readonly Quad[], now: readonly Quad[], tile: number): boolean {
  const from = before.map(centerOf);
  const kept = now.map(centerOf).filter(([x, y]) => from.some(([u, v]) => Math.hypot(x - u, y - v) < tile / 2));
  return kept.length * 2 >= now.length;
}

/** The zone a point is in, or just outside. */
export function zoneAt(zones: readonly Zone[], x: number, y: number): ZoneName | null {
  let best: ZoneName | null = null;
  let nearest = zones[0]!.height * 0.35;
  for (const zone of zones) {
    const dx = Math.max(zone.x - x, 0, x - zone.x - zone.width);
    const dy = Math.max(zone.y - y, 0, y - zone.y - zone.height);
    const away = Math.hypot(dx, dy);
    if (away < nearest) { nearest = away; best = zone.name; }
  }
  return best;
}

/** What lies in the outlines for dora and ura dora, and on a table also for the hand, where few other things can be. */
export const amongIndicators = (tiles: readonly FoundTile[], width: number, height: number, layout: Layout, deal: Deal) => {
  const either = (name: string | null) => name === "dora" || name === "ura";
  if (layout === "table") {
    const zones = tableZones(width, height).filter(({ name }) => either(name) || name === "hand" || name === "winning");
    return tiles.filter(({ quad }) => {
      const [x, y] = centerOf(quad);
      return zones.some((zone) => x >= zone.x && x <= zone.x + zone.width && y >= zone.y && y <= zone.y + zone.height);
    });
  }
  const zones = zonesFor(width, height, deal);
  return tiles.filter(({ quad }) => either(zoneAt(zones, ...centerOf(quad))));
};

/** Read a photo taken with the outlines on screen. A tile's place says what it is, unless they were not lined up. */
export function readGuided(found: readonly FoundTile[], width: number, height: number, deal = RIICHI) {
  const { zones, disputed, gained, taken: moved } = fitted(found.map(({ quad }) => quad), width, height, deal), full = deal.sets * 3 + 2;
  const inZone = (name: ZoneName) => {
    const tiles = found.filter(({ quad }) => zoneAt(zones, ...centerOf(quad)) === name);
    return tiles.length > 0 ? inOrder(tiles) : [];
  };
  const named = (name: ZoneName) => inZone(name).map((tile) => tile.guesses[0]!.tile);

  const hand = named("hand"), winning = named("winning"), dora = named("dora"), ura = named("ura");
  const { melds, unread } = meldsIn(inZone("called"));
  const concealed = [...hand, ...winning];
  const aside: Partial<Draft> = {
    ...(dora.length > 0 && { dora: dora.slice(0, 5) }),
    // The ura dora are only turned over for a riichi win.
    // A pale patch of table or a discard nearby is not enough to declare riichi.
    ...(inZone("ura").some(({ faint, quad }) => !faint && !gained.has(quad)) && { ura: ura.slice(0, 5), riichi: "single" as const }),
  };
  const change: Partial<Draft> = { concealed, melds: melds.slice(0, deal.sets), winning: winning.length === 1 ? concealed.length - 1 : null, ...aside };

  const short = full - melds.length * 3 - concealed.length;
  const adds = unread === 0 && winning.length === 1 && concealed.length + melds.length * 3 === full;
  // An indicator that wins once the outlines are moved needs the player to say so.
  const winners = new Set(inZone("winning").map(({ quad }) => quad)), clear = winning.length === 1 && ![...winners].some((quad) => moved.has(quad) || gained.has(quad));
  const doubted = found.filter(({ quad }) => disputed.has(quad) || gained.has(quad) || moved.has(quad)).map((tile) => tile.guesses[0]!.tile);
  if (!adds || !isWinning(concealed, melds, deal)) {
    // Not lined up, perhaps. How the tiles lie together may still say it all, but the outlines go first.
    const indicators = new Set([...inZone("dora"), ...inZone("ura")]), rest = found.filter((tile) => !indicators.has(tile));
    const placed = hand.length + inZone("called").length, lined = hand.length > 1 && placed * 2 >= rest.length && rest.length > indicators.size;
    const marked = [...doubted, ...(lined ? [] : [...indicators].map((tile) => tile.guesses[0]!.tile))];

    // What lies under Win did win, so the others are waiting for it.
    if (winning.length === 1) {
      const waiting = arrange(rest.filter((tile) => tile.guesses[0]!.tile !== winning[0]), deal, { linedUp: ROUGHLY, tenpai: true });
      const whole = [...waiting.concealed, winning[0]!];
      if (waiting.complete && isWinning(whole, waiting.melds, deal)) {
        const change: Partial<Draft> = { concealed: whole, melds: waiting.melds, winning: clear ? whole.length - 1 : null, ...(deal.dora && waiting.dora.length > 0 && { dora: waiting.dora }), ...aside };
        return { change, message: clear ? "" : t("Check the hand and choose the winning tile."), winnerClear: clear, guessed: [...waiting.guessed, ...marked] };
      }
    }
    // Then without that, and only with the hand somewhere else may indicators be anything but that.
    for (const [some, own] of [[rest, true], ...(lined ? [] : [[found, false] as const])] as const) {
      const loose = arrange(some, deal, { linedUp: ROUGHLY });
      const other = winning.length === 1 && loose.concealed.at(-1) !== winning[0];
      if (!loose.complete || (adds && (other || !isWinning(loose.concealed, loose.melds, deal)))) continue;
      // One from the outlines for dora can only be part of the hand if the player agrees.
      const taken = [...indicators].map((tile) => tile.guesses[0]!.tile).filter((tile) => loose.concealed.includes(tile));
      const { concealed, melds } = loose, winnerClear = loose.winnerClear && !other && !taken.includes(concealed.at(-1)!);
      const change: Partial<Draft> = {
        concealed, melds, winning: winnerClear ? concealed.length - 1 : null,
        // One that missed its outline is still an indicator, though a guess.
        ...(deal.dora && loose.dora.length > 0 && { dora: loose.dora }), ...(own && aside),
      };
      return { change, message: winnerClear ? "" : t("Check the hand and choose the winning tile."), winnerClear, guessed: [...loose.guessed, ...(other ? [concealed.at(-1)!] : []), ...(own ? marked : [...doubted, ...taken])] };
    }
  }
  const strays = inZone("flowers").length;
  // Nothing to say when it all went well.
  const message =
    concealed.length + melds.length === 0 ? t("No hand found in the outlines. Try again, or tap the tiles in.")
    : unread > 0 ? t("A called set could not be read. Add it below, or try again.")
    : strays > 0 ? t("{count} tiles among the flowers could not be read. Tap what you hold below.", { count: strays, one: "One tile among the flowers could not be read. Tap what you hold below." })
    : short > 0 ? t("The hand is {count} tiles short. Add below, or try again.", { count: short, one: "The hand is 1 tile short. Add below, or try again." })
    : short < 0 ? t("The hand has {count} too many. Fix it below, or try again.", { count: -short })
    : clear ? ""
    : t("Check the hand and choose the winning tile.");
  return { change: clear ? change : { ...change, winning: null }, message, winnerClear: clear, guessed: doubted };
}
