import { t } from "../i18n/i18n";
import type { Draft } from "../hand/draft";
import { inOrder, meldsIn } from "./arrange";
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
export interface Deal {
  /** Sets in a full hand, besides the pair. */
  readonly sets: number;
  /** Whether there are dora indicators and red fives. */
  readonly dora: boolean;
  /** Which tiles are laid aside for a bonus, if any are. */
  readonly bonus?: "flowers" | "flowers and animals";
}
export const RIICHI: Deal = { sets: 4, dora: true };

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
  // Tiles may hang over the outlines a little.
  const x = Math.max(0, Math.floor(Math.min(...zones.map((zone) => zone.x)) - tile));
  const y = Math.max(0, Math.floor(Math.min(...zones.map((zone) => zone.y)) - tile));
  const right = Math.min(width, Math.ceil(Math.max(...zones.map((zone) => zone.x + zone.width)) + tile));
  const bottom = Math.min(height, Math.ceil(Math.max(...zones.map((zone) => zone.y + zone.height)) + tile));
  return { tile, region: { x, y, width: right - x, height: bottom - y } };
}

export interface Count {
  /** Tiles in each outline. */
  readonly tiles: Readonly<Record<ZoneName, number>>;
  /** Enough for a full hand, with called sets of three or four. */
  readonly complete: boolean;
  readonly message: string;
}

/** What the live picture shows so far. It counts tiles without knowing what they are. */
export function countTiles(quads: readonly Quad[], width: number, height: number, deal = RIICHI): Count {
  const zones = zonesFor(width, height, deal), full = deal.sets * 3 + 2;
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

/** Read a photo taken with the outlines on screen. A tile's place says what it is. */
export function readGuided(found: readonly FoundTile[], width: number, height: number, deal = RIICHI) {
  const zones = zonesFor(width, height, deal), full = deal.sets * 3 + 2;
  const inZone = (name: ZoneName) => {
    const tiles = found.filter(({ quad }) => zoneAt(zones, ...centerOf(quad)) === name);
    return tiles.length > 0 ? inOrder(tiles) : [];
  };
  const named = (name: ZoneName) => inZone(name).map((tile) => tile.guesses[0]!.tile);

  const hand = named("hand"), winning = named("winning"), dora = named("dora"), ura = named("ura");
  const { melds, unread } = meldsIn(inZone("called"));
  const concealed = [...hand, ...winning];
  const change: Partial<Draft> = {
    concealed, melds: melds.slice(0, deal.sets),
    winning: winning.length === 1 ? concealed.length - 1 : null,
    ...(dora.length > 0 && { dora: dora.slice(0, 5) }),
    // The ura dora are only turned over for a riichi win.
    ...(ura.length > 0 && { ura: ura.slice(0, 5), riichi: "single" as const }),
  };

  const short = full - melds.length * 3 - concealed.length;
  const strays = inZone("flowers").length;
  const message =
    concealed.length + melds.length === 0 ? t("No hand found in the outlines. Try again, or tap the tiles in.")
    : unread > 0 ? t("A called set could not be read. Add it below, or try again.")
    : strays > 0 ? t("{count} tiles among the flowers could not be read. Tap what you hold below.", { count: strays, one: "One tile among the flowers could not be read. Tap what you hold below." })
    : short > 0 ? t("The hand is {count} tiles short. Add below, or try again.", { count: short, one: "The hand is 1 tile short. Add below, or try again." })
    : short < 0 ? t("The hand has {count} too many. Fix it below, or try again.", { count: -short })
    : winning.length === 1 ? t("Check the hand, then set how it was won.")
    : t("Check the hand and choose the winning tile.");
  return { change, message, winnerClear: winning.length === 1 };
}
