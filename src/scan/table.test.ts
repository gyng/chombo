import { expect, test } from "vitest";
import { parseTiles, tileName } from "../score/tiles";
import type { Quad } from "./geometry";
import { sectionsOf } from "./recognize";
import type { FoundTile } from "./recognize";
import { leftOutOf, withoutGhosts } from "./ghosts";
import { amongIndicators, RIICHI, zonesFor } from "./guide";
import { interpretTable, wonAtTable } from "./scan";
import { readTable, tableTile, tableZones } from "./table";
import type { TableZone } from "./table";

const TALL = 1.35;
const names = (tiles: readonly Parameters<typeof tileName>[0][]) => tiles.map(tileName).join(" ");

/** Lay rows of tiles in a zone as its player sees them. "_" turns a tile sideways. */
function lay(zone: TableZone, rows: readonly string[], size: number): FoundTile[] {
  const cx = zone.x + zone.width / 2, cy = zone.y + zone.height / 2;
  const [w, h] = zone.seat % 2 ? [zone.height, zone.width] : [zone.width, zone.height];
  const back = ([x, y]: readonly [number, number]) =>
    zone.seat === 0 ? [cx + x, cy + y] : zone.seat === 1 ? [cx + y, cy - x] : zone.seat === 2 ? [cx - x, cy - y] : [cx - y, cy + x];
  return rows.flatMap((text, line) => {
    let x = -w / 2 + size * 0.1;
    const bottom = -h / 2 + size * (0.15 + TALL) + line * size * (TALL + 0.03);
    return text.split(" ").filter(Boolean).map((name): FoundTile => {
      const turned = name.startsWith("_");
      const [tw, th] = turned ? [size * TALL, size] : [size, size * TALL];
      const corners = [[x, bottom - th], [x + tw, bottom - th], [x + tw, bottom], [x, bottom]] as const;
      x += tw + 1;
      return { quad: corners.map(back) as unknown as Quad, guesses: [{ tile: parseTiles(name.replace("_", ""))[0]!, confidence: 0.99 }] };
    });
  });
}

function table(width: number, height: number, parts: Record<string, readonly string[]>) {
  const size = tableTile(width, height) * 0.96;
  return tableZones(width, height).flatMap((zone) => lay(zone, parts[`${zone.name}${zone.seat}`] ?? [], size));
}

const GAME = {
  hand0: ["2m 3m 4m 5m 6m 7m 6p 7p 8p 3s 4s 8s 8s"], winning0: ["5s"], dora0: ["4p"], ura0: ["7s"],
  discards0: ["3z _4p 9p"], discards1: ["9p 8s"], discards2: ["9s 2p 1p"], discards3: ["1z 1m 9m 6m"],
  // The middle tile is turned, so it came from the player across.
  called2: ["7z _7z 7z"],
};

test.each([[1080, 1920], [1920, 1080], [3000, 4000]])("a whole table is read in a %i by %i picture", (width, height) => {
  const read = readTable(table(width, height, GAME), width, height);
  expect(names(read.hand)).toBe("2m 3m 4m 5m 6m 7m 6p 7p 8p 3s 4s 8s 8s");
  expect([names(read.winning), names(read.dora), names(read.ura), read.unread]).toEqual(["5s", "4p", "7s", 0]);
  expect(read.sides.map((side) => names(side.discards.map((d) => d.tile)))).toEqual(["3z 4p 9p", "9p 8s", "9s 2p 1p", "1z 1m 9m 6m"]);
  expect(read.sides[0].discards.map((d) => d.sideways)).toEqual([false, true, false]);
  expect(read.sides[2].calls).toMatchObject([{ meld: { type: "pon" }, from: 0 }]);
  const { change, message, replay } = interpretTable(read, 1);
  expect(change).toMatchObject({ win: "ron", riichi: "single", ippatsu: false, lastTile: false, seatWind: 1 });
  expect(replay).toMatchObject({ discarder: 1 });
  expect(message).toBe("");
});

test("discards in several rows keep their order for every player", () => {
  const rows = ["1m 2m 3m 4m 5m 6m", "7m 8m _9m 1p 2p 3p", "4p 5p"];
  const read = readTable(table(1080, 1920, { discards0: rows, discards1: rows, discards2: rows, discards3: rows }), 1080, 1920);
  for (const side of read.sides) {
    expect(names(side.discards.map((d) => d.tile))).toBe(rows.join(" ").replace("_", ""));
    expect(side.discards.findIndex((d) => d.sideways)).toBe(8);
  }
});

test("the turned tile says who each set came from, in stacked sets too", () => {
  const rows = ["_1m 2m 3m", "5z _5z 5z", "9p 9p 9p _9p"];
  for (const seat of [0, 1, 2, 3] as const) {
    const calls = readTable(table(1080, 1920, { [`called${seat}`]: rows }), 1080, 1920).sides[seat].calls;
    expect(calls.map((call) => [call.meld.type, (call.from! - seat + 4) % 4]).sort()).toEqual([["chi", 3], ["openKan", 1], ["pon", 2]]);
  }
});

test("a table that does not add up still gives the hand", () => {
  const { change, message, replay } = interpretTable(readTable(table(1080, 1920, { ...GAME, discards1: ["9p 8s 1z 1z 1z 1z"] }), 1080, 1920), 1);
  expect(replay).toBeUndefined();
  expect(message).toMatch(/don’t fit any order/);
  expect(change).toMatchObject({ riichi: "single" });
  expect(change.concealed).toHaveLength(14);
});

test("the outlines stay inside the picture and never overlap", () => {
  for (const [width, height] of [[1080, 1920], [1920, 1080], [1000, 1000], [2400, 1080]] as const) {
    const zones = tableZones(width, height);
    for (const a of zones) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height, a.name + a.seat).toBe(true);
      for (const b of zones) {
        if (a !== b) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
    }
  }
});

test("sections cover the photo, and every tile is whole in one of them", () => {
  for (const [width, height, tile] of [[2160, 3840, 115], [1080, 1920, 57], [4000, 3000, 30], [800, 600, 20]] as const) {
    const sections = sectionsOf(width, height, tile);
    for (let x = 0; x + tile <= width; x += 17) {
      for (let y = 0; y + tile * TALL <= height; y += 17) {
        if (!sections.some((s) => x >= s.x && y >= s.y && x + tile <= s.x + s.width && y + tile * TALL <= s.y + s.height)) {
          throw new Error(`A tile at ${x}, ${y} is cut in a ${width} by ${height} photo`);
        }
      }
    }
  }
});

test("a faint discard does not decide how the hand was won", () => {
  const found = table(1080, 1920, GAME), sure = wonAtTable(found, 1080, 1920, 1);
  expect(sure.replay).toBeDefined();
  const river = new Set(readTable(found, 1080, 1920).sides[1].discards.map(({ tile }) => tile)), last = found.findLast(({ guesses }) => river.has(guesses[0]!.tile))!;
  const { change, replay, riichi } = wonAtTable(found.map((tile) => (tile === last ? { ...tile, faint: true } : tile)), 1080, 1920, 1);
  expect([replay, change.win, change.riichi, riichi]).toEqual([undefined, undefined, "none", []]);
});

test("nor does a blank one in shadow, which could change who pays", () => {
  const six = ["1m 2m 3m 4m 5m 6m"], seven = (last: string) => [...six, last];
  const rows = { ...GAME, called0: [], called1: [], called2: [], called3: [], discards0: seven("9s"), discards1: seven("5z"), discards2: six, discards3: six };
  const found = table(1080, 1920, rows).map((tile): FoundTile => {
    const blank = tile.guesses[0]!.tile.kind === 31;
    return { ...tile, face: blank ? [0.55, 0.55, 0.55] : [0.8, 0.8, 0.8], ...(!blank && { edges: [1, 1] }), guesses: [{ ...tile.guesses[0]!, confidence: blank ? 0.55 : 0.95 }] };
  });
  expect([found, found.filter(({ edges }) => edges)].map((some) => wonAtTable(some, 1080, 1920, 0).replay?.discarder)).toEqual([2, 1]);
  const kept = withoutGhosts(found, 1080, 1920);
  expect(wonAtTable(kept, 1080, 1920, 0, leftOutOf(found, kept)).replay).toBeUndefined();
  // Even one that was hardly seen.
  const faint = found.map((tile) => (tile.edges ? tile : { ...tile, faint: true, face: [0.68, 0.68, 0.68] })), some = withoutGhosts(faint, 1080, 1920);
  expect(wonAtTable(some, 1080, 1920, 0, leftOutOf(faint, some)).replay).toBeUndefined();
});

test("a blank tile that was left out is an indicator only where those go", () => {
  const at = (x: number, y: number): FoundTile => ({ quad: [[x - 20, y - 27], [x + 20, y - 27], [x + 20, y + 27], [x - 20, y + 27]], guesses: [{ tile: { kind: 31, red: false }, confidence: 0.95 }] });
  const middle = (zones: readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly name: string }[], name: string) => {
    const zone = zones.find((one) => one.name === name)!;
    return at(zone.x + zone.width / 2, zone.y + zone.height / 2);
  };
  for (const [layout, zones, elsewhere] of [["table", tableZones(1080, 1920), "discards"], ["hand", zonesFor(1080, 1920), "hand"]] as const) {
    const [dora, ura, other] = [middle(zones, "dora"), middle(zones, "ura"), middle(zones, elsewhere)];
    expect(amongIndicators([dora, ura, other], 1080, 1920, layout, RIICHI)).toEqual([dora, ura]);
  }
});
