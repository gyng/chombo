import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, PointsMaterial, Vector3 } from "three";
import type { Color } from "three";

const LASTS = 0.75, GRAVITY = 26;

/** Sparks off the table when something is slammed down. One draw call, and nothing at all between bursts. */
export function sparksOf(count: number) {
  const spots = new BufferAttribute(new Float32Array(count * 3), 3), geometry = new BufferGeometry().setAttribute("position", spots);
  const material = new PointsMaterial({ color: 0xffb648, size: 0.42, transparent: true, depthWrite: false, blending: AdditiveBlending });
  const points = new Points(geometry, material), speeds = Array.from({ length: count }, () => new Vector3()), from = new Vector3();
  points.frustumCulled = points.visible = false;
  let started = -1e9;
  return {
    points,
    burst(at: Vector3, now: number, tint?: Color) {
      if (tint) material.color.copy(tint);
      from.copy(at).setY(0.3);
      started = now;
      for (const speed of speeds) {
        const way = Math.random() * Math.PI * 2, out = 7 + Math.random() * 13;
        speed.set(Math.cos(way) * out, 5 + Math.random() * 9, Math.sin(way) * out);
      }
    },
    /** True while any are flying. */
    move(now: number): boolean {
      const since = (now - started) / 1000;
      points.visible = since < LASTS;
      if (!points.visible) return false;
      speeds.forEach((speed, i) => spots.setXYZ(i, from.x + speed.x * since, Math.max(0.05, from.y + speed.y * since - (GRAVITY * since * since) / 2), from.z + speed.z * since));
      spots.needsUpdate = true;
      material.opacity = 1 - (since / LASTS) ** 2;
      return true;
    },
    close() { geometry.dispose(); material.dispose(); },
  };
}
