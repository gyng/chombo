import { centerOf } from "../scan/geometry";
import type { Point, Quad } from "../scan/geometry";
import type { Glimpse, Known } from "../scan/recognize";
import { tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { outlineOf, UNDER } from "./outline";

/** A tile followed from one look at the live picture to the next, so that what is drawn on it can glide along. */
export interface Followed {
  readonly key: number;
  readonly quad: Quad;
  /** Looks in a row that missed it. A tile often blinks out for one of them. */
  readonly missed: number;
  /** What it was read as so far, and how surely. Older looks count for less. */
  readonly votes: readonly { readonly tile: Tile; readonly weight: number }[];
  /** Looks since it was last read. */
  readonly waited: number;
}

/** Looks to wait before a tile that is no longer found counts as gone. */
const PATIENCE = 2;
/** How much of what earlier looks said is left after another. */
const MEMORY = 0.6;
/** Name a tile only once it has this much going for it, and this share of it all. */
const ENOUGH = 0.6, SHARE = 0.65;

const weigh = (votes: Followed["votes"]) => votes.reduce((sum, { weight }) => sum + weight, 0);

function vote(votes: Followed["votes"], read: Glimpse["read"]): Followed["votes"] {
  const older = votes.map(({ tile, weight }) => ({ tile, weight: weight * MEMORY })).filter(({ weight }) => weight > 0.02);
  if (!read) return older;
  const same = older.find(({ tile }) => tileName(tile) === tileName(read.tile));
  return [...older.filter((one) => one !== same), { tile: read.tile, weight: (same?.weight ?? 0) + read.confidence }].sort((a, b) => b.weight - a.weight);
}

/** What a tile is, or null while that is not clear yet. */
export function nameOf({ votes }: Followed): Tile | null {
  const [first] = votes;
  return first && first.weight >= ENOUGH && first.weight >= weigh(votes) * SHARE ? first.tile : null;
}

/** For the reader, which turns to those it knows least about, and to each again now and then. */
export const knownOf = (followed: readonly Followed[]): Known[] =>
  followed.map(({ quad, votes, waited }) => ({ at: centerOf(quad), settled: weigh(votes) - waited * 0.1 }));

/** Match what was just found to what was there before. New tiles get new keys. */
export function follow(before: readonly Followed[], found: readonly Glimpse[], tile: number, nextKey: () => number): Followed[] {
  const left = new Set(before);
  const now = found.map(({ quad, read }): Followed => {
    const [x, y] = centerOf(quad);
    let nearest: Followed | null = null, away = tile * 0.6;
    for (const old of left) {
      const [u, v] = centerOf(old.quad), distance = Math.hypot(x - u, y - v);
      if (distance < away) { away = distance; nearest = old; }
    }
    if (nearest) left.delete(nearest);
    const votes = nearest?.votes ?? [];
    return {
      key: nearest?.key ?? nextKey(), quad, missed: 0,
      votes: read === undefined ? votes : vote(votes, read), waited: read === undefined ? (nearest?.waited ?? 0) + 1 : 0,
    };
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
  /** What it was read as, and since when. The border goes once there is something better to show. */
  name: string | null;
  named: number;
}

/** How the tiles that were read are drawn. */
export interface Art {
  readonly urlOf: (name: string) => string;
  readonly face: string;
}

const GOLD = "255, 209, 102";
const POP = 300, FADE = 180, WAVE = 700;
/** Overshoots a little, like something heavy that snaps into place. */
const snap = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/**
 * Draws a border that snaps onto each tile found in the live picture, until it is read. Then the tile it
 * was read as stands beside it instead, so a mistake shows before the photo is taken. It draws only while something moves,
 * because the camera and the reader are already hard work for a phone.
 */
export function brackets(canvas: HTMLCanvasElement, width: number, height: number, { urlOf, face }: Art) {
  const pen = canvas.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const marks = new Map<number, Mark>();
  let frame = 0, last = 0, wave = -Infinity;
  const pictures = new Map<string, HTMLImageElement>();
  const pictureOf = (name: string) => {
    let picture = pictures.get(name);
    if (!picture) {
      pictures.set(name, picture = new Image());
      picture.onload = () => wake();
      picture.src = urlOf(name);
    }
    return picture.complete && picture.naturalWidth > 0 ? picture : null;
  };

  /** The tile it was read as: above it, or below if something is there, or on it if there is no other place. */
  const stand = (name: string, corners: readonly Point[], others: readonly (readonly Point[])[], h: number, pop: number, seen: number, dpr: number) => {
    const picture = pictureOf(name);
    if (!picture) return false;
    const ys = corners.map(([, y]) => y), top = Math.min(...ys), bottom = Math.max(...ys);
    const [x, y] = centerOf(corners as unknown as Quad);
    const [a, b, c] = corners as unknown as Quad;
    const wide = Math.min(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1])) * 0.86, high = wide * 1.33, gap = 3 * dpr;
    const free = (at: number) => at - high / 2 > 0 && at + high / 2 < h && !others.some((other) => {
      const [u, v] = centerOf(other as unknown as Quad), tall = other.map(([, y]) => y);
      return Math.abs(u - x) < wide * 0.7 && Math.abs(v - at) < (Math.max(...tall) - Math.min(...tall) + high) / 2 * 0.9;
    });
    const at = [top - gap - high / 2, bottom + gap + high / 2].find(free) ?? y;
    const size = 1 + (1 - snap(pop)) * 0.6;
    pen.save();
    pen.globalAlpha = seen * Math.min(1, pop * 2);
    pen.translate(x, at);
    pen.scale(size, size);
    pen.beginPath();
    pen.roundRect(-wide / 2, -high / 2, wide, high, wide * 0.12);
    pen.fillStyle = face;
    pen.fill();
    pen.lineWidth = dpr;
    pen.strokeStyle = "rgba(0, 0, 0, 0.55)";
    pen.stroke();
    pen.drawImage(picture, -wide * 0.42, -high * 0.43, wide * 0.84, high * 0.86);
    pen.restore();
    return true;
  };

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
    pen.lineJoin = "round";
    const pull = still ? 1 : 1 - Math.exp(-dt * 16);
    let moving = now - wave < WAVE;
    const placed = new Map([...marks].map(([key, { to }]) => [key, to.map(([x, y]): Point => [left + x * scale, top + y * scale])]));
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
      const pop = mark.name === null ? 0 : still ? 1 : Math.min(1, (now - mark.named) / POP);
      if (mark.name !== null && pop < 1) moving = true;
      const stands = mark.name !== null && stand(mark.name, corners, [...placed].flatMap(([other, at]) => (other === key ? [] : [at])), h, pop, seen, dpr);
      if (stands && pop === 1 && glint === 0) continue;
      const { line, thick } = outlineOf(corners, 1.5 * dpr), path = new Path2D(line), fresh = 1 - age;
      // Read by now, it only lights up when the whole hand does.
      const bare = stands ? Math.max(1 - pop, glint) : 1;
      pen.fillStyle = `rgba(255, 236, 190, ${(0.05 + fresh * 0.6 + glint * 0.55) * seen * bare})`;
      pen.fill(path);
      const stroke = (width: number, color: string) => { pen.lineWidth = width; pen.strokeStyle = color; pen.stroke(path); };
      // A soft glow, a dark edge that shows on a white tile, then the line itself.
      stroke(thick * 3, `rgba(${GOLD}, ${(0.12 + fresh * 0.3 + glint * 0.4) * seen * bare})`);
      stroke(thick * UNDER, `rgba(60, 32, 0, ${0.5 * seen * bare})`);
      stroke(thick, `rgba(${glint > 0.3 ? "255, 246, 220" : GOLD}, ${seen * bare})`);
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
      for (const tile of tiles) {
        const { key, quad } = tile, mark = marks.get(key), is = nameOf(tile), name = is && tileName(is);
        if (mark) {
          mark.to = quad; mark.lost = null;
          if (name !== mark.name) { mark.name = name; mark.named = now; }
        }
        else marks.set(key, { at: [...quad], to: quad, born: now + 28 * fresh++, lost: null, name, named: now });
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
