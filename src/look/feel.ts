import { speakers, unlockSound } from "../sound/sound";

/**
 * Tiles behave like small, heavy blocks: they fly, land, bounce, click and
 * get swept off the table. Everything moves by transform and opacity, outside React.
 */
const KEY = "chombo.feel";
const on = () => localStorage.getItem(KEY) !== "off";
/** Whether tiles click and buzz. How they move only depends on the phone's reduced motion setting. */
export const savedFeel = on;
export const saveFeel = (next: boolean) => localStorage.setItem(KEY, next ? "on" : "off");
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const between = (from: number, to: number) => from + Math.random() * (to - from);

// ---- Sound: a block rings at a few high pitches that die within milliseconds. No files to fetch.

type Hit = "tile" | "table" | "key";
/** For each: pitch in Hz, loudness, and how fast it dies away. */
const MODES: Record<Hit, readonly (readonly [number, number, number])[]> = {
  tile: [[1870, 0.5, 95], [2940, 0.8, 130], [4380, 0.55, 190], [6350, 0.3, 270]],
  table: [[165, 0.9, 42], [410, 0.4, 75], [1870, 0.35, 120], [2940, 0.4, 170], [4380, 0.2, 240]],
  key: [[520, 0.5, 110], [1240, 0.45, 170], [2300, 0.18, 260]],
};
const rung = new Map<Hit, AudioBuffer>();
function ring(context: AudioContext, hit: Hit): AudioBuffer {
  const known = rung.get(hit);
  if (known) return known;
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * 0.09), rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    let value = Math.random() * 0.5 * Math.exp(-t * 1400);
    for (const [pitch, loud, decay] of MODES[hit]) value += loud * Math.exp(-t * decay) * Math.sin(2 * Math.PI * pitch * t);
    samples[i] = value * 0.4;
  }
  rung.set(hit, buffer);
  return buffer;
}

/** `force` from 0 to 1: a harder hit is louder and brighter. `x` is where on the screen, for stereo. */
function knock(hit: Hit, force: number, x = innerWidth / 2, delay = 0) {
  if (!on()) return;
  const context = unlockSound();
  const source = context.createBufferSource(), dull = context.createBiquadFilter(), gain = context.createGain(), pan = context.createStereoPanner();
  source.buffer = ring(context, hit);
  source.playbackRate.value = between(0.94, 1.07);
  dull.frequency.value = 1500 + force * 9000;
  gain.gain.value = 0.35 * force;
  pan.pan.value = Math.max(-0.6, Math.min(0.6, (x / innerWidth - 0.5) * 1.2));
  source.connect(dull).connect(gain).connect(pan).connect(speakers());
  source.start(context.currentTime + delay);
}
const buzz = (pattern: number | number[]) => { if (on()) navigator.vibrate?.(pattern); };
/** A click for something outside the page's own buttons. Silent until the first tap, as browsers insist. */
export function clack(hit: Hit, force: number, delay = 0) {
  if (!navigator.userActivation?.hasBeenActive) return;
  knock(hit, force, undefined, delay);
  if (delay === 0) buzz(8);
}

/** A note on a wooden bar, the pitch it is made at, in Hz. */
const BAR = 880;
let bar: AudioBuffer | null = null;
/** A few soft wooden notes, for something worth looking up for. Pitches in Hz, one after another. */
export function chime(notes: readonly number[], force: number) {
  if (!on() || !navigator.userActivation?.hasBeenActive) return;
  const context = unlockSound(), rate = context.sampleRate;
  if (!bar) {
    bar = context.createBuffer(1, Math.round(rate * 0.5), rate);
    const samples = bar.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      let value = 0;
      for (const [times, loud, decay] of [[1, 0.8, 11], [3.93, 0.22, 34], [9.2, 0.08, 90]] as const) value += loud * Math.exp(-t * decay) * Math.sin(2 * Math.PI * BAR * times * t);
      samples[i] = value * Math.min(1, t * 700) * 0.5;
    }
  }
  notes.forEach((note, i) => {
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = bar;
    source.playbackRate.value = note / BAR;
    gain.gain.value = force;
    source.connect(gain).connect(speakers());
    source.start(context.currentTime + i * 0.085);
  });
}

// ---- Movement

const STEP = 1 / 60;
const GRAVITY = 5200;

interface Fall {
  /** Where it starts, from where it ends, in pixels. */
  readonly x: number;
  readonly y: number;
  /** Its size at the start. It ends at 1. */
  readonly scale: number;
  /** How high above the table the flight peaks. */
  readonly height: number;
  readonly turn: number;
}

/** A thrown block: up and over under gravity, then smaller and smaller bounces while it settles flat. */
function flight({ x, y, scale, height, turn }: Fall) {
  let up = Math.sqrt(2 * GRAVITY * height), z = 0, time = 0, landed = 0, angle = turn, spin = -turn * 4;
  const air = (2 * up) / GRAVITY;
  const frames: Keyframe[] = [];
  const hits: { at: number; force: number }[] = [];
  while (time < 1) {
    const left = Math.max(0, 1 - time / air);
    frames.push({
      transform: `translate(${(x * left).toFixed(1)}px, ${(y * left - z).toFixed(1)}px) rotate(${angle.toFixed(2)}deg) scale(${(1 + (scale - 1) * left + z / 400).toFixed(3)})`,
    });
    if (landed >= 3 && Math.abs(angle) < 0.3 && Math.abs(spin) < 12) break;
    time += STEP;
    // Lying on the table pulls it flat, like a stiff, damped spring.
    if (landed > 0) spin += (-angle * 1400 - spin * 34) * STEP;
    angle += spin * STEP;
    if (landed >= 3) continue;
    up -= GRAVITY * STEP;
    z += up * STEP;
    if (z <= 0) {
      z = 0;
      up = -up * 0.36;
      landed++;
      hits.push({ at: time, force: 0.36 ** (landed - 1) });
    }
  }
  frames.push({ transform: "none" });
  return { frames, hits, duration: frames.length * STEP * 1000 };
}

/** Above everything else while it moves. Not one of the keyframes: animating that would keep the graphics chip from doing the work. */
function move(tile: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) {
  tile.style.zIndex = "5";
  tile.dataset["tumbling"] = "";
  const moving = tile.animate(frames, timing);
  moving.onfinish = moving.oncancel = () => {
    tile.style.zIndex = "";
    delete tile.dataset["tumbling"];
  };
}
/** Roll the block itself over in the air, for solid tiles. It ends lying as the styles have it. */
function roll(tile: HTMLElement, x: number, y: number, timing: KeyframeAnimationOptions) {
  if (!tile.querySelector("[data-solid]")) return;
  const lying = (dx: number, dy: number) => ({ transform: `perspective(600cqw) scale(0.96) rotateX(${15 + dx}deg) rotateY(${dy}deg)` });
  tile.querySelector("[data-block]")!.animate([lying(x, y), lying(0, 0)], timing);
}

type Arrival = { readonly how: "place"; readonly from: DOMRect } | { readonly how: "lift"; readonly from: (name: string) => DOMRect | null } | { readonly how: "deal" | "turn" };
let coming: Arrival | null = null;
let forget = 0;
function expect(arrival: Arrival) {
  coming = arrival;
  clearTimeout(forget);
  // Anything that shows up later came some other way.
  forget = window.setTimeout(() => (coming = null), 400);
}
/** The next tile to appear was picked up here. */
export const pickedUp = (from: Element) => expect({ how: "place", from: from.getBoundingClientRect() });
/** The next tiles to appear are dealt, one after another. */
export const dealt = () => expect({ how: "deal" });
/** The next tiles to appear come out of a photo. `from` says where one with this name is, once for each there is. */
export const lifted = (from: (name: string) => DOMRect | null) => expect({ how: "lift", from });
/** The next tile to appear is another one turned over. */
export const turned = () => expect({ how: "turn" });

let landing: HTMLElement[] = [];
/** Call when a tile is put on the page. */
export function land(tile: HTMLElement) {
  if (!coming) return;
  // All measured first and then all moved, still before anything is painted.
  if (landing.push(tile) === 1) queueMicrotask(() => {
    const tiles = landing, arrival = coming;
    landing = [];
    if (!arrival) return;
    const places = tiles.map((one) => one.getBoundingClientRect());
    const moving = !still();
    tiles.forEach((one, i) => {
      const to = places[i]!, x = to.left + to.width / 2;
      if (arrival.how === "turn") {
        knock("tile", 0.7, x);
        buzz(8);
        if (moving && one.querySelector("[data-solid]")) {
          move(one, [{ transform: "translateY(-14px)" }, { transform: "none" }], { duration: 480, easing: "ease-out" });
          roll(one, 0, -180, { duration: 420, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" });
        } else if (moving) move(one,
          [{ transform: "perspective(300px) translateY(-14px) rotateY(-90deg)" }, { transform: "none" }],
          { duration: 480, easing: getComputedStyle(one).getPropertyValue("--bouncy") || "ease-out" },
        );
        return;
      }
      const from = arrival.how === "place" ? arrival.from : arrival.how === "lift" ? arrival.from(one.dataset["name"] ?? "") : null;
      const { frames, hits, duration } = flight(from ? {
        // A called set is several tiles from the one that was tapped.
        x: from.left + from.width / 2 - x, y: from.top + from.height / 2 - to.top - to.height / 2,
        scale: from.width / to.width, height: arrival.how === "lift" ? 70 : 46, turn: between(5, 14) * (Math.random() < 0.5 ? -1 : 1),
      } : { x: 0, y: -10, scale: 1.05, height: 14, turn: between(-7, 7) });
      const wait = i * (from ? 40 : 24);
      if (moving) move(one, from ? frames : [{ ...frames[0], opacity: 0 }, ...frames.slice(1)], { duration, delay: wait, fill: "backwards" });
      // Over once, or tipped a little when dealt, and flat again when it lands.
      if (moving) roll(one, from ? -360 : -50, from ? between(-30, 30) : between(-25, 25), { duration: (hits[0]?.at ?? 0.2) * 1000, delay: wait, fill: "backwards", easing: "cubic-bezier(0.3, 0.6, 0.6, 1)" });
      for (const { at, force } of moving ? hits.slice(0, 2) : [{ at: 0, force: 1 }]) knock("table", force * (from ? 0.9 : 0.5), x, at + wait / 1000);
    });
    buzz(arrival.how !== "place" ? tiles.flatMap(() => [5, 19]) : 10);
  });
}

/** Send a copy of each tile off the screen. The tiles themselves are about to go. */
function sweep(tiles: Iterable<Element>, launch: (i: number) => { vx: number; vy: number; spin: number; pull: number }) {
  if (still()) return;
  const all = [...tiles].slice(0, 24).map((tile) => [tile, tile.getBoundingClientRect()] as const)
    .filter(([, { bottom, top }]) => bottom > 0 && top < innerHeight);
  const table = document.querySelector(".radix-themes") ?? document.body;
  all.forEach(([tile, { left, top, width, height }], i) => {
    const ghost = tile.cloneNode(true) as HTMLElement;
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.dataset["tumbling"] = "";
    Object.assign(ghost.style, {
      position: "fixed", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, margin: 0, zIndex: 30, pointerEvents: "none",
    });
    table.append(ghost);
    const { vx, vy, spin, pull } = launch(i);
    ghost.querySelector("[data-block]")?.animate([{}, { transform: `perspective(600cqw) scale(0.96) rotateX(${between(-540, 540)}deg) rotateY(${between(-420, 420)}deg)` }], { duration: ghost.matches("[data-solid]") ? 620 : 0, fill: "forwards" });
    const frames = Array.from({ length: 13 }, (_, step): Keyframe => {
      const t = (step / 12) * 0.62;
      return {
        transform: `translate(${(vx * t).toFixed(1)}px, ${(vy * t + (pull * t * t) / 2).toFixed(1)}px) rotate(${(spin * t).toFixed(1)}deg)`,
        opacity: step < 8 ? 1 : (12 - step) / 4,
      };
    });
    const gone = ghost.animate(frames, { duration: 620, fill: "forwards" });
    gone.onfinish = gone.oncancel = () => ghost.remove();
  });
}
/** Discard: slid away across the table. */
export function thrown(tiles: Iterable<Element>) {
  sweep(tiles, () => ({ vx: between(-160, 160), vy: -900, spin: between(-260, 260), pull: 900 }));
  knock("tile", 0.8);
  knock("table", 0.7, innerWidth / 2, 0.16);
  buzz([8, 90, 14]);
}
/** Clear: the whole hand tumbles off. */
export function swept(tiles: Iterable<Element>) {
  sweep(tiles, () => ({ vx: between(-260, 260), vy: between(-620, -240), spin: between(-420, 420), pull: 5200 }));
  for (let i = 0; i < 9; i++) knock("tile", between(0.25, 0.7), between(0, innerWidth), i * 0.03 + between(0, 0.025));
  buzz([6, 20, 6, 20, 6, 20, 10]);
}
/** The score comes down like a stamp. */
export function stamped() {
  knock("table", 1, innerWidth / 2, 0.09);
  buzz([0, 90, 22]);
  if (still()) return;
  // The hand it came from jumps for it, the winning tile highest.
  document.querySelectorAll<HTMLElement>("[data-hand] [data-loose] [data-tile]").forEach((tile, i) => {
    const wins = tile.closest("[data-wins=true]") !== null, up = wins ? 18 : 8;
    move(tile, [{ transform: "none" }, { transform: `translateY(${-up}px) rotate(${wins ? 6 : -3}deg) scale(${wins ? 1.12 : 1.03})`, offset: 0.4 }, { transform: "translateY(1px)", offset: 0.8 }, { transform: "none" }],
      { duration: wins ? 460 : 320, delay: 100 + i * 24, easing: "ease-out" });
    roll(tile, wins ? -360 : -32, 0, { duration: wins ? 560 : 340, delay: 100 + i * 24, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" });
    if (i % 2 === 0 || wins) knock("tile", wins ? 0.7 : 0.18, undefined, 0.3 + i * 0.024);
  });
}

// ---- Under the finger

/** Lean a tile towards the finger, and click whatever is tapped. The rest of the press is in the styles. */
export function watchFingers() {
  const pressed = (event: Event) => {
    const button = (event.target as Element).closest?.<HTMLElement>("button, [role^=menuitem], [role=option]");
    return button && !button.matches(":disabled, [data-disabled]") ? button : null;
  };
  addEventListener("pointerdown", (event) => {
    const button = pressed(event);
    if (!button?.querySelector("[data-tile]")) return;
    const { left, top, width, height } = button.getBoundingClientRect();
    button.style.setProperty("--lean-x", (0.5 - (event.clientY - top) / height).toFixed(2));
    button.style.setProperty("--lean-y", ((event.clientX - left) / width - 0.5).toFixed(2));
  }, { passive: true });
  // On the tap and not the touch, or scrolling past would click too.
  addEventListener("click", (event) => {
    const button = pressed(event);
    if (!button || !event.isTrusted) return;
    const tile = button.querySelector("[data-tile]") !== null;
    knock(tile ? "tile" : "key", tile ? 0.5 : 0.45, event.clientX || undefined);
    buzz(5);
  }, { capture: true, passive: true });
}
