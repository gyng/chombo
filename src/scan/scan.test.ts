import { expect, test } from "vitest";
import { parseTiles, tileName } from "../score/tiles";
import { arrange } from "./arrange";
import { asQuad, overlap, squareToQuad, upright } from "./geometry";
import type { Point, Quad } from "./geometry";
import { decode } from "./recognize";
import type { FoundTile } from "./recognize";
import { judge } from "./recognize";
import { isWinning } from "../score/readings";
import { mendLoose } from "./mend";
import { bonusesIn } from "./scan";
import { countTiles, liveArea, looseHand, readGuided, RIICHI, zonesFor } from "./guide";
import type { ZoneName } from "./guide";
import { interpret, withMissing } from "./scan";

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
  expect(message).toBe("");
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
  expect(message).toBe("");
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

test("gaps, two rows and a winning tile on any side still make one hand", () => {
  const whole = (found: FoundTile[]) => {
    const { concealed, melds, complete } = arrange(found);
    return [concealed.map(tileName).sort().join(" "), concealed.length > 0 && tileName(concealed.at(-1)!), melds.length, complete];
  };
  const want = [`${HAND} 5s`.split(" ").sort().join(" "), "5s", 0, true];
  // In whole sets, with room between them, as people sort their tiles.
  expect(whole([...row("2m 3m 4m", 0, 0), ...row("3p 4p 0p", 115, 0), ...row("6p 7p 8p", 230, 0), ...row("3s 4s 8s 8s", 345, 0), ...row("5s", 510, 0)])).toEqual(want);
  expect(whole([...row("2m 3m 4m 3p 4p 0p", 0, 0), ...row("6p 7p 8p 3s 4s 8s 8s", 5, 46), ...row("5s", 260, 46)])).toEqual(want);
  expect(whole([...row(HAND, 0, 0), ...row("5s", 200, -46)])).toEqual(want);
  expect(whole([...row(HAND, 0, 0), ...row("5s", -60, 0)])).toEqual(want);
  expect(whole([...row(HAND, 0, 0), ...row("_5s", 430, 0)])).toEqual(want);
});

test("a loose tile lying askew is not a dora indicator", () => {
  const hand = [...row(HAND, 0, 0), ...row("5s", 440, 0)];
  const [loose] = tilt(row("9p", 0, 0), 35);
  const far = { ...loose!, quad: loose!.quad.map(([x, y]): Point => [x + 200, y - 160]) as unknown as Quad };
  expect(arrange([...hand, far]).dora).toEqual([]);
  expect(names(arrange([...hand, ...row("9p", 200, -160)]).dora)).toBe("9p");
});

/** Reads one tile wrongly, with the right one as its next guess. */
const misread = (found: FoundTile[], at: number, as: string, confidence: number): FoundTile[] => found.map((tile, i) => i !== at ? tile
  : { ...tile, guesses: [{ tile: parseTiles(as)[0]!, confidence }, { tile: tile.guesses[0]!.tile, confidence: 0.1 }] });

test("a doubted tile gives way to the guess that makes the hand add up, and still asks", () => {
  const hand = [...row(HAND, 0, 0), ...row("5s", 440, 0)];
  const mended = mendLoose(misread(hand, 1, "6m", 0.75), RIICHI);
  expect(mended[1]!.guesses.map(({ tile }) => tileName(tile))).toEqual(["3m", "6m"]);
  expect(mended[1]!.guesses[0]!.confidence).toBeLessThan(0.8);
  // One it was sure of is never changed, nor is a hand that already adds up.
  const sure = misread(hand, 1, "6m", 0.95);
  expect(mendLoose(sure, RIICHI)).toBe(sure);
  expect(mendLoose(hand, RIICHI)).toBe(hand);
  const called = [...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 330, 0), ...row("_7z 7z 7z", 100, 90)];
  expect(arrange(mendLoose(misread(called, 12, "5m", 0.3), RIICHI))).toMatchObject({ complete: true, melds: [{ type: "pon" }] });
});

test("tiles that miss the outlines are still counted and read", () => {
  const lined = inZones(1080, 1920, { dora: "4p", hand: "2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", winning: "5s", called: "7z _7z 7z" });
  const tile = zonesFor(1080, 1920)[0]!.height / 1.9;
  const moved = lined.map((one) => ({ ...one, quad: one.quad.map(([x, y]): Point => [x, y + tile * 2]) as unknown as Quad }));
  expect(countTiles(moved.map(({ quad }) => quad), 1080, 1920)).toMatchObject({ complete: true, tiles: { dora: 1, hand: 10, winning: 1, called: 3 } });
  const { change, winnerClear } = readGuided(moved, 1080, 1920);
  expect([names(change.concealed!), names(change.dora!), change.melds!.length, winnerClear]).toEqual(["2m 3m 4m 6p 7p 8p 3s 4s 8s 8s 5s", "4p", 1, true]);
});

test("a tile is never used twice, however crooked", () => {
  const found = [...row("1m 2m 3m 4m 5m 6m", 0, 0), ...row("7m 8m 9m 1p 2p 3p", 0, 38), ...row("5s", 200, 19)];
  const { concealed, dora, melds } = arrange(found), all = [...concealed, ...dora, ...melds.flatMap(({ tiles }) => tiles)];
  expect(new Set(all).size).toBe(all.length);
});

test("with two tiles that could have won, it asks", () => {
  const found = [...row(HAND, 0, 0), ...row("2s", 150, -50), ...row("5s", 150, 50)];
  const { winnerClear, guessed, concealed } = arrange(found);
  expect(winnerClear).toBe(false);
  expect(guessed).toContain(concealed.at(-1));
});

test("an indicator in its own outline never becomes the winning tile", () => {
  const { change, winnerClear, message } = readGuided(inZones(1920, 1080, { hand: HAND, dora: "5s" }), 1920, 1080);
  expect([names(change.concealed!), names(change.dora!), winnerClear]).toEqual([HAND, "5s", false]);
  expect(message).toMatch(/1 tile short/);
});

test("off the outlines, the ura dora and riichi are still read", () => {
  const lined = inZones(1080, 1920, { dora: "4p", ura: "9p", hand: HAND, winning: "5s" }), tile = zonesFor(1080, 1920)[0]!.height / 1.9;
  const moved = lined.map((one) => ({ ...one, quad: one.quad.map(([x, y]): Point => [x, y + tile * 2]) as unknown as Quad }));
  expect(countTiles(moved.map(({ quad }) => quad), 1080, 1920).complete).toBe(true);
  expect(readGuided(moved, 1080, 1920).change).toMatchObject({ riichi: "single", ura: [{ kind: 17 }], dora: [{ kind: 12 }] });
});

test("mending a hand leaves indicators alone and never makes a fifth tile", () => {
  const hand = misread([...row(HAND, 0, 0), ...row("5s", 440, 0), ...row("1z 1z 2z", 100, -200)], 1, "6m", 0.75);
  hand[16] = { ...hand[16]!, guesses: [{ tile: parseTiles("2z")[0]!, confidence: 0.6 }, { tile: parseTiles("1z")[0]!, confidence: 0.3 }] };
  const mended = mendLoose(hand, RIICHI).map(({ guesses }) => tileName(guesses[0]!.tile));
  expect([mended[1], mended[16]]).toEqual(["3m", "2z"]);
  const fifth = [...row("2m 3m 4m 6p 7p 8p 3s 4s 5s 7z", 0, 0), ...row("6z", 330, 0), ...row("7z _7z 7z", 100, 90)];
  fifth[10] = { ...fifth[10]!, guesses: [{ tile: parseTiles("6z")[0]!, confidence: 0.6 }, { tile: parseTiles("7z")[0]!, confidence: 0.3 }] };
  expect(mendLoose(fifth, RIICHI)).toBe(fifth);
});

test("a waiting hand is read as it lies", () => {
  const found = [...row(HAND, 0, 0), ...row("6s", 200, -46)];
  expect(names(interpret(found, "hand", RIICHI, true).change.concealed!)).toBe(HAND);
});

test("moving the outlines never makes up a winner or ura dora", () => {
  const zones = zonesFor(1080, 1920), wide = zones[0]!.height / 1.9;
  const line = (name: ZoneName, text: string, from: number, step = 1) => {
    const zone = zones.find((one) => one.name === name)!;
    return text.split(" ").map((tile, i): FoundTile => {
      const x = zone.x + (from + i * step) * wide, y = zone.y + zone.height / 2, w = wide * 0.45, h = wide * 0.62;
      return { quad: [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], guesses: [{ tile: parseTiles(tile)[0]!, confidence: 0.99 }] };
    });
  };
  const whole = "2m 3m 4m 3s 4s 5s 6s 7s 8p 3p 4p 5p 8s 8s", found = [...line("hand", whole, 0.5), ...line("dora", "4p 9p", 6.25)];
  expect(countTiles(found.map(({ quad }) => quad), 1080, 1920).complete).toBe(false);
  const { change, winnerClear } = readGuided(found, 1080, 1920);
  expect([winnerClear, change.winning, change.riichi, names(change.dora!)]).toEqual([false, null, undefined, "4p 9p"]);
  // Nor does it forget them when only the winner is unknown.
  const tight = readGuided([...line("hand", whole.replace("8p", "8s"), 0.45, 0.9), ...line("dora", "4p", 1), ...line("ura", "9p", 1)], 1080, 1920);
  expect(tight.change).toMatchObject({ riichi: "single", dora: [{ kind: 12 }], ura: [{ kind: 17 }] });
});

test("called sets in a longer row than the hand are still called", () => {
  const { melds, concealed, complete } = arrange([...row("2m 3m 4m 8s", 0, 0), ...row("8s", 150, 0), ...row("_1z 1z 1z _2z 2z 2z _7z 7z 7z", 0, 46)]);
  expect([complete, melds.length, names(concealed)]).toEqual([true, 3, "2m 3m 4m 8s 8s"]);
});

test("an indicator beside its outline is kept, as a guess", () => {
  const found = inZones(1920, 1080, { hand: `${HAND} 5s` }), tile = 60;
  const at = zonesFor(1920, 1080).find(({ name }) => name === "hand")!, x = at.x + at.width / 2, y = at.y - tile * 0.9;
  const stray: FoundTile = { quad: [[x, y - 40], [x + tile, y - 40], [x + tile, y + 40], [x, y + 40]], guesses: [{ tile: parseTiles("4p")[0]!, confidence: 0.99 }] };
  const { change, guessed } = readGuided([...found, stray], 1920, 1080);
  if (change.dora) expect(guessed).toContain(change.dora[0]);
  expect(names(change.dora ?? [])).toBe("4p");
});

test("indicators are not taken for a called set", () => {
  const { change, message } = readGuided(inZones(1920, 1080, { hand: "2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", winning: "5s", dora: "1p 2p 3p" }), 1920, 1080);
  expect([change.melds, names(change.dora!)]).toEqual([[], "1p 2p 3p"]);
  expect(message).toMatch(/3 tiles short/);
});

test("a hand is only mended into one the rules allow", () => {
  const pairs = [...row("1m 1m 4m 4m 7m 7m 1p 1p 4p 4p 7p 7p 1z", 0, 0), ...row("2z", 440, 0)];
  pairs[13] = { ...pairs[13]!, guesses: [{ tile: parseTiles("2z")[0]!, confidence: 0.65 }, { tile: parseTiles("1z")[0]!, confidence: 0.25 }] };
  expect(tileName(mendLoose(pairs, RIICHI)[13]!.guesses[0]!.tile)).toBe("1z");
  expect(mendLoose(pairs, { sets: 4, sevenPairs: "never" })).toBe(pairs);
  const four = parseTiles("1111m2255p3344s77z");
  expect([isWinning(four, [], RIICHI), isWinning(four, [], { sets: 4, sevenPairs: "any" })]).toEqual([false, true]);
});

test("mending counts the indicators, and leaves real called sets alone", () => {
  const swap = (found: FoundTile[], at: number, ...guesses: [string, number][]) => {
    found[at] = { ...found[at]!, guesses: guesses.map(([name, confidence]) => ({ tile: parseTiles(name)[0]!, confidence })) };
  };
  const names = (found: readonly FoundTile[]) => found.map(({ guesses }) => tileName(guesses[0]!.tile));
  const fifth = [...row("1m 1m 1m 6m 2m 3m 3p 4p 5p 6s 7s 8s 7z", 0, 0), ...row("7z", 440, 0), ...row("1m", 100, -200)];
  swap(fifth, 3, ["6m", 0.6], ["1m", 0.3], ["4m", 0.1]);
  expect(names(mendLoose(fifth, RIICHI))[3]).toBe("4m");
  const pon = [...row("2m 6m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 330, 0), ...row("1z 1z 1z", 0, 180), ...row("2z 2z 3z", 0, -100)];
  swap(pon, 1, ["6m", 0.6], ["3m", 0.3]);
  swap(pon, 16, ["3z", 0.6], ["2z", 0.3]);
  const mended = mendLoose(pon, RIICHI);
  expect([names(mended)[1], names(mended)[16]]).toEqual(["3m", "3z"]);
  expect(arrange(mended).melds).toMatchObject([{ type: "pon", tiles: [{ kind: 27 }, { kind: 27 }, { kind: 27 }] }]);
});

test("a set right beside the hand is used before one further off", () => {
  const { complete, melds, winnerClear } = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 150, -50), ...row("_7z 7z 7z", 330, 0), ...row("_1p 2p 3p", 0, 50)]);
  expect([complete, melds[0]?.type, winnerClear]).toEqual([true, "pon", true]);
});

test("a long row of blanks does not take long either", () => {
  const began = performance.now();
  arrange(row([...Array.from({ length: 34 }, () => "5z"), "1z"].join(" "), 0, 0));
  expect(performance.now() - began).toBeLessThan(200);
});

test("an indicator in its outline is safe with three called sets too", () => {
  const { change, winnerClear } = readGuided(inZones(1920, 1080, { hand: "2m 3m 4m 8s", called: "_1z 1z 1z _2z 2z 2z _7z 7z 7z", dora: "8s" }), 1920, 1080);
  expect([names(change.dora!), names(change.concealed!), winnerClear]).toEqual(["8s", "2m 3m 4m 8s", false]);
});

test("moving the outlines never splits a row of indicators", () => {
  const zones = zonesFor(1080, 1920), wide = zones[0]!.height / 1.9;
  const line = (name: ZoneName, text: string, from: number) => {
    const zone = zones.find((one) => one.name === name)!;
    return text.split(" ").map((tile, i): FoundTile => {
      const x = zone.x + (from + i) * wide, y = zone.y + zone.height / 2 + wide * 2, w = wide * 0.45, h = wide * 0.62;
      return { quad: [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], guesses: [{ tile: parseTiles(tile)[0]!, confidence: 0.99 }] };
    });
  };
  for (const dora of [line("dora", "4p 9p", 6.65), [...line("dora", "4p", 6.35), ...line("dora", "9p", 7.65)]]) {
    const { change } = readGuided([...line("hand", HAND, 0.5), ...line("hand", "5s", 13.85), ...dora], 1080, 1920);
    expect([change.riichi, change.ura]).toEqual([undefined, undefined]);
  }
});

test("called sets that touch the hand are told apart", () => {
  const { melds, concealed, winnerClear } = arrange([...row("2m 3m 4m 8s _1z 1z 1z _2z 2z 2z _7z 7z 7z", 0, 0), ...row("8s", 150, -50)]);
  expect([melds.map(({ type }) => type), names(concealed), winnerClear]).toEqual([["pon", "pon", "pon"], "2m 3m 4m 8s 8s", true]);
  const middle = arrange([...row("2m 3m 4m 8s 1z _1z 1z", 0, 0), ...row("8s", 150, -50), ...row("2z _2z 2z 7z 7z _7z", 0, 100)]);
  expect(middle.melds.map(({ type }) => type)).toEqual(["pon", "pon", "pon"]);
});

test("a sideways winning tile that touches the hand can still win", () => {
  const { concealed, melds, guessed } = arrange([...row("2m 3m 4m 3p 4p 4p 4p 5p 6p 7p 8p 3s 4s", 0, 0), ...row("_5s", 411, 0)]);
  expect([names(concealed).split(" ").at(-1), concealed.length, melds]).toEqual(["5s", 14, []]);
  // It could have been a called set too, so it asks.
  expect(guessed).toContain(concealed.at(-1));
});

test("an open kan that touches the hand is whole", () => {
  const { concealed, melds, winnerClear } = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s 7z _7z 7z 7z", 0, 0), ...row("5s", 150, -50)]);
  expect([names(concealed), melds.map(({ type }) => type), winnerClear]).toEqual(["2m 3m 4m 6p 7p 8p 3s 4s 8s 8s 5s", ["openKan"], true]);
});

test("a faint tile is always asked about", () => {
  const found = [...row("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s 4s 5s 5z", 0, 0), ...row("5z", 420, 0).map((tile) => ({ ...tile, faint: true }))];
  const { change, reads } = interpret(found, "hand");
  expect(reads.get(change.concealed!.at(-1)!)!.guesses[0]!.confidence).toBeLessThanOrEqual(0.5);
  expect(reads.get(change.concealed![0]!)!.guesses[0]!.confidence).toBe(0.9);
});

test("nor does moving the outlines make up a winner when the camera is close", () => {
  const zones = zonesFor(1080, 1920), wide = zones[0]!.height / 1.9;
  const line = (name: ZoneName, text: string, from: number) => {
    const zone = zones.find((one) => one.name === name)!;
    return text.split(" ").map((tile, i): FoundTile => {
      const x = zone.x + (from + i * 1.25) * wide, y = zone.y + zone.height / 2, w = wide * 0.62, h = wide * 0.8;
      return { quad: [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], guesses: [{ tile: parseTiles(tile)[0]!, confidence: 0.99 }] };
    });
  };
  const found = [...line("hand", "2m 2m 2m 5p 5p 6p 7p 8p 7s 7s 7s", 1), ...line("called", "7z 7z 7z", 2), ...line("dora", "9p", 2)];
  expect(countTiles(found.map(({ quad }) => quad), 1080, 1920).complete).toBe(false);
  expect(readGuided(found, 1080, 1920).winnerClear).toBe(false);
});

test("a sideways winner that makes the pair is no closed kan", () => {
  const { concealed, dora } = arrange([...row("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s 4s 5s 8s", 0, 0), ...row("_8s", 411, 0), ...row("1z 2z", 100, -160)]);
  expect([concealed.length, names(concealed).split(" ").at(-1), names(dora)]).toEqual([14, "8s", "1z 2z"]);
});

test("mending never adds a second red five", () => {
  const hand = [...row("2m 3m 4m 3p 4p 0p 6p 7p 8p 6s 7s 8s 5p", 0, 0), ...row("9p", 440, 0)];
  hand[13] = { ...hand[13]!, guesses: ([["9p", 0.6], ["0p", 0.3], ["5p", 0.1]] as const).map(([name, confidence]) => ({ tile: parseTiles(name)[0]!, confidence })) };
  expect(tileName(mendLoose(hand, RIICHI)[13]!.guesses[0]!.tile)).toBe("5p");
});

test("a tile under Win is never swapped for a stray one", () => {
  const zones = zonesFor(1080, 1920), wide = zones[0]!.height / 1.9;
  const at = (text: string, x: number, y: number): FoundTile => ({
    quad: [[x - wide * 0.45, y - wide * 0.62], [x + wide * 0.45, y - wide * 0.62], [x + wide * 0.45, y + wide * 0.62], [x - wide * 0.45, y + wide * 0.62]],
    guesses: [{ tile: parseTiles(text)[0]!, confidence: 0.95 }],
  });
  const hand = zones.find(({ name }) => name === "hand")!, y = hand.y + hand.height / 2;
  const found = [
    ...HAND.split(" ").map((text, i) => at(text, hand.x + (0.5 + i) * wide, y)), at("6s", hand.x + 15.15 * wide, y), at("2s", hand.x + 6 * wide, y - 2.1 * wide),
  ];
  const { change } = readGuided(found, 1080, 1920);
  expect(names(change.concealed!).split(" ").at(-1)).toBe("6s");
  // Nor does one by the hand become ura dora, and riichi with it.
  const sure = [...found.slice(0, 13), at("5s", hand.x + 15.15 * wide, y), at("7s", hand.x + 10 * wide, y - 1.5 * wide)];
  expect(readGuided(sure, 1080, 1920).change.riichi).toBeUndefined();
  const above = [...found.slice(0, 13), at("5s", hand.x + 15.15 * wide, y), at("7s", hand.x + 15.15 * wide, y - 1.5 * wide)];
  expect(readGuided(above, 1080, 1920).change.riichi).toBeUndefined();
  // An ura indicator does not win in place of a tile that was missed.
  const dora = zones.find(({ name }) => name === "dora")!, ura = zones.find(({ name }) => name === "ura")!;
  const missed = [...found.slice(0, 13), at("9p", dora.x + 2 * wide, dora.y + dora.height / 2), at("5s", ura.x + ura.width - wide, ura.y + ura.height * 0.9)];
  expect(names(readGuided(missed, 1080, 1920).change.concealed!)).toBe(HAND);
  // One more in the hand's own outline is no reason either.
  const low = readGuided([...found.slice(0, -1), at("2s", hand.x + 6 * wide, y + 1.5 * wide)], 1080, 1920);
  expect(low.winnerClear && names(low.change.concealed!).endsWith("2s")).toBe(false);
});

test("a gap that a missed tile would leave is not taken for a closed kan", () => {
  // Without its 5s. The pair after the gap belongs to the hand.
  const { complete, melds } = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s", 0, 0), ...row("8s 8s", 279, 0), ...row("9m", 390, 0)]);
  expect([complete, melds]).toEqual([false, []]);
});

test("a better placed tile that may be misread makes the winner a question", () => {
  for (const [x, up] of [[440, -90], [460, -50]] as const) {
    const found = [...row(HAND, 0, 0), ...row("6s", x, 0), ...row("2s", 150, up)];
    found[13] = { ...tilt([found[13]!], 0)[0]!, guesses: ([["6s", 0.65], ["5s", 0.3]] as const).map(([name, confidence]) => ({ tile: parseTiles(name)[0]!, confidence })) };
    const { winnerClear, concealed } = arrange(found);
    expect(winnerClear && names(concealed).endsWith("2s")).toBe(false);
  }
});

test("a short second row is asked about if it is taken for a called set", () => {
  const { concealed, melds, guessed } = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("3p 4p 5p", 0, 46), ...row("5s", 330, 0)]);
  expect(melds.length === 0 ? concealed.length : guessed.length).toBeGreaterThanOrEqual(melds.length === 0 ? 14 : 3);
});

test("when two ways to move the outlines disagree, it asks", () => {
  const zones = zonesFor(1080, 1920), wide = zones[0]!.height / 1.9, hand = zones.find(({ name }) => name === "hand")!, y = hand.y + hand.height / 2;
  const at = (text: string, x: number, down: number): FoundTile => ({
    quad: upright([[-0.45, -0.62], [0.45, -0.62], [0.45, 0.62], [-0.45, 0.62]].map(([u, v]): Point => [hand.x + (x + u!) * wide, y + (down + v!) * wide]) as unknown as Quad),
    guesses: [{ tile: parseTiles(text)[0]!, confidence: 0.95 }],
  });
  const line = (text: string, down: number) => text.split(" ").map((one, i) => at(one, 0.5 + i, down));
  const { change, guessed } = readGuided([...line("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0), ...line("3p 4p 5p", 1.9), at("5s", 15.15, 0)], 1080, 1920);
  expect(change.melds!.length === 0 || guessed.length >= 3).toBe(true);
});

test("indicators in their outlines stay when the hand is not in its own", () => {
  const zones = zonesFor(1080, 1920), wide = zones[0]!.height / 1.9, hand = zones.find(({ name }) => name === "hand")!, y = hand.y + hand.height / 2;
  const at = (text: string, x: number, down: number): FoundTile => ({
    quad: upright([[-0.48, -0.65], [0.48, -0.65], [0.48, 0.65], [-0.48, 0.65]].map(([u, v]): Point => [hand.x + (x + u!) * wide, y + (down + v!) * wide]) as unknown as Quad),
    guesses: [{ tile: parseTiles(text)[0]!, confidence: 0.95 }],
  });
  const line = (text: string, from: number, down: number) => text.split(" ").map((one, i) => at(one, from + i, down));
  const rows = [...line("2m 3m 4m 3p 4p 5p", 0.5, 0), ...line("6p 7p 8p 3s 4s 8s 8s", 0.5, 1.9), at("5s", 8.5, 1.9), at("4p", 2, -3.9), at("7s", 11, -3.9)];
  const two = readGuided(rows, 1080, 1920);
  expect([two.change.concealed!.length, names(two.change.dora ?? []), names(two.change.ura ?? []), two.change.riichi]).toEqual([14, "4p", "7s", "single"]);
  // Also side by side.
  const near = readGuided([...rows.slice(0, 14), at("4p", 7.5, -3.9), at("7s", 8.5, -3.9)], 1080, 1920);
  expect([names(near.change.dora ?? []), names(near.change.ura ?? []), near.change.riichi]).toEqual(["4p", "7s", "single"]);
  // One that would complete the hand is no winner.
  const swap = readGuided([...line("2m 3m 4m 3p 4p 5p 6p", 0.5, -1.9), ...line("7p 8p 3s 4s 8s 8s", 0.5, 0), at("5s", 15.15, 1.3), at("2s", 2, -3.9)], 1080, 1920);
  expect([names(swap.change.concealed!).split(" ").at(-1), names(swap.change.dora ?? []), swap.winnerClear]).toEqual(["5s", "2s", true]);
  const without = readGuided([...line("2m 3m 4m 3p 4p 5p 6p", 0.5, -1.9), ...line("7p 8p 3s 4s 8s 8s", 0.5, 0), at("2s", 2, -3.9)], 1080, 1920);
  expect(without.winnerClear).toBe(false);
  const ura = readGuided([...line("2m 3m 4m 3p 4p 5p 6p", 0.5, -1.9), ...line("7p 8p 3s 4s 8s 8s", 0.5, 0), at("4p", 2, -3.9), at("2s", 15.15, -3)], 1080, 1920);
  expect(ura.winnerClear).toBe(false);
  // Nor may one stand in for a tile that was missed without a word.
  const stood = readGuided([...line("3m 4m 3p 4p 5p 6p", 1.5, -1.9), ...line("7p 8p 3s 4s 8s 8s", 0.5, 0), at("5s", 15.15, 0), at("4p", 2, -3.9), at("5m", 10, -3)], 1080, 1920);
  expect(stood.change.concealed!.filter((tile) => tileName(tile) === "5m").every((tile) => stood.guessed.includes(tile))).toBe(true);
  // With everything a row too high, the real dora come into place as the winner does.
  const high = readGuided([...line(HAND, 0.5, -1.9), at("5s", 15.15, -1.9), at("9p", 2, -5.8)], 1080, 1920);
  expect([high.winnerClear, names(high.change.dora ?? [])]).toEqual([true, "9p"]);
  // Nor when the dora only came into place by moving them.
  const both = readGuided([...line("3m 4m 3p 4p 5p 6p", 1.5, -1.9), ...line("7p 8p 3s 4s 8s 8s", 0.5, 0), at("5s", 15.15, 0), at("4p", 2, -5.6), at("5m", 10, -3)], 1080, 1920);
  expect(both.change.concealed!.filter((tile) => tileName(tile) === "5m").every((tile) => both.guessed.includes(tile))).toBe(true);
  // A discard does not declare riichi with the dora in place already.
  const lower = readGuided([...line(HAND, 0.5, 1.9), at("5s", 15.15, 1.9), at("9p", 2, -3.9), at("7s", 10, -2.1)], 1080, 1920);
  expect(lower.change.riichi).toBeUndefined();
  const higher = readGuided([...line(HAND, 0.5, 1.9), at("5s", 15.15, 1.9), at("9p", 2, -3.9), at("7s", 10, -1.5)], 1080, 1920);
  expect(higher.change.riichi).toBeUndefined();
  // A stray that fills in for a missed tile is asked about.
  const filled = readGuided([...line("2m 3m 4m 3p 4p 5p", 0.5, 0), ...line("7p 8p 3s 4s 8s 8s", 7.5, 0), at("5s", 15.15, 0), at("9m", 2, -3.9), at("9p", 10, -2)], 1080, 1920);
  expect(filled.change.concealed!.filter((tile) => tileName(tile) === "9p").every((tile) => filled.guessed.includes(tile))).toBe(true);
  const won = readGuided([...line("2m 3m 4m 3p 4p 5p", 0.5, 0), ...line("7p 8p 3s 4s 8s 8s", 7.5, 0), at("5s", 13.9, 0), at("9m", 2, -3.9), at("9p", 15.15, -2)], 1080, 1920);
  expect(won.winnerClear && tileName(won.change.concealed!.at(-1)!) === "9p").toBe(false);
  // So is an upright set that may be a second row of the hand.
  const second = readGuided([...line("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0.5, 0), ...line("3p 4p 5p", 0.5, 2.2), at("5s", 15.15, 0), at("9m", 2, -3.9)], 1080, 1920);
  for (const { tiles } of second.change.melds ?? []) for (const tile of tiles) expect(second.guessed).toContain(tile);
  // One that was only gained by moving the outlines is asked about.
  const gained = readGuided([...line("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s", 0.5, 0), ...line("4s 8s 8s", 0.5, 1.9), at("5s", 15.15, 0), at("9p", 2, -3.9), at("7s", 5, -5.7)], 1080, 1920);
  for (const tile of gained.change.dora ?? []) if (tileName(tile) === "7s") expect(gained.guessed).toContain(tile);
  // A discard that only falls into one when they are moved does not declare riichi.
  const stray = readGuided([...line(HAND, 0.5, 0), at("5s", 15.15, 1.8), at("9p", 2, -3.9), at("7s", 10, -2.1)], 1080, 1920);
  expect([stray.change.riichi, stray.change.ura]).toEqual([undefined, undefined]);
});

test("a faint patch never takes a place in a waiting hand", () => {
  const found = [...row("5z", -31, 0).map((tile) => ({ ...tile, faint: true })), ...row("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s 4s 5s 1z", 0, 0)];
  expect(names(interpret(found, "hand", RIICHI, true).change.concealed!)).toBe("2m 3m 4m 3p 4p 5p 6p 7p 8p 3s 4s 5s 1z");
});

test("a faint patch alone does not declare riichi", () => {
  const found = inZones(1920, 1080, { dora: "4p", ura: "5z", hand: HAND, winning: "5s" });
  const faint = found.map((tile) => (tile.guesses[0]!.tile.kind === 31 ? { ...tile, faint: true } : tile));
  expect([readGuided(found, 1920, 1080).change.riichi, readGuided(faint, 1920, 1080).change.riichi]).toEqual(["single", undefined]);
});

test("mending ignores strays where there are no dora", () => {
  const found = [...row("1m 1m 1m 1m 2m 3m 3m 4m 5m 6p 7p 8p 7s 8s 9s 7z", 0, 0), ...row("7z", 530, 0), ...row("1m", 100, -300)];
  found[3] = { ...found[3]!, guesses: ([["1m", 0.85], ["4m", 0.12]] as const).map(([name, confidence]) => ({ tile: parseTiles(name)[0]!, confidence })) };
  expect(tileName(mendLoose(found, { sets: 5, dora: false })[3]!.guesses[0]!.tile)).toBe("1m");
});

test("the dora is not taken for a certain winner because of a tile in the hand", () => {
  const sure = (tiles: readonly FoundTile[]) => tiles.map((tile) => ({ ...tile, guesses: [{ ...tile.guesses[0]!, confidence: 0.99 }] }));
  const winner = (found: readonly FoundTile[]) => {
    const { winnerClear, change } = interpret(mendLoose(found, { sets: 4 }), "hand");
    return winnerClear ? tileName(change.concealed!.at(-1)!) : null;
  };
  // Misread: with the real winner it does not win, but with the indicator it does.
  const as = (first: string) => [...`${first} 4m 3p 4p 5p 6p 7p 8p 3s 4s 5s 8s 8s`.split(" ")];
  const hand = as("6m").flatMap((name) => parseTiles(name));
  expect(["2m", "5m"].map((name) => isWinning([...hand, ...parseTiles(name)], [], { sets: 4 }))).toEqual([false, true]);
  const misread = sure([...row(as("3m").join(" "), 0, 0), ...row("2m", 440, 0), ...row("5m", 150, -90)]);
  expect(winner(misread)).toBe("2m");
  misread[0] = { ...misread[0]!, guesses: ([["6m", 0.75], ["3m", 0.2]] as const).map(([name, confidence]) => ({ tile: parseTiles(name)[0]!, confidence })) };
  expect(winner(misread)).not.toBe("5m");
  // Missed: the winner fills the row, and the indicator would win instead.
  expect(winner(sure([...row("2m 3m 4m 3p 4p 5p", 0, 0), ...row("7p 8p 3s 4s 8s 8s", 217, 0), ...row("5s", 420, 0), ...row("9p", 150, -90)]))).toBeNull();
  expect(winner(sure([...row("2m 3m 4m 3p 4p 5p", 0, 0), ...row("7p 8p", 217, 0), ...row("5s", 302, 0), ...row("3s 4s 8s 8s", 0, 46), ...row("9p", 100, -90)]))).not.toBe("9p");
  expect(winner(sure([...row("2m 3m 4m 3p 4p 5p", 0, 0), ...row("7p 8p 3s 4s 8s 8s", 217, 0), ...row("5s", 403, 0), ...row("9p", 150, -90)]))).not.toBe("9p");
});

test("one beside a whole waiting hand is not part of it", () => {
  const { concealed } = arrange([...row(HAND, 0, 0), ...row("6s", 420, 0)], { sets: 4 }, { tenpai: true });
  expect(names(concealed)).toBe(HAND);
  expect(names(arrange([...row(HAND, 0, 0), ...row("6s", 407, 0)], { sets: 4 }, { tenpai: true }).concealed)).toBe(HAND);
});

test("an upright set right below the hand may be part of it", () => {
  const { melds, guessed } = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 330, 0), ...row("3p 4p 5p", 0, 69)]);
  expect(melds).toHaveLength(1);
  for (const tile of melds[0]!.tiles) expect(guessed).toContain(tile);
});

test("a white dragon that was left out goes back if the hand wins with it", () => {
  const found = [...row("2m 3m 4m 4p 5p 6p 6s 7s 8s 1z 1z 5z 5z", 0, 0), ...row("1z", 150, -90)], blank = row("5z", 440, 0);
  const read = (some: readonly FoundTile[]) => interpret(some, "hand").change;
  expect(withMissing(found, blank, read, { sets: 4 })).toHaveLength(15);
  // Also if it is the only indicator.
  const plain = [...row("2m 3m 4m 3p 4p 5p 6p 6p 3s 4s 6z 6z 6z", 0, 0), ...row("5s", 440, 0)], above = row("5z", 150, -90);
  expect(withMissing(plain, above, read, { sets: 4 })).toHaveLength(15);
  expect(withMissing([...plain, ...row("9m", 150, -90)], row("5z", 900, 400), read, { sets: 4 })).toHaveLength(15);
  expect(withMissing([...plain, ...row("9m", 150, -90)], row("5z", 180, -90), read, { sets: 4 })).toHaveLength(16);
  // Or in a waiting hand.
  const waiting = (some: readonly FoundTile[]) => interpret(some, "hand", RIICHI, true).change;
  expect(withMissing(row("3m 4m 5m 3m 4m 5m 6p 7p 8p 3s 4s 5s", 0, 0), row("5z", 372, 0), waiting, { sets: 4 }, true)).toHaveLength(13);
  // Or if it may have won instead of the one that is left.
  const either = [...found.slice(0, 13), ...row("1z", 150, -70)];
  const change = read(withMissing(either, row("5z", 340, -90), read, { sets: 4 }));
  expect(typeof change.winning === "number" && tileName(change.concealed!.at(-1)!) === "1z").toBe(false);
  const unsure = row("5z", 340, -90).map((tile) => ({ ...tile, guesses: [{ ...tile.guesses[0]!, confidence: 0.55 }] }));
  expect(interpret([...either, ...unsure], "hand").winnerClear).toBe(false);
});

test("mending minds indicators entered earlier", () => {
  const hand = [...row("1m 1m 1m 6m 2m 3m 3p 4p 5p 6s 7s 8s 7z", 0, 0), ...row("7z", 440, 0)];
  hand[3] = { ...hand[3]!, guesses: ([["6m", 0.6], ["1m", 0.3], ["4m", 0.1]] as const).map(([name, confidence]) => ({ tile: parseTiles(name)[0]!, confidence })) };
  const read = (kept: string) => tileName(mendLoose(hand, RIICHI, { dora: parseTiles(kept), ura: [] })[3]!.guesses[0]!.tile);
  expect([read("9p"), read("1m")]).toEqual(["1m", "4m"]);
  // New dora do not replace the ura dora.
  const both = mendLoose([...hand, ...row("9p", 100, -200)], RIICHI, { dora: [], ura: parseTiles("1m") });
  expect(tileName(both[3]!.guesses[0]!.tile)).toBe("4m");
});

test("a closed kan never needs tiles that are elsewhere", () => {
  const { melds, dora } = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 330, 0), ...row("8s 8s", 0, -90), ...row("7z 7z 7z", 0, 180)]);
  expect([melds.map(({ type }) => type), names(dora)]).toEqual([["pon"], "8s 8s"]);
  const left = arrange([...row("2m 3m 4m 6p 7p 8p 3s 4s 8s 8s", 0, 0), ...row("5s", 330, 0), ...row("2p 2p", 0, -90), ...row("1p 2p 3p", 0, 180)]);
  expect([left.melds.map(({ type }) => type), names(left.dora)]).toEqual([["chi"], "2p 2p"]);
});

test("knitted hands are whole in China only", () => {
  const found = [...row("1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 4z", 0, 0), ...row("5z", 150, -75), ...row("9m", 440, 0)];
  expect(names(arrange(found, { sets: 4, knitted: true }).concealed).split(" ").at(-1)).toBe("5z");
  const straight = parseTiles("147m258p369s123m55z");
  expect([isWinning(straight, [], { sets: 4, knitted: true }), isWinning(straight, [], RIICHI)]).toEqual([true, false]);
});

test("a waiting hand may have gaps", () => {
  const { concealed, melds, winnerClear } = arrange([...row("1m 2m 3m", 0, 0), ...row("1m 4m 5m 6m 7m 8m 9m 1p 2p 3p", 115, 0)], RIICHI, { tenpai: true });
  expect([concealed.length, melds.length, winnerClear]).toEqual([13, 0, false]);
  const rows = [...row("1m 2m 3m", 0, -46), ...row("1m 4m 5m 6m 7m 8m 9m 1p 2p 3p", 0, 0)];
  expect(arrange(rows, RIICHI, { tenpai: true }).concealed.length).toBe(13);
  // Called sets may be left out of the photo.
  expect(arrange([...row("1m 2m 3m", 0, 0), ...row("1m 4m 5m 6m 7m 8m 9m", 115, 0)], RIICHI, { tenpai: true }).concealed.length).toBe(10);
  // Those in it don't count as part of the hand.
  expect(arrange([...row("1m 4m 5m 6m 7m 8m 9m 1p 2p 3p", 0, 0), ...row("_7z 7z 7z", 400, 0)], RIICHI, { tenpai: true }).concealed.length).toBe(10);
});

test("the cheapest called sets are found even when a nearer one does not fit", () => {
  const { complete, melds } = arrange([...row("2m 3m 4m 6p 7p 8p 8s", 0, 0), ...row("8s", 240, 0), ...row("1z 1z 1z 2z 2z 2z", 0, 200), ...row("4p 5p 6p", 0, -130)]);
  expect([complete, melds.map(({ type }) => type)]).toEqual([true, ["pon", "pon"]]);
});

test("a crowded table does not take long", () => {
  const apart = (text: string, x: number, y: number) => text.split(" ").flatMap((name, i) => row(name, x + i * 46, y));
  const many = "1m 4m 7m 1p 4p 7p 1s 4s 7s 1z 3z 5z 2m 5m 8m 2p 5p 8p 2s 5s";
  const line = (y: number) => [...apart(many, 0, y), ...row("6z 6z 6z", 920, y), ...apart(many, 1028, y)];
  const began = performance.now();
  arrange([...line(0), ...line(44)]);
  expect(performance.now() - began).toBeLessThan(500);
});

test("one tile too many is not taken as a full hand with a spare", () => {
  const { change } = interpret([...row(`2m ${HAND}`, 0, 0), ...row("5s", 452, 0)], "hand");
  expect(change.concealed).toHaveLength(15);
  expect(change.winning).toBe(14);
  expect(change).not.toHaveProperty("dora");
});

test("a hand away from the outlines counts only once every tile is read and it adds up", () => {
  const seen = (found: FoundTile[]) => found.map(({ quad, guesses }) => ({ quad, tile: guesses[0]!.tile }));
  const hand = seen([...row(HAND, 200, 300), ...row("5s", 640, 300)]);
  expect(looseHand(hand, RIICHI)).toBe("winning");
  expect(looseHand(hand.map((one, i) => (i === 0 ? { ...one, tile: null } : one)), RIICHI)).toBeNull();
  expect(looseHand(hand.slice(1), RIICHI)).toBeNull();
  expect(looseHand(seen([...row(HAND, 200, 300), ...row("1z", 640, 300)]), RIICHI)).toBe("full");
});

test("the camera looks around the tiles it knows, and everywhere now and then", () => {
  const quads = row(HAND, 400, 900).map(({ quad }) => quad), whole = { x: 0, y: 0, width: 1080, height: 1920 };
  const near = liveArea(quads, 1080, 1920, RIICHI, false).region;
  expect(near.height).toBeLessThan(1920);
  for (const [x, y] of quads.flat()) {
    expect(x >= near.x && x <= near.x + near.width).toBe(true);
    expect(y >= near.y && y <= near.y + near.height).toBe(true);
  }
  expect(liveArea(quads, 1080, 1920, RIICHI, true).region).toEqual(whole);
  expect(liveArea([], 1080, 1920, RIICHI, false).region).toEqual(whole);
});
