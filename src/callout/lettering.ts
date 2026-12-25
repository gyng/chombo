import { ExtrudeGeometry, Path, Shape, ShapeGeometry, Vector2 } from "three";
import painted from "./letters.json";

/** The outlines count upward, in units of this many to a letter. */
export const EM = painted.unitsPerEm;
const POWERS: readonly Readonly<Record<string, string | undefined>>[] = painted.powers;

/** How hard the brush is pressed for a win of this size, up to 5 for a yakuman. */
export const powerOf = (tier: number) => Math.max(0, tier - 1);

/** The outline of each letter, from tools/make_callout_letters.py. Words not painted at this power come from the nearest one. */
export function outlinesOf(word: string, power: number): readonly string[] {
  const near = POWERS.map((_, i) => i).sort((a, b) => Math.abs(a - power) - Math.abs(b - power));
  const whole = near.find((i) => [...word].every((letter) => letter in POWERS[i]!)) ?? power;
  return [...word].map((letter) => POWERS[whole]?.[letter] ?? near.map((i) => POWERS[i]![letter]).find(Boolean) ?? "");
}

/** The blots of an outline, each with its holes. They come in that order, which saves a slow search for what is inside what. */
function blotsOf(outline: string): Shape[] {
  return outline.split(" M").map((blot) => {
    const [edge, ...holes] = blot.replace(/^M/, "").split("zM").map((line) => {
      const [x = 0, y = 0, ...steps] = line.match(/-?\d+/g)!.map(Number), at = new Vector2(x, y), points = [at.clone()];
      for (let i = 0; i < steps.length; i += 2) points.push(at.add({ x: steps[i]!, y: steps[i + 1]! }).clone());
      return points;
    });
    const shape = new Shape(edge);
    shape.holes.push(...holes.map((hole) => new Path(hole)));
    return shape;
  });
}

/** One solid letter, one unit tall and centered. Built once, since a word may come back. */
const solids = new Map<string, ExtrudeGeometry>();
export function solidOf(outline: string): ExtrudeGeometry {
  const known = solids.get(outline);
  if (known) return known.clone();
  const geometry = new ExtrudeGeometry(blotsOf(outline), {
    depth: EM * 0.16, bevelEnabled: true, bevelThickness: EM * 0.02, bevelSize: EM * 0.006, bevelSegments: 1, curveSegments: 1,
  });
  geometry.translate(-EM / 2, -EM * 0.38, -EM * 0.08);
  geometry.scale(1 / EM, 1 / EM, 1 / EM);
  solids.set(outline, geometry);
  return geometry.clone();
}

/** A sweep of ink, one unit each way and centered. */
export function sweep(): ShapeGeometry {
  const geometry = new ShapeGeometry(blotsOf(painted.swash), 1);
  geometry.translate(-EM / 2, -EM / 2, 0);
  geometry.scale(1 / EM, 1 / EM, 1);
  return geometry;
}

/** Seconds from one letter landing to the next. The bigger the win, the longer each one takes. */
export const gapOf = (tier: number) => (tier >= 6 ? 0.32 : 0.12 + tier * 0.025);
/** Seconds from a letter appearing to it hitting. */
export const FALL = 0.15;
