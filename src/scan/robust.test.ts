import { afterEach, expect, test, vi } from "vitest";
import { blurry } from "./blur";
import type { Quad } from "./geometry";
import { withoutGhosts } from "./ghosts";
import { steady } from "./guide";
import { closerLook } from "./recognize";
import type { FoundTile } from "./recognize";
import { sizeFor } from "./scan";

const tileAt = (x: number, y: number, width: number): Quad => [[x, y], [x + width, y], [x + width, y + width * 1.4], [x, y + width * 1.4]];
const row = (width: number, count = 14, x = 1000, y = 1000) => Array.from({ length: count }, (_, i) => tileAt(x + i * width, y, width));
const crisp = (...edges: number[]): FoundTile => ({ quad: tileAt(0, 0, 10), guesses: [{ tile: { kind: 0, red: false }, confidence: 1 }], edges });

test("tiles that are small in the photo get a closer look, with room for ones that were missed", () => {
  const { tile, region } = closerLook(row(67, 6), 4032, 3024)!;
  expect(tile).toBeCloseTo(67);
  expect(region.x).toBeLessThanOrEqual(1000 - 67 * 8);
  expect(region.x + region.width).toBeGreaterThanOrEqual(1000 + 67 * 14);
  expect(closerLook(row(240), 4032, 3024)).toBeNull();
  // It was never shrunk, so there is nothing more to see.
  expect(closerLook(row(30), 1000, 800)).toBeNull();
});

test("a photo where nothing was found is searched for tiny tiles, unless it is small itself", () => {
  expect(closerLook([], 4032, 3024)?.region).toEqual({ x: 0, y: 0, width: 4032, height: 3024 });
  expect(closerLook([], 1200, 900)).toBeNull();
});

test("a photo is never opened larger than Safari can draw", () => {
  expect(sizeFor(4032, 3024)).toEqual({ width: 4032, height: 3024 });
  for (const [width, height] of [[5712, 4284], [8064, 6048], [16000, 1200]] as const) {
    const size = sizeFor(width, height);
    expect(size.width * size.height).toBeLessThanOrEqual(16_777_216);
    expect(size.width / size.height).toBeCloseTo(width / height, 2);
  }
});

test("a photo is blurry when most tiles are softer than they should be in some direction", () => {
  const as = (kind: number, ...edges: number[]): FoundTile => ({ ...crisp(...edges), guesses: [{ tile: { kind, red: false }, confidence: 1 }] });
  const clear = [as(0, 0.28, 0.47, 0.53, 0.52), as(9, 0.54, 0.67, 0.69, 0.67)];
  expect(blurry(clear)).toBe(false);
  // Shaken sideways.
  expect(blurry([as(0, 0.12, 0.44, 0.45, 0.44), as(9, 0.2, 0.6, 0.5, 0.5)])).toBe(true);
  expect(blurry([as(9, 0.2, 0.3, 0.3, 0.3), ...clear])).toBe(false);
  // Two of bamboo is soft downwards in the clearest photo.
  expect(blurry([as(19, 0.35, 0.21, 0.41, 0.39), as(19, 0.35, 0.21, 0.41, 0.39)])).toBe(false);
  expect(blurry([])).toBe(false);
});

test("patches of table that pass for a tile are left out, but never one beside the hand", () => {
  const found = (quad: Quad, confidence: number): FoundTile => ({ quad, guesses: [{ tile: { kind: 0, red: false }, confidence }] });
  const hand = row(200, 10).map((quad) => found(quad, 0.95));
  const atEdge = found(tileAt(0, 300, 200), 0.48), tiny = found(tileAt(500, 2500, 120), 0.4);
  const cutTile = found(tileAt(3000, 1000, 120), 0.3), doubtful = found(tileAt(3600, 1000, 200), 0.4), sure = found(tileAt(0, 2000, 200), 0.9);
  expect(withoutGhosts([...hand, atEdge, tiny, cutTile, doubtful, sure], 4032, 3024)).toEqual([...hand, cutTile, doubtful, sure]);
  // With nothing certain in the photo, there is nothing to judge by.
  expect(withoutGhosts([atEdge, tiny], 4032, 3024)).toHaveLength(2);
});

test("the picture is steady while tiles stay within half a tile", () => {
  const before = row(100);
  expect(steady(before, row(100, 14, 1030, 1020), 100)).toBe(true);
  expect(steady(before, row(100, 14, 1000, 1080), 100)).toBe(false);
  expect(steady([], before, 100)).toBe(false);
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });

test("a reader that stops without a word is replaced, and the photo fails instead of hanging", async () => {
  vi.useFakeTimers();
  const made: { onmessage?: (event: unknown) => void; ended: boolean }[] = [];
  vi.stubGlobal("Worker", class {
    ended = false;
    onmessage?: (event: unknown) => void;
    constructor() { made.push(this); }
    postMessage({ id }: { id: number }) { queueMicrotask(() => this.onmessage?.({ data: { id, begun: true } })); }
    terminate() { this.ended = true; }
  });
  vi.stubGlobal("document", { baseURI: "http://localhost/", documentElement: {} });
  const { recognize } = await import("./reader");
  const outcome = recognize({} as ImageBitmap, undefined, false).then(() => "read", () => "failed");
  await vi.advanceTimersByTimeAsync(61_000);
  expect(await outcome).toBe("failed");
  expect(made[0]!.ended).toBe(true);
  void recognize({} as ImageBitmap, undefined, false).catch(() => {});
  expect(made).toHaveLength(2);
});

const visit = async ({ alone = true, note = null as string | null, hardware = 8, shares = true } = {}) => {
  vi.resetModules();
  const kept = new Map<string, string>(note ? [["chombo.cores", note]] : []);
  const leave: (() => void)[] = [];
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) });
  vi.stubGlobal("crossOriginIsolated", alone);
  vi.stubGlobal("navigator", { hardwareConcurrency: hardware });
  vi.stubGlobal("addEventListener", (_: string, listener: () => void) => leave.push(listener));
  vi.stubGlobal("WebAssembly", { Memory: class { buffer = new SharedArrayBuffer(1); constructor() { if (!shares) throw new RangeError("Out of memory"); } } });
  return { ...(await import("./cores")), note: () => kept.get("chombo.cores") ?? null, leave: () => leave.forEach((go) => go()) };
};

test("several cores are used only where they can be", async () => {
  expect((await visit()).cores()).toBe(4);
  expect((await visit({ hardware: 4 })).cores()).toBe(2);
  expect((await visit({ hardware: 1 })).cores()).toBe(1);
  expect((await visit({ alone: false })).cores()).toBe(1);
  expect((await visit({ shares: false })).cores()).toBe(1);
});

test("a phone that closed the page while reading gets one core next time, for good", async () => {
  const first = await visit();
  first.trying();
  expect(first.note()).toBe("trying");
  const second = await visit({ note: "trying" });
  expect(second.cores()).toBe(1);
  expect(second.note()).toBe("one");
  expect((await visit({ note: "one" })).cores()).toBe(1);
});

test("leaving, getting ready and a lost signal are not held against it", async () => {
  const left = await visit();
  left.trying(); left.leave();
  expect(left.note()).toBe(null);
  const ready = await visit();
  ready.trying(); ready.coped(false);
  expect(ready.note()).toBe(null);
  const lost = await visit();
  lost.trying(); lost.failed(false);
  expect([lost.cores(), lost.note()]).toEqual([1, null]);
  const read = await visit();
  read.trying(); read.coped(true); read.trying();
  expect(read.note()).toBe("fine");
});
