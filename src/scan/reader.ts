import { t } from "../i18n/i18n";
import type { Point, Quad } from "./geometry";
import type { Area, FoundTile, Glimpse, Known, Progress } from "./recognize";
import type { Ask } from "./worker";
import { coped, cores, failed, trying } from "./cores";

interface Waiting {
  readonly done: (result: never) => void;
  readonly fail: (error: Error) => void;
  readonly tell?: ((progress: Progress) => void) | undefined;
  readonly photo: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/** A phone short of memory can stop the worker without a word. No photo takes this long. */
const STUCK = 60_000;

let worker: Worker | null = null;
let count = 0;
const waiting = new Map<number, Waiting>();

function start(): Worker {
  const started = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  started.onmessage = ({ data }: MessageEvent<{ id: number; result: never; error?: string; begun?: boolean; progress?: Progress }>) => {
    const asked = waiting.get(data.id);
    if (!asked) return;
    if (data.progress) return asked.tell?.(data.progress);
    if (data.begun) {
      asked.timer = setTimeout(() => stop(t("The reader stopped.")), STUCK);
      return;
    }
    const { done, fail } = asked;
    clearTimeout(asked.timer);
    waiting.delete(data.id);
    if (data.error === undefined) {
      if (asked.photo || waiting.size === 0) coped(asked.photo);
      done(data.result);
    } else {
      // Several cores may be the trouble, or just a lost signal. Either way the next one starts afresh on one.
      if (failed(/memory|thread|worker/i.test(data.error))) stop(data.error);
      fail(new Error(data.error));
    }
  };
  // It never started, or died. Let the next photo try afresh.
  const stop = (why: string) => {
    started.terminate();
    failed(true);
    if (worker === started) worker = null;
    for (const { fail, timer } of waiting.values()) { clearTimeout(timer); fail(new Error(why)); }
    waiting.clear();
  };
  started.onerror = (event) => stop(event.message || t("The reader stopped."));
  return started;
}

function ask<T>(job: Ask["job"], photo: ImageBitmap | null, area: Area | undefined, flowers = false, tell?: (progress: Progress) => void, live?: Ask["live"]): Promise<T> {
  worker ??= start();
  const id = ++count;
  trying();
  const reply = new Promise<T>((done, fail) => waiting.set(id, { done, fail, tell, photo: job === "recognize" }));
  worker.postMessage({ id, job, photo, area, base: document.baseURI, flowers, live, cores: cores() } satisfies Ask, photo ? [photo] : []);
  return reply;
}

/** Find and name every tile. The photo is handed over and cannot be used afterwards. */
export const recognize = (photo: ImageBitmap, area: Area | undefined, flowers: boolean, tell?: (progress: Progress) => void) => ask<FoundTile[]>("recognize", photo, area, flowers, tell);

/** Get the models ready while somebody is still lining up or choosing a photo. */
export const warm = (flowers: boolean) => void ask("warm", null, undefined, flowers).catch(() => { /* The photo itself will try again, and say so. */ });

/** The same, if that needs no download, so that the first scan doesn't wait for it. */
export async function warmIfKept(flowers: boolean) {
  const kept = await globalThis.caches?.match(new URL(`models/reader.onnx?v=${__MODELS__}`, document.baseURI).href).catch(() => undefined);
  if (kept) warm(flowers);
}

/** How wide a tile is in the live picture: enough to count them, at about half the work, and enough to read them. */
const LIVE_TILE = 32, READ_TILE = 64;
let small: OffscreenCanvas | null = null;

/** Find the tiles in a live picture, and read a few of them each time unless `known` is null. */
export async function find(video: HTMLVideoElement, { tile, region }: Area, known: readonly Known[] | null): Promise<Glimpse[]> {
  const scale = Math.min(1, (known ? READ_TILE : LIVE_TILE) / tile);
  // Shrunk before it is copied. A phone can run out of memory copying whole 4K pictures.
  small ??= new OffscreenCanvas(1, 1);
  small.width = Math.round(region.width * scale);
  small.height = Math.round(region.height * scale);
  const context = small.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(video, region.x, region.y, region.width, region.height, 0, 0, small.width, small.height);
  const found = await ask<Glimpse[]>("find", small.transferToImageBitmap(), undefined, false, undefined, {
    scale: Math.min(1, LIVE_TILE / (tile * scale)),
    known: known && known.map(({ at: [x, y], settled }) => ({ at: [(x - region.x) * scale, (y - region.y) * scale], settled })),
  });
  return found.map((one) => ({ ...one, quad: one.quad.map(([x, y]): Point => [region.x + x / scale, region.y + y / scale]) as unknown as Quad }));
}
