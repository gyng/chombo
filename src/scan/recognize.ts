import { t } from "../i18n/i18n";
import type { InferenceSession } from "onnxruntime-web";
import type { Tile } from "../score/tiles";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { area, asQuad, centerOf, overlap, squareToQuad, upright } from "./geometry";
import type { Point, Quad } from "./geometry";

/** These must match vision/models.py. */
const STRIDE = 4;
const OFFSET = 32;
const CROP = 96;
const MARGIN = 0.12;
const LONG_SIDE = 1024;
const KINDS = 34;
/** Tiles with a place in a hand: the kinds, then red fives. */
const ORDINARY = 37;
/** Then the flowers and seasons, the animals and the joker. The last class of all is "not a tile". */
const BONUS = [["flower", 8], ["animal", 4], ["joker", 1]] as const;
/** Leave something out only when this sure it is not a tile. A dropped tile is harder to notice than a doubtful one. */
const REFUSE = 0.8;

export interface FoundTile {
  readonly quad: Quad;
  /** Best guess first. */
  readonly guesses: readonly { readonly tile: Tile; readonly confidence: number }[];
  /** Set when this is no part of a hand, but a tile that is laid aside. */
  readonly bonus?: Bonus;
  /** How crisp its edges are in each direction, or nothing for a blank tile. See `blurry`. */
  readonly edges?: readonly number[] | undefined;
  /** The color of its bare face: red, green and blue up to 1. */
  readonly face?: readonly number[] | undefined;
  /** The finder barely noticed it. It only counts if it is plainly a blank tile. */
  readonly faint?: boolean | undefined;
  /** Clearly seen, but not of the color the other tiles have. Most likely in shadow. */
  readonly shaded?: boolean | undefined;
}

export interface Bonus {
  readonly type: (typeof BONUS)[number][0];
  /** Numbered as in the rulesets. */
  readonly index: number;
  readonly confidence: number;
}

function bonusOf(at: number, confidence: number): Bonus {
  let index = at - ORDINARY;
  for (const [type, count] of BONUS) {
    if (index < count) return { type, index, confidence };
    index -= count;
  }
  throw new Error(t("No tile {at}", { at }));
}

const rank = (likely: readonly number[]) =>
  likely.map((confidence, index) => ({ index, confidence })).sort((p, q) => q.confidence - p.confidence);

/**
 * Say what a tile is from how likely each class is, or null when it is not a tile.
 * With `extra`, from the reader that knows flowers, that one decides what is laid aside.
 */
export function judge(likely: readonly number[], extra?: readonly number[]): Pick<FoundTile, "guesses" | "bonus"> | null {
  const ranked = rank(likely);
  const guesses = ranked
    .filter(({ index }) => index < ORDINARY).slice(0, 5)
    .map(({ index, confidence }) => ({ tile: tileOf(index), confidence }));
  // 三萬 upside down passes for 六萬, so that takes more to be sure of. Measured by tools/measure-messy.mjs.
  if (guesses[0]?.tile.kind === SIX_MAN && guesses[0].confidence < SURE_OF_HAND) guesses[0].confidence = Math.min(guesses[0].confidence, 0.75);
  if (extra) {
    const aside = rank(extra).filter(({ index }) => index >= ORDINARY && index < extra.length - 1);
    if (guesses[0]!.confidence < SURE_OF_HAND && total(aside) > LAID_ASIDE) {
      return { guesses, bonus: bonusOf(aside[0]!.index, aside[0]!.confidence) };
    }
  }
  return total(ranked.filter(({ index }) => index >= ORDINARY)) > REFUSE ? null : { guesses };
}

/** How the two readers settle it. Measured by vision/evaluate_pair.py. */
const SURE_OF_HAND = 0.9;
const SIX_MAN = 5;
const LAID_ASIDE = 0.5;
const total = (some: readonly { confidence: number }[]) => some.reduce((sum, { confidence }) => sum + confidence, 0);

const tileOf = (index: number): Tile =>
  index < KINDS ? { kind: index, red: false } : { kind: (index - KINDS) * 9 + 4, red: true };

type Ort = typeof import("onnxruntime-web/wasm");
interface Models {
  readonly ort: Ort;
  readonly finder: InferenceSession;
  readonly reader: InferenceSession;
}
let loading: Promise<Models> | null = null;
let loadingFlowers: Promise<InferenceSession> | null = null;

const open = (ort: Ort, name: string, base: string) =>
  ort.InferenceSession.create(new URL(`models/${name}.onnx?v=${__MODELS__}`, base).href, { executionProviders: ["wasm"] });

/** A second reader, only fetched for rules with flowers. The first is better at the tiles of a hand. */
function loadFlowers(ort: Ort, base: string): Promise<InferenceSession> {
  loadingFlowers ??= open(ort, "flowers", base);
  loadingFlowers.catch(() => (loadingFlowers = null));
  return loadingFlowers;
}

/** Fetch the models once. `base` is the address of the page, which a worker cannot see for itself. */
function loadModels(base: string, cores = 1): Promise<Models> {
  loading ??= (async () => {
    const ort = await import("onnxruntime-web/wasm");
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    ort.env.wasm.numThreads = cores;
    const [finder, reader] = await Promise.all([open(ort, "finder", base), open(ort, "reader", base)]);
    return { ort, finder, reader };
  })();
  // A failed download should not block the next try.
  loading.catch(() => (loading = null));
  return loading;
}

/** Load everything a photo will need. */
export async function warm(base: string, flowers: boolean, cores: number): Promise<null> {
  const { ort } = await loadModels(base, cores);
  if (flowers) await loadFlowers(ort, base);
  return null;
}

interface Pixels {
  readonly image: ImageData;
  /** Where its corner was in the photo. */
  readonly x: number;
  readonly y: number;
}

/** The part of the photo with the tiles in it. All of it can be 64 MB, which a phone has to find and fill. */
function pixelsAround(quads: readonly Quad[], photo: ImageBitmap): Pixels {
  const xs = quads.flatMap((quad) => quad.map(([x]) => x)), ys = quads.flatMap((quad) => quad.map(([, y]) => y));
  // Crops reach a little past the tiles, and blend with the pixels beside them.
  const room = 4 + MARGIN * 2 * Math.max(...quads.map((quad) => Math.max(...quad.map(([x, y]) => Math.hypot(x - quad[0][0], y - quad[0][1])))));
  const x = Math.max(0, Math.floor(Math.min(...xs) - room)), y = Math.max(0, Math.floor(Math.min(...ys) - room));
  const width = Math.max(2, Math.min(photo.width, Math.ceil(Math.max(...xs) + room)) - x), height = Math.max(2, Math.min(photo.height, Math.ceil(Math.max(...ys) + room)) - y);
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(photo, -x, -y);
  return { image: context.getImageData(0, 0, width, height), x, y };
}

interface Sighting { readonly quad: Quad; readonly faint: boolean }
/** How sure the finder is of a tile. A blank one on a plain cloth can fall short, so fainter ones are kept for a closer look. */
const SEEN = 0.3, FAINT = 0.06;

/** Candidate tiles from the finder's output, in input pixels. */
export const decode = (out: Float32Array, width: number, height: number): Quad[] =>
  sightings(out, width, height, SEEN).map(({ quad }) => quad);

function sightings(out: Float32Array, width: number, height: number, threshold: number): Sighting[] {
  const size = width * height;
  const limit = Math.log(threshold / (1 - threshold));
  const peaks: { at: number; score: number }[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      const score = out[at]!;
      if (score <= limit) continue;
      let peak = true;
      for (let v = Math.max(0, y - 1); peak && v <= Math.min(height - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
          if (out[v * width + u]! > score) { peak = false; break; }
        }
      }
      if (peak) peaks.push({ at, score });
    }
  }
  peaks.sort((a, b) => b.score - a.score);
  const kept: Sighting[] = [], clearly = Math.log(SEEN / (1 - SEEN));
  for (const { at, score } of peaks.slice(0, 200)) {
    const cx = ((at % width) + 0.5) * STRIDE;
    const cy = (Math.floor(at / width) + 0.5) * STRIDE;
    const corners = [0, 1, 2, 3].map((i): Point => [
      cx + out[size * (1 + i * 2) + at]! * OFFSET,
      cy + out[size * (2 + i * 2) + at]! * OFFSET,
    ]);
    const quad = asQuad(corners);
    if (quad && kept.every((other) => overlap(quad, other.quad) <= 0.4)) kept.push({ quad, faint: score <= clearly });
  }
  return kept;
}

/** Straighten one tile into the reader's input, averaging pixels when the tile is large. */
function cropInto(target: Float32Array, offset: number, image: ImageData, quad: Quad) {
  const [a, b, c, d, e, f, g, h] = squareToQuad(quad) as number[];
  const { data, width, height } = image;
  const plane = CROP * CROP;
  const samples = Math.max(1, Math.min(6, Math.round(Math.sqrt(area(quad)) / CROP)));
  const step = 1 / samples;
  for (let y = 0; y < CROP; y++) {
    for (let x = 0; x < CROP; x++) {
      let red = 0, green = 0, blue = 0;
      for (let j = 0; j < samples; j++) {
        for (let i = 0; i < samples; i++) {
          const u = ((x + (i + 0.5) * step) / CROP - MARGIN) / (1 - 2 * MARGIN);
          const v = ((y + (j + 0.5) * step) / CROP - MARGIN) / (1 - 2 * MARGIN);
          const w = g! * u + h! * v + 1;
          const px = Math.max(0, Math.min(width - 1.001, (a! * u + b! * v + c!) / w - 0.5));
          const py = Math.max(0, Math.min(height - 1.001, (d! * u + e! * v + f!) / w - 0.5));
          const x0 = Math.floor(px), y0 = Math.floor(py);
          const fx = px - x0, fy = py - y0;
          const p = (y0 * width + x0) * 4, q = p + width * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          red += data[p]! * w00 + data[p + 4]! * w10 + data[q]! * w01 + data[q + 4]! * w11;
          green += data[p + 1]! * w00 + data[p + 5]! * w10 + data[q + 1]! * w01 + data[q + 5]! * w11;
          blue += data[p + 2]! * w00 + data[p + 6]! * w10 + data[q + 2]! * w01 + data[q + 6]! * w11;
        }
      }
      const scale = 1 / (255 * samples * samples);
      const at = offset + y * CROP + x;
      target[at] = red * scale;
      target[at + plane] = green * scale;
      target[at + plane * 2] = blue * scale;
    }
  }
}

const INSIDE = [18, 78] as const;
/** How fast brightness changes across, down and along both diagonals, for its contrast. A shake only softens one direction. */
export function edgesOf(crops: Float32Array, offset: number): number[] | undefined {
  // Green carries most of the detail.
  const from = offset + CROP * CROP, [low, high] = INSIDE;
  const at = (x: number, y: number) => crops[from + y * CROP + x]!;
  let sum = 0, squares = 0, count = 0;
  const steps = [0, 0, 0, 0];
  for (let y = low + 1; y < high - 1; y++) {
    for (let x = low + 1; x < high - 1; x++) {
      const value = at(x, y);
      sum += value; squares += value * value; count++;
      steps[0]! += Math.abs(at(x + 1, y) - at(x - 1, y));
      steps[1]! += Math.abs(at(x, y + 1) - at(x, y - 1));
      steps[2]! += Math.abs(at(x + 1, y + 1) - at(x - 1, y - 1));
      steps[3]! += Math.abs(at(x - 1, y + 1) - at(x + 1, y - 1));
    }
  }
  const contrast = Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2));
  return contrast < 0.055 ? undefined : steps.map((step) => step / count / contrast);
}

/** The color of the lighter part of a tile, which is its bare face. */
function faceOf(crops: Float32Array, offset: number): number[] {
  const plane = CROP * CROP, [low, high] = INSIDE, all: number[] = [];
  for (let y = low; y < high; y += 3) for (let x = low; x < high; x += 3) all.push(offset + y * CROP + x);
  const light = (at: number) => crops[at]! + crops[at + plane]! + crops[at + plane * 2]!;
  // Not the very lightest, which may be a glint.
  const some = all.sort((a, b) => light(b) - light(a)).slice(Math.floor(all.length * 0.1), Math.floor(all.length * 0.4));
  return [0, 1, 2].map((color) => some.reduce((sum, at) => sum + crops[at + plane * color]!, 0) / some.length);
}

function softmax(logits: Float32Array): number[] {
  const top = Math.max(...logits);
  const values = Array.from(logits, (value) => Math.exp(value - top));
  const sum = values.reduce((total, value) => total + value, 0);
  return values.map((value) => value / sum);
}

export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Look at one part of the photo, shrunk to a size the finder handles. */
async function findIn({ ort, finder }: Models, photo: ImageBitmap, region: Region, most = Infinity, threshold = FAINT): Promise<Sighting[]> {
  const { width, height } = region;
  const scale = Math.min(LONG_SIDE / Math.max(width, height), most);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const paddedW = Math.ceil(w / 32) * 32, paddedH = Math.ceil(h / 32) * 32;
  const canvas = new OffscreenCanvas(paddedW, paddedH);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, region.x, region.y, width, height, 0, 0, w, h);
  const small = context.getImageData(0, 0, paddedW, paddedH).data;
  const input = new Float32Array(3 * paddedW * paddedH);
  for (let i = 0, plane = paddedW * paddedH; i < plane; i++) {
    input[i] = small[i * 4]! / 255;
    input[i + plane] = small[i * 4 + 1]! / 255;
    input[i + plane * 2] = small[i * 4 + 2]! / 255;
  }
  const found = await finder.run({ image: new ort.Tensor("float32", input, [1, 3, paddedH, paddedW]) });
  return sightings(found["tiles"]!.data as Float32Array, paddedW / STRIDE, paddedH / STRIDE, threshold).map(({ quad, faint }) => (
    { faint, quad: upright(quad.map(([x, y]): Point => [region.x + x / scale, region.y + y / scale]) as unknown as Quad) }
  ));
}

/** How wide a tile should be when the finder sees it. */
const CLEAR_TILE = 44;

/** Overlapping parts of the photo, small enough that tiles of this width stay clear. */
export function sectionsOf(width: number, height: number, tile: number): Region[] {
  const most = LONG_SIDE * Math.max(1, tile / CLEAR_TILE);
  // Any tile cut by one section's edge is whole in the next.
  const overlapping = tile * 2;
  const spans = (length: number) => {
    const count = length <= most ? 1 : Math.ceil((length - overlapping) / (most - overlapping));
    const size = Math.min(length, most);
    return Array.from({ length: count }, (_, i) => ({
      start: count === 1 ? 0 : Math.round((i * (length - size)) / (count - 1)), size: Math.round(size),
    }));
  };
  return spans(height).flatMap((v) => spans(width).map((u) => ({ x: u.start, y: v.start, width: u.size, height: v.size })));
}

/** One sighting of each tile, the clear ones before the faint and otherwise the earlier. */
export function onceEach(all: readonly Sighting[]): Sighting[] {
  const kept: Sighting[] = [];
  for (const seen of [...all.filter(({ faint }) => !faint), ...all.filter(({ faint }) => faint)]) {
    if (kept.every((other) => overlap(seen.quad, other.quad) <= 0.4)) kept.push(seen);
  }
  return kept;
}

async function findAll(models: Models, photo: ImageBitmap, { tile, region: whole }: Area, clear: number): Promise<Sighting[]> {
  const all: Sighting[] = [];
  for (const section of sectionsOf(whole.width, whole.height, tile)) {
    const region = { ...section, x: section.x + whole.x, y: section.y + whole.y };
    const right = region.x + region.width, bottom = region.y + region.height;
    for (const seen of await findIn(models, photo, region, clear / tile)) {
      const { quad } = seen;
      // Leave a tile cut by an edge to the section that has all of it.
      const cut = quad.some(([x, y]) =>
        (region.x > 0 && x < region.x + 2) || (right < photo.width && x > right - 2) ||
        (region.y > 0 && y < region.y + 2) || (bottom < photo.height && y > bottom - 2));
      if (!cut) all.push(seen);
    }
  }
  return onceEach(all);
}

/** Where to look, and how wide a tile is there. Known when the photo was lined up with outlines. */
export interface Area {
  readonly tile: number;
  readonly region: Region;
}

const tileWidth = ([a, b]: Quad) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Tiles that the first look may have missed can be this many tiles further out: most of a hand. */
const FURTHER = 9;
/** When nothing is found, look again for tiles this small a part of the photo. */
const SMALLEST = 1 / 64;

/** Where to look again, closer, because the tiles are too small in the whole photo. Null when they are clear. */
export function closerLook(quads: readonly Quad[], width: number, height: number): Area | null {
  const long = Math.max(width, height);
  if (quads.length === 0) {
    const tile = long * SMALLEST;
    return tile < CLEAR_TILE / 2 ? null : { tile, region: { x: 0, y: 0, width, height } };
  }
  const widths = quads.map(tileWidth).sort((a, b) => a - b);
  const tile = widths[Math.floor(widths.length / 2)]!;
  // Shrinking the photo is what makes them small. If it was small to begin with, there is nothing more to see.
  if (long <= LONG_SIDE || (tile * LONG_SIDE) / long >= CLEAR_TILE) return null;
  const xs = quads.flatMap((quad) => quad.map(([x]) => x)), ys = quads.flatMap((quad) => quad.map(([, y]) => y));
  const x = Math.max(0, Math.floor(Math.min(...xs) - tile * FURTHER)), y = Math.max(0, Math.floor(Math.min(...ys) - tile * FURTHER));
  const right = Math.min(width, Math.ceil(Math.max(...xs) + tile * FURTHER)), bottom = Math.min(height, Math.ceil(Math.max(...ys) + tile * FURTHER));
  return { tile, region: { x, y, width: right - x, height: bottom - y } };
}

/** Large in the finder's eyes, tiles of a small or soft photo have blurred edges. At this width they are crisp again. */
const CRISP_TILE = 36;

/** What a look from further away adds. Only tiles it is sure of, as whatever is faint there was there before. */
async function andFromAfar(models: Models, photo: ImageBitmap, region: Region, seen: readonly Sighting[]): Promise<Sighting[]> {
  const widths = seen.filter(({ faint }) => !faint).map(({ quad }) => tileWidth(quad)).sort((a, b) => a - b);
  const tile = widths[Math.floor(widths.length / 2)];
  const scale = LONG_SIDE / Math.max(region.width, region.height);
  if (tile === undefined || tile * scale < CRISP_TILE * 1.25) return [...seen];
  const afar = await findIn(models, photo, region, CRISP_TILE / tile);
  return onceEach([...seen, ...afar.filter(({ faint }) => !faint)]);
}

/** Look at the whole photo, then closer at the part with the tiles when they are small in it. */
async function findAnywhere(models: Models, photo: ImageBitmap): Promise<Sighting[]> {
  const { width, height } = photo;
  const first = await findIn(models, photo, { x: 0, y: 0, width, height });
  const closer = closerLook(first.filter(({ faint }) => !faint).map(({ quad }) => quad), width, height);
  if (!closer) return andFromAfar(models, photo, { x: 0, y: 0, width, height }, first);
  const second = await findAll(models, photo, closer, CLEAR_TILE);
  return onceEach([...second, ...first]);
}

/** Tiles seen clearly, and faint ones that are the right size and next to those. */
export function worthReading(seen: readonly Sighting[]): Sighting[] {
  const clear = seen.filter(({ faint }) => !faint);
  if (clear.length < 3) return clear;
  const width = clear.map(({ quad }) => tileWidth(quad)).sort((a, b) => a - b)[Math.floor(clear.length / 2)]!;
  return [...clear, ...seen.filter(({ faint, quad }) => {
    if (!faint || tileWidth(quad) < width * 0.75 || tileWidth(quad) > width * 1.35) return false;
    const [x, y] = centerOf(quad);
    const away = clear.map((other) => { const [u, v] = centerOf(other.quad); return Math.hypot(x - u, y - v); });
    return Math.min(...away) < width * 3 && clear.every((other) => overlap(quad, other.quad) < 0.15);
  })];
}

/** A tile in the live picture, and what it is if it was read this time. Null looks like no tile at all. */
export interface Glimpse {
  readonly quad: Quad;
  readonly read?: FoundTile["guesses"][number] | null;
}
/** Where a tile was read before, and how settled that is. The least settled are read first. */
export interface Known { readonly at: Point; readonly settled: number }
/** Reading them all each time would make the picture lag, so they take turns. */
const PER_LOOK = 4;

/** Find the tiles in the live picture, shrunk by `scale`, and read a few of them unless `known` is null. */
export async function find(photo: ImageBitmap, base: string, scale: number, known: readonly Known[] | null): Promise<Glimpse[]> {
  const models = await loadModels(base);
  const quads = (await findIn(models, photo, { x: 0, y: 0, width: photo.width, height: photo.height }, scale, SEEN)).map(({ quad }) => quad);
  if (known === null || quads.length === 0) return quads.map((quad) => ({ quad }));
  const settled = (quad: Quad) => {
    const [x, y] = centerOf(quad), near = tileWidth(quad) * 0.6;
    return known.find(({ at: [u, v] }) => Math.hypot(x - u, y - v) < near)?.settled ?? 0;
  };
  const next = quads.map((quad) => ({ quad, settled: settled(quad) })).sort((a, b) => a.settled - b.settled).slice(0, PER_LOOK).map(({ quad }) => quad);
  const read = await name(models, null, pixelsAround(next, photo), next);
  return quads.map((quad) => { const at = next.indexOf(quad); return at < 0 ? { quad } : { quad, read: read[at]?.guesses[0] ?? null }; });
}

/** How far a photo is: first where the tiles are, then what they are, a few at a time. */
export type Progress =
  | { readonly found: readonly Quad[] }
  /** From this place in the list on. Null is not a tile after all. */
  | { readonly from: number; readonly read: readonly (FoundTile | null)[] };

/** The order to read them in, along the hand, so that it can be watched. */
function alongHand(quads: readonly Quad[]): Quad[] {
  const middles = quads.map(centerOf), spread = (way: 0 | 1) => {
    const all = middles.map((middle) => middle[way]);
    return Math.max(...all) - Math.min(...all);
  };
  const way = quads.length > 0 && spread(1) > spread(0) ? 1 : 0;
  return quads.toSorted((a, b) => centerOf(a)[way] - centerOf(b)[way]);
}

/** Few enough to see it going, and to keep memory down on a phone. */
const AT_ONCE = 4;

/** Find and name every face-up tile in a photo. */
export async function recognize(photo: ImageBitmap, area: Area | undefined, base: string, withFlowers: boolean, tell: (progress: Progress) => void): Promise<FoundTile[]> {
  const models = await loadModels(base);
  const flowers = withFlowers ? await loadFlowers(models.ort, base) : null;
  const seen = worthReading(area === undefined
    ? await findAnywhere(models, photo)
    : await findAll(models, photo, area, CLEAR_TILE));
  const quads = alongHand(seen.map(({ quad }) => quad));
  const faint = new Set(seen.filter((one) => one.faint).map(({ quad }) => quad));
  tell({ found: quads });
  if (quads.length === 0) return [];
  const pixels = pixelsAround(quads, photo);
  const out: FoundTile[] = [];
  // A whole table has many more, and nobody watches each of them.
  const step = Math.max(AT_ONCE, Math.ceil(quads.length / 8));
  for (let i = 0; i < quads.length; i += step) {
    const read = await name(models, flowers, pixels, quads.slice(i, i + step));
    tell({ from: i, read });
    out.push(...read.filter((tile) => tile !== null).map((tile) => (faint.has(tile.quad) ? { ...tile, faint: true } : tile)));
  }
  return out;
}

async function name({ ort, reader }: Models, flowers: InferenceSession | null, { image, x: left, y: top }: Pixels, quads: readonly Quad[]): Promise<(FoundTile | null)[]> {
  // Each tile is read both ways up, because the finder cannot tell which way that is.
  const one = 3 * CROP * CROP;
  const crops = new Float32Array(quads.length * 2 * one);
  quads.forEach((there, i) => {
    const quad = there.map(([x, y]): Point => [x - left, y - top]) as unknown as Quad;
    cropInto(crops, i * 2 * one, image, quad);
    cropInto(crops, (i * 2 + 1) * one, image, [quad[2], quad[3], quad[0], quad[1]]);
  });
  const input = { image: new ort.Tensor("float32", crops, [quads.length * 2, 3, CROP, CROP]) };
  const chances = async (session: InferenceSession) => {
    const logits = (await session.run(input))["classes"]!.data as Float32Array;
    const classes = logits.length / (quads.length * 2);
    return quads.map((_, i) => {
      const a = softmax(logits.slice(i * 2 * classes, (i * 2 + 1) * classes));
      const b = softmax(logits.slice((i * 2 + 1) * classes, (i * 2 + 2) * classes));
      return a.map((value, index) => (value + b[index]!) / 2);
    });
  };
  const likely = await chances(reader);
  const extra = flowers && (await chances(flowers));
  return quads.map((quad, i) => {
    const read = judge(likely[i]!, extra?.[i]);
    return read && { quad, ...read, edges: edgesOf(crops, i * 2 * one), face: faceOf(crops, i * 2 * one) };
  });
}
