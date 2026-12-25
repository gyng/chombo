import { t } from "../i18n/i18n";
import type { TileStyle } from "../look/tile-styles";
export const LOOKS = [["sprite", t("Pixel art")], ["real", t("Realistic")], ["vector", t("Vector tube")], ["cockpit", t("Black glass")], ["crt", "CRT"]] as const;
export const COLORS = [["jade", t("Jade")], ["crimson", t("Crimson")], ["gold", t("Gold")], ["neon", t("Neon")], ["ocean", t("Ocean")]] as const;
/** The main button beside it. */
export const ACCENTS: Record<(typeof COLORS)[number][0], readonly [color: string, text: string]> = {
  jade: ["#ffb03a", "#1c0f00"], crimson: ["#d81f35", "#fff"], gold: ["#f3b632", "#201400"], neon: ["#ff4fd4", "#22001a"], ocean: ["#36b3ff", "#001a2b"],
};
export const ENERGIES = [["still", t("Still")], ["calm", t("Calm")], ["lively", t("Lively")], ["wild", t("Wild")]] as const;
/** Things it can be told to do. */
export const MOVES = [
  ["fire", t("Breathe fire")], ["snack", t("Catch a tile")], ["scatter", t("Scatter tiles")], ["loop", t("Loop the loop")], ["whirl", t("Whirl")], ["nap", t("Nap")], ["grow", t("New dragon")],
] as const;
export type Move = (typeof MOVES)[number][0] | "pulse" | "strike";

export interface DragonStyle {
  readonly look: (typeof LOOKS)[number][0];
  readonly colors: (typeof COLORS)[number][0];
  readonly energy: (typeof ENERGIES)[number][0];
  /** Which dragon: its horns, coils and markings all follow from this number. */
  readonly seed: number;
}
const KEY = "chombo.dragon";
const FIRST: DragonStyle = { look: "real", colors: "jade", energy: "lively", seed: 7 };
export function savedDragon(): DragonStyle {
  try {
    const { look, colors, energy, seed, chosen } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<DragonStyle & { chosen: boolean }>;
    return {
      // Pixel art used to be saved without anyone choosing it.
      look: LOOKS.find(([id]) => id === look && (chosen || id !== "sprite"))?.[0] ?? FIRST.look,
      colors: COLORS.find(([id]) => id === colors)?.[0] ?? FIRST.colors,
      energy: ENERGIES.find(([id]) => id === energy)?.[0] ?? FIRST.energy,
      seed: Number.isInteger(seed) ? seed! : FIRST.seed,
    };
  } catch {
    return FIRST;
  }
}
export const saveDragon = (style: DragonStyle) => localStorage.setItem(KEY, JSON.stringify({ ...style, chosen: true }));

/** Whose faces its tiles wear, too. */
export type Dressed = DragonStyle & { readonly tiles: TileStyle };

/** What it tells the page, for sound, touch and testing. */
export type News =
  | ["shown"] | ["broken", reason?: string] | ["pace", frames: number, quality: number] | ["grown", seed: number]
  | ["tile"] | ["held"] | ["gulp"] | ["bite"] | ["purr"] | ["startle"] | ["rattle", tiles: number] | ["burn", tiles: number] | ["roar", force: number];

export interface Dragon {
  readonly set: (wants: Partial<Dressed> & { readonly paused?: boolean }) => void;
  readonly move: (move: Move | "roar", force?: number) => void;
  readonly touch: (kind: "point" | "tilt" | "down" | "drag" | "up" | "cancel", ...values: number[]) => void;
  readonly close: () => void;
}

/** The page's color behind it, which it dissolves in from. The same as --night in dragon.module.css. */
const NIGHT = [5 / 255, 7 / 255, 12 / 255];

interface Places {
  /** For the sky, behind whatever the page puts in the middle. */
  readonly behind: HTMLElement;
  /** For the dragon itself. */
  readonly front: HTMLElement;
}

/** Put a dragon on the page. It arrives when it is ready, and nothing waits for it. `tame` is for win callouts: it does only what it is told. */
export function openDragon({ behind, front }: Places, style: Dressed, onNews: (...news: News) => void, tame = false): Dragon {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wanted = <T extends Partial<Dressed>>(next: T) => (calm ? { ...next, energy: "still" } : next);
  const canvases: HTMLCanvasElement[] = [];
  const size = () => ({ w: behind.clientWidth, h: behind.clientHeight, dpr: devicePixelRatio });
  let worker: Worker | null = null;
  let started = false;
  const waiting: unknown[][] = [];
  const send = (...job: unknown[]) => (started ? worker?.postMessage(job) : void waiting.push(job));
  const watcher = new ResizeObserver(() => send("set", size()));
  const giveUp = (reason?: string) => {
    if (reason) console.warn("No live dragon here, so a picture is shown.", reason);
    watcher.disconnect();
    worker?.terminate();
    worker = null;
    for (const canvas of canvases) canvas.remove();
    onNews("broken", reason);
  };
  const begin = () => {
    const hand = (into: HTMLElement) => {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      into.append(canvas);
      canvases.push(canvas);
      return canvas.transferControlToOffscreen();
    };
    const parts = { back: hand(behind), glass: hand(behind), front: hand(front) };
    worker!.postMessage(["start", { canvases: parts, night: NIGHT, wants: { ...wanted(style), ...size(), tame, paused: false, base: document.baseURI } }], Object.values(parts));
    started = true;
    for (const job of waiting.splice(0)) send(...job);
    watcher.observe(behind);
  };
  try {
    if (!("transferControlToOffscreen" in HTMLCanvasElement.prototype)) throw new Error("no canvas for workers");
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "dragon" });
    worker.onerror = (event) => giveUp(event.message || "it did not load");
    worker.onmessage = ({ data }: MessageEvent<News | ["able"]>) => {
      // It may be answering a page that has moved on.
      if (!worker) return;
      if (data[0] === "able") begin();
      else if (data[0] === "broken") giveUp(data[1] ?? "no WebGL");
      else onNews(...data);
    };
    worker.postMessage(["probe"]);
  } catch (error) {
    // After this returns, so whoever asked is ready to hear it.
    queueMicrotask(() => giveUp(String(error)));
  }
  return {
    set: (wants) => send("set", wanted(wants)),
    move: (move, force) => send("move", move, force),
    touch: (kind, ...values) => send(kind, ...values),
    close() {
      watcher.disconnect();
      for (const canvas of canvases) canvas.remove();
      // It gives the graphics memory back before it stops.
      worker?.postMessage(["close"]);
      worker = null;
    },
  };
}
