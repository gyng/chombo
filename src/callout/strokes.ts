import { EM } from "./lettering";

/** How far around a letter there is room for strokes that fly out, in letters. A sheet is a letter with that on every side. */
export const ROOM = 0.25;
/** The pause while the brush moves to the next stroke, as a length of its own. */
const LIFT = 0.16 * EM;

/**
 * Write a letter on a square canvas the way a hand would, stroke by stroke. The brushwork is the finished letter's own, seen
 * only where the brush has been. Gives a function that paints up to a share of the way, from 0 to 1.
 */
export function writer(canvas: HTMLCanvasElement, outline: string, strokes: readonly string[], color: string, glow: boolean) {
  const size = canvas.width, scale = size / (EM * (1 + ROOM * 2)), pen = canvas.getContext("2d", { willReadFrequently: !glow })!;
  const been = Object.assign(document.createElement("canvas"), { width: size, height: size }), trail = been.getContext("2d")!;
  const shape = new Path2D(outline);
  trail.lineCap = trail.lineJoin = "round";
  const x = (at: number) => (at + ROOM * EM) * scale, y = (at: number) => ((0.88 + ROOM) * EM - at) * scale;
  // Every short stretch of the way, and how far along the whole letter it starts.
  const steps: { from: number; long: number; a: readonly number[]; b: readonly number[] }[] = [];
  let whole = 0;
  for (const stroke of strokes) {
    const flat = stroke.split(" ").map(Number);
    for (let i = 3; i < flat.length; i += 3) {
      const a = flat.slice(i - 3, i), b = flat.slice(i, i + 3), long = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
      steps.push({ from: whole, long, a, b });
      whole += long;
    }
    whole += LIFT;
  }
  whole -= LIFT;
  let done = 0;
  return (share: number) => {
    const until = Math.min(1, share) * whole;
    let tip: readonly [number, number, number] | null = null;
    for (const { from, long, a, b } of steps) {
      if (from > until || from + long < done) continue;
      const mix = (t: number) => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as [number, number, number];
      const start = mix(Math.max(0, (done - from) / (long || 1))), end = mix(Math.min(1, (until - from) / (long || 1)));
      trail.lineWidth = (Math.max(start[2], end[2]) * 1.35 + 24) * scale;
      trail.beginPath();
      trail.moveTo(x(start[0]), y(start[1]));
      trail.lineTo(x(end[0]), y(end[1]));
      trail.stroke();
      if (from + long >= until) tip = end;
    }
    done = until;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalCompositeOperation = "source-over";
    pen.clearRect(0, 0, size, size);
    pen.drawImage(been, 0, 0);
    pen.globalCompositeOperation = "source-in";
    pen.setTransform(scale, 0, 0, -scale, x(0), y(0));
    pen.fillStyle = color;
    pen.fill(shape);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    if (tip && glow && share < 1) {
      // White hot where the brush is.
      const [cx, cy, r] = [x(tip[0]), y(tip[1]), (tip[2] * 1.2 + 120) * scale], light = pen.createRadialGradient(cx, cy, 0, cx, cy, r);
      light.addColorStop(0, "#fff");
      light.addColorStop(0.35, "#fff");
      light.addColorStop(1, "rgb(255 255 255 / 0)");
      pen.globalCompositeOperation = "source-atop";
      pen.fillStyle = light;
      pen.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  };
}
