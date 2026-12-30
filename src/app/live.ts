import { centerOf } from "../scan/geometry";
import type { Point, Quad } from "../scan/geometry";

/** A tile followed from one look at the live picture to the next, so its bracket can glide along. */
export interface Followed {
  readonly key: number;
  readonly quad: Quad;
  /** Looks in a row that missed it. A tile often blinks out for one of them. */
  readonly missed: number;
}

/** Looks to wait before a tile that is no longer found counts as gone. */
const PATIENCE = 2;

/** Match what was just found to what was there before. New tiles get new keys. */
export function follow(before: readonly Followed[], found: readonly Quad[], tile: number, nextKey: () => number): Followed[] {
  const left = new Set(before);
  const now = found.map((quad): Followed => {
    const [x, y] = centerOf(quad);
    let nearest: Followed | null = null, away = tile * 0.6;
    for (const old of left) {
      const [u, v] = centerOf(old.quad), distance = Math.hypot(x - u, y - v);
      if (distance < away) { away = distance; nearest = old; }
    }
    if (nearest) left.delete(nearest);
    return { key: nearest?.key ?? nextKey(), quad, missed: 0 };
  });
  return [...now, ...[...left].filter(({ missed }) => missed + 1 < PATIENCE).map((old) => ({ ...old, missed: old.missed + 1 }))];
}

interface Mark {
  /** Where its corners are drawn, on their way to `to`. */
  at: Point[];
  to: Quad;
  born: number;
  /** When it was lost, and starts to fade. */
  lost: number | null;
}

const GOLD = "255, 209, 102";
const POP = 300, FADE = 180, WAVE = 700;
/** Overshoots a little, like something heavy that snaps into place. */
const snap = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/**
 * Draws brackets that snap onto tiles in the live picture. It draws only while something moves,
 * because the camera and the reader are already hard work for a phone.
 */
export function brackets(canvas: HTMLCanvasElement, width: number, height: number) {
  const pen = canvas.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const marks = new Map<number, Mark>();
  let frame = 0, last = 0, wave = -Infinity;

  const draw = (now: number) => {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const box = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio);
    const w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    // Fitted just like the video beneath it.
    const scale = Math.min(w / width, h / height), left = (w - width * scale) / 2, top = (h - height * scale) / 2;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.lineCap = pen.lineJoin = "round";
    const pull = still ? 1 : 1 - Math.exp(-dt * 16);
    let moving = now - wave < WAVE;
    for (const [key, mark] of marks) {
      const age = still ? 1 : Math.max(0, Math.min(1, (now - mark.born) / POP));
      const gone = mark.lost === null ? 0 : still ? 1 : (now - mark.lost) / FADE;
      if (gone >= 1) { marks.delete(key); continue; }
      let off = 0;
      mark.at = mark.at.map(([x, y], i): Point => {
        const [u, v] = mark.to[i]!;
        off = Math.max(off, Math.abs(u - x), Math.abs(v - y));
        return [x + (u - x) * pull, y + (v - y) * pull];
      });
      if (age < 1 || gone > 0 || off * scale > 0.4) moving = true;
      const [cx, cy] = centerOf(mark.at as unknown as Quad), size = 1 + (1 - snap(age)) * 0.7 + gone * 0.25;
      // One after another, when several are new.
      if (!still && now < mark.born) { moving = true; continue; }
      const corners = mark.at.map(([x, y]): Point => [left + (cx + (x - cx) * size) * scale, top + (cy + (y - cy) * size) * scale]);
      // A glint that runs along the hand once it is complete.
      const glint = still ? 0 : Math.max(0, 1 - Math.abs((now - wave) / WAVE - 0.1 - (cx / width) * 0.8) * 7);
      const seen = 1 - gone;
      pen.beginPath();
      corners.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
      pen.closePath();
      pen.fillStyle = `rgba(255, 255, 255, ${(0.08 + (1 - age) * 0.6 + glint * 0.55) * seen})`;
      pen.fill();
      pen.beginPath();
      corners.forEach((corner, i) => {
        const part = ([x, y]: Point): Point => [corner[0] + (x - corner[0]) * 0.28, corner[1] + (y - corner[1]) * 0.28];
        const from = part(corners[(i + 3) % 4]!), to = part(corners[(i + 1) % 4]!);
        pen.moveTo(...from); pen.lineTo(...corner); pen.lineTo(...to);
      });
      // Dark beneath, so it shows on a white tile too.
      pen.lineWidth = 5 * dpr; pen.strokeStyle = `rgba(0, 0, 0, ${0.45 * seen})`; pen.stroke();
      pen.lineWidth = 2.5 * dpr; pen.strokeStyle = `rgba(${GOLD}, ${seen})`; pen.stroke();
    }
    if (moving) ask();
  };
  const ask = () => { frame ||= requestAnimationFrame(draw); };
  const wake = () => { if (!frame) last = performance.now(); ask(); };
  const resized = new ResizeObserver(wake);
  resized.observe(canvas);

  return {
    /** Gives how many tiles are new. */
    show(tiles: readonly Followed[]): number {
      const now = performance.now(), here = new Set(tiles.map(({ key }) => key));
      let fresh = 0;
      for (const { key, quad } of tiles) {
        const mark = marks.get(key);
        if (mark) { mark.to = quad; mark.lost = null; }
        else marks.set(key, { at: [...quad], to: quad, born: now + 28 * fresh++, lost: null });
      }
      for (const [key, mark] of marks) if (!here.has(key)) mark.lost ??= now;
      wake();
      return fresh;
    },
    /** Everything is in place. */
    glint() { wave = performance.now(); wake(); },
    stop() { cancelAnimationFrame(frame); resized.disconnect(); },
  };
}
