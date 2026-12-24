import { expect, test } from "vitest";
import { parseTiles, tileName } from "../score/tiles";
import type { Quad } from "./geometry";
import { sectionsOf } from "./recognize";
import type { FoundTile } from "./recognize";
import { interpretTable } from "./scan";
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
  expect(message).toBe("Check the hand and how it was won.");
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
