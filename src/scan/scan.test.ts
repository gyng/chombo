import { expect, test } from "vitest";
import { parseTiles, tileName } from "../score/tiles";
import { arrange } from "./arrange";
import { asQuad, overlap, squareToQuad, upright } from "./geometry";
import type { Point, Quad } from "./geometry";
import { decode } from "./recognize";
import type { FoundTile } from "./recognize";
import { judge } from "./recognize";
import { bonusesIn } from "./scan";
import { countTiles, readGuided, RIICHI, zonesFor } from "./guide";
import type { ZoneName } from "./guide";
import { interpret } from "./scan";

const W = 30, H = 40;

/** Lay tiles out from a corner. A tile after "_" is turned sideways. */
function row(text: string, x: number, y: number): FoundTile[] {
  return text.split(" ").map((name) => {
    const sideways = name.startsWith("_");
    const [w, h] = sideways ? [H, W] : [W, H];
    const top = y + H - h;
    const quad = upright([[x, top], [x + w, top], [x + w, top + h], [x, top + h]]);
    x += w + 1;
    return { quad, guesses: [{ tile: parseTiles(name.replace("_", ""))[0]!, confidence: 0.9 }] };
  });
}

function tilt(tiles: readonly FoundTile[], degrees: number): FoundTile[] {
  const a = (degrees * Math.PI) / 180;
  return tiles.map((tile) => ({
    ...tile,
    quad: upright(tile.quad.map(([x, y]): Point => [
      x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a),
    ]) as unknown as Quad),
  }));
}

const names = (tiles: readonly { kind: number; red: boolean }[]) => tiles.map(tileName).join(" ");
const HAND = "2m 3m 4m 3p 4p 0p 6p 7p 8p 3s 4s 8s 8s";

test.each([0, 8, -15, 30])("reads a closed hand with its winning tile apart, tilted %i°", (degrees) => {
  const result = arrange(tilt([...row(HAND, 0, 0), ...row("5s", 440, 0)], degrees));
  expect(names(result.concealed)).toBe(`${HAND} 5s`);
  expect(result).toMatchObject({ complete: true, winnerClear: true, melds: [] });
});

/** Corners found in public/examples/tricky.jpg, where the low angle makes tiles look wider than they are tall. */
const LOW_ANGLE: readonly (readonly [string, readonly (readonly number[])[]])[] = [
  ["4m", [[751, 506], [792, 426], [880, 439], [843, 520]]],
  ["5m", [[849, 523], [881, 444], [970, 460], [942, 539]]],
  ["3m", [[657, 488], [695, 407], [785, 419], [750, 500]]],
  ["2s", [[1168, 586], [1184, 503], [1275, 519], [1263, 602]]],
  ["6p", [[429, 362], [513, 371], [467, 444], [380, 434]]],
  ["7p", [[522, 373], [605, 392], [556, 463], [472, 442]]],
  ["6s", [[1466, 655], [1469, 562], [1592, 590], [1593, 683]]],
  ["2s", [[1283, 621], [1288, 530], [1383, 546], [1380, 638]]],
  ["7s", [[948, 548], [966, 464], [1070, 485], [1056, 569]]],
  ["8s", [[1049, 575], [1068, 493], [1173, 510], [1158, 593]]],
  ["8p", [[559, 477], [600, 402], [686, 409], [648, 484]]],
  ["2p", [[188, 314], [261, 326], [209, 389], [135, 376]]],
  ["4p", [[344, 345], [424, 363], [374, 435], [292, 417]]],
  ["3p", [[276, 322], [332, 347], [288, 413], [232, 388]]],
];

test("reads a hand photographed from a low angle", () => {
  const found = LOW_ANGLE.map(([name, quad]) => ({ quad: quad as unknown as Quad, guesses: [{ tile: parseTiles(name)[0]!, confidence: 0.95 }] }));
  const result = arrange(found);
  expect(names(result.concealed)).toBe("2p 3p 4p 6p 7p 8p 3m 4m 5m 7s 8s 2s 2s 6s");
  expect(result).toMatchObject({ complete: true, winnerClear: true });
});

test("a small gap still marks the winning tile when each box is slightly off", () => {
  const shaky = [...row(HAND, 0, 0), ...row("5s", 13 * 31 + 13, 0)].map((tile, i) => ({
    ...tile, quad: tilt([tile], [2, -3, 1, 3, -2][i % 5]!)[0]!.quad.map(([x, y], _, q) => {
      // Turn about its own center, not the corner of the photo.
      const mid = (points: readonly Point[], at: 0 | 1) => points.reduce((sum, p) => sum + p[at], 0) / 4;
      return [x + mid(tile.quad, 0) - mid(q, 0), y + mid(tile.quad, 1) - mid(q, 1)] as Point;
    }) as unknown as Quad,
  }));
  expect(arrange(shaky)).toMatchObject({ complete: true, winnerClear: true });
});

test("a row of fourteen is a hand, but the winning tile is not known", () => {
  expect(arrange(row(`${HAND} 5s`, 0, 0))).toMatchObject({ complete: true, winnerClear: false });
});

test("called sets are separated from discards and dora", () => {
  const result = arrange([
    ...row("2m 3m 4m 6p 7p 8p 8s", 0, 0), ...row("8s", 240, 0),
    ...row("_7z 7z 7z", 0, 60), ...row("3s _4s 5s", 130, 60),
    ...row("1m 9p 2z 4z 6s", 0, 200), ...row("5p", 400, -200),
  ]);
  expect(result.complete).toBe(true);
  expect(names(result.concealed)).toBe("2m 3m 4m 6p 7p 8p 8s 8s");
  expect(result.melds.map((m) => `${m.type} ${names(m.tiles)}`).sort()).toEqual(["chi 3s 4s 5s", "pon 7z 7z 7z"]);
});

test("two faces between face-down tiles are a closed kan", () => {
  const result = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 330, 0), ...row("1z 1z", 500, 0)]);
  expect(result.melds).toMatchObject([{ type: "closedKan" }]);
  expect(result.complete).toBe(true);
});

test("a partial hand is reported as incomplete", () => {
  expect(arrange(row("2m 3m 4m 3p", 0, 0)).complete).toBe(false);
  expect(arrange([]).complete).toBe(false);
});

test("quads measure overlap, reject crossed corners and map their corners exactly", () => {
  const a: Quad = [[0, 0], [10, 0], [10, 10], [0, 10]];
  expect(overlap(a, a)).toBeCloseTo(1);
  expect(overlap(a, [[5, 0], [15, 0], [15, 10], [5, 10]])).toBeCloseTo(0.5);
  expect(overlap(a, [[20, 0], [30, 0], [30, 10], [20, 10]])).toBe(0);
  expect(asQuad([[0, 0], [10, 0], [4, 3], [0, 10]])).toBe(null);
  const q: Quad = [[3, 1], [20, 4], [18, 30], [1, 25]];
  const [m0, m1, m2, m3, m4, m5, g, h] = squareToQuad(q) as number[];
  ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).forEach(([u, v], i) => {
    const w = g! * u + h! * v + 1;
    expect((m0! * u + m1! * v + m2!) / w).toBeCloseTo(q[i]![0]);
    expect((m3! * u + m4! * v + m5!) / w).toBeCloseTo(q[i]![1]);
  });
});

test("decoding keeps one box per tile", () => {
  const w = 16, h = 16, out = new Float32Array(9 * w * h).fill(-8);
  for (const [x, y, score] of [[5, 5, 3], [6, 5, 2], [8, 5, 1]] as const) {
    out[y * w + x] = score;
    [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5].forEach((v, i) => (out[(i + 1) * w * h + y * w + x] = v));
  }
  // The second is beside a stronger peak, and the third overlaps the first.
  expect(decode(out, w, h)).toEqual([[[6, 6], [38, 6], [38, 38], [6, 38]]]);
});

test("one short row left over is read as dora indicators, and always asks", () => {
  const { change, reads } = interpret([...row(HAND, 0, 0), ...row("5s", 440, 0), ...row("4p 1z", 100, -300)], "hand");
  expect(names(change.concealed!)).toBe(`${HAND} 5s`);
  expect(names(change.dora!)).toBe("4p 1z");
  expect(change.dora!.every((tile) => reads.get(tile)!.guesses[0]!.confidence <= 0.5)).toBe(true);
});

test("a hand photo without indicators leaves the dora already entered alone", () => {
  expect(interpret([...row(HAND, 0, 0), ...row("5s", 440, 0)], "hand").change).not.toHaveProperty("dora");
});

test("a dora photo fills in only the indicators, left to right", () => {
  const { change } = interpret([...row("5p", 100, 0), ...row("2z", 0, 0)], "dora");
  expect(Object.keys(change)).toEqual(["dora"]);
  expect(names(change.dora!)).toBe("2z 5p");
  expect(interpret(row("1m 2m 3m 4m 5m 6m", 0, 0), "ura").change).toEqual({});
});

/** Put rows of tiles into the outlines, sized to fit them. */
function inZones(width: number, height: number, rows: Partial<Record<ZoneName, string>>, deal = RIICHI): FoundTile[] {
  const zones = zonesFor(width, height, deal);
  const size = (zones[0]!.height / 1.9) * 0.97;
  return zones.flatMap((zone) =>
    rows[zone.name] === undefined ? [] : row(rows[zone.name]!, 0, 0).map((tile) => ({
      ...tile,
      quad: tile.quad.map(([x, y]) => [zone.x + 4 + (x * size) / 31, zone.y + size * 0.3 + (y * size) / 31]) as unknown as Quad,
    })),
  );
}

test.each([[1080, 1920], [1920, 1080], [3000, 4000]])("each outline fills in its own part, in a %i by %i picture", (width, height) => {
  const { change, message } = readGuided(
    inZones(width, height, { dora: "4p 1z", ura: "9s", hand: "2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", winning: "5s", called: "_7z 7z 7z" }).concat(
      // A stray tile in the corner is not part of anything.
      row("1m", 0, 0),
    ),
    width, height,
  );
  expect(names(change.concealed!)).toBe("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s 5s");
  expect(change.melds!.map((m) => `${m.type} ${names(m.tiles)}`)).toEqual(["pon 7z 7z 7z"]);
  expect([names(change.dora!), names(change.ura!), change.riichi]).toEqual(["4p 1z", "9s", "single"]);
  expect(message).toBe("Check the hand, then set how it was won.");
});

test("the outlines stay inside the picture and never touch", () => {
  for (const [width, height] of [[1080, 1920], [1920, 1080], [1000, 1000], [4000, 3000], [2400, 1080]] as const) {
    for (const deal of [RIICHI, { sets: 4, dora: false }, { sets: 5, dora: false }]) {
    const zones = zonesFor(width, height, deal);
    for (const a of zones) {
      expect(a.x >= 0 && a.y >= a.height * 0.5 && a.x + a.width <= width && a.y + a.height <= height).toBe(true);
      for (const b of zones) {
        if (a !== b) expect(a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y).toBe(true);
      }
    }
    }
  }
});

test("a guided photo says what is missing", () => {
  const read = (rows: Partial<Record<ZoneName, string>>) => readGuided(inZones(1080, 1920, rows), 1080, 1920).message;
  expect(read({ dora: "1m" })).toMatch(/No hand found/);
  expect(read({ hand: HAND.slice(0, -3), winning: "8s" })).toMatch(/1 tile short/);
  expect(read({ hand: HAND })).toMatch(/1 tile short/);
  expect(read({ hand: "2m 3m 4m 6p 7p 8p 8s", winning: "8s", called: "1m 5p 7z" })).toMatch(/called set could not be read/);
});

test("sixteen-tile hands have no dora, and take seventeen tiles", () => {
  const deal = { sets: 5, dora: false };
  const tiles = inZones(1920, 1080, { hand: `1m 1m 1m ${HAND}`, winning: "5s" }, deal);
  expect(zonesFor(1920, 1080, deal).map(({ name }) => name)).toEqual(["hand", "winning", "called"]);
  const { change, message } = readGuided(tiles, 1920, 1080, deal);
  expect(change.concealed).toHaveLength(17);
  expect(message).toBe("Check the hand, then set how it was won.");
  expect(countTiles(tiles.map(({ quad }) => quad), 1920, 1080, deal)).toMatchObject({ complete: true, message: "Full hand. Hold still." });
  // From an ordinary photo, tiles set apart are not dora either.
  const loose = interpret([...row(`1m 1m 1m ${HAND}`, 0, 0), ...row("5s", 540, 0), ...row("4p 1z", 100, -300)], "hand", deal);
  expect(loose.change.concealed).toHaveLength(17);
  expect(loose.change).not.toHaveProperty("dora");
});

test("flowers and animals are told apart from the hand", () => {
  const likely = (values: Record<number, number>) => Array.from({ length: 51 }, (_, i) => values[i] ?? 0);
  const nothing = likely({ 37: 0.9 });
  expect(judge(nothing, likely({ 41: 0.95 }))?.bonus).toEqual({ type: "flower", index: 4, confidence: 0.95 });
  expect(judge(nothing, likely({ 46: 0.9 }))?.bonus).toMatchObject({ type: "animal", index: 1 });
  expect(judge(nothing, likely({ 49: 0.9 }))?.bonus?.type).toBe("joker");
  // Certainly a flower, whichever it is.
  expect(judge(nothing, likely({ 41: 0.35, 42: 0.3 }))?.bonus).toMatchObject({ index: 4, confidence: 0.35 });
  expect(judge(nothing, likely({ 50: 0.9 }))).toBeNull();
  expect(judge(nothing)).toBeNull();
  // The first reader knows a tile of the hand when it sees one.
  expect(judge(likely({ 18: 0.95 }), likely({ 41: 0.9 }))).toMatchObject({ guesses: { 0: { tile: { kind: 18 } } } });
  expect(judge(likely({ 18: 0.95 }), likely({ 41: 0.9 }))?.bonus).toBeUndefined();

  const deal = { sets: 4, dora: false, bonus: "flowers and animals" } as const;
  const tiles = (...all: number[]) => all.map((at) => ({ quad: [[0, 0], [1, 0], [1, 1], [0, 1]] as const, ...judge(nothing, likely({ [at]: 0.95 }))! }));
  expect(bonusesIn(tiles(43, 37, 45), deal)).toEqual({ change: { flowers: [0, 6], animals: [0] }, message: " Filled in the flowers and animals too.", unsure: { flowers: [], animals: [] } });
  expect(bonusesIn(tiles(43, 45), { ...deal, bonus: "flowers" }).change).toEqual({ flowers: [6] });
  expect(bonusesIn(tiles(43, 43), deal)).toMatchObject({ message: expect.stringContaining("check them"), unsure: { flowers: [6, 6] } });
  expect(zonesFor(1920, 1080, deal).map(({ name }) => name)).toEqual(["flowers", "hand", "winning", "called"]);
});

test("something that looks like a joker may be an animal, where there are animals", () => {
  const quad = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
  const joker = { quad, guesses: [], bonus: { type: "joker", index: 0, confidence: 0.9 } } as const;
  const deal = { sets: 4, dora: false };
  expect(bonusesIn([joker], { ...deal, bonus: "flowers and animals" }).message).toMatch(/If they are animals/);
  expect(bonusesIn([joker], { ...deal, bonus: "flowers" }).message).toMatch(/^ Jokers/);
});

test("a missed tile leaves a hole, not half a hand", () => {
  // The 4s is missing at 300, and the winning tile stands apart.
  const { concealed, winnerClear, complete } = arrange([...row("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s", 0, 0), ...row("8s 8s", 330, 0), ...row("5s", 405, 0)]);
  expect(concealed.map(tileName).join(" ")).toBe("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s 8s 8s 5s");
  expect([winnerClear, complete]).toEqual([true, false]);
});

test("one tile too many is not taken as a full hand with a spare", () => {
  const { change } = interpret([...row(`2m ${HAND}`, 0, 0), ...row("5s", 452, 0)], "hand");
  expect(change.concealed).toHaveLength(15);
  expect(change.winning).toBe(14);
  expect(change).not.toHaveProperty("dora");
});
