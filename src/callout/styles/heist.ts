import {
  Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, PointLight,
  SphereGeometry, TorusGeometry, BoxGeometry, CircleGeometry,
} from "three";
import type { Texture } from "three";
import { sparks, tileBurst, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/tech.json";
import { buddy, during, easeOut, paint, subtitles } from "./story";

const BACKDROP = /* glsl */ `
  uniform float power, alarm;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    // Steel panels in the basement of a bank.
    vec2 plate = fract(p * vec2(5.0, 4.0));
    float seam = smoothstep(0.0, 0.02, min(min(plate.x, 1.0 - plate.x), min(plate.y, 1.0 - plate.y)));
    float rivet = smoothstep(0.035, 0.02, length(abs(plate - 0.5) - 0.43));
    vec3 color = mix(vec3(0.03, 0.06, 0.10), vec3(0.09, 0.14, 0.20), noise(p * vec2(4.0, 60.0)) * 0.5 + 0.3) * (0.35 + 0.65 * seam);
    color += rivet * 0.10;
    color *= 0.45 + 1.1 * exp(-length((p - vec2(0.0, 0.42)) * vec2(1.6, 1.1)) * 2.2);
    // Laser beams, off once the door is open.
    for (int i = 0; i < 4; i++) {
      float n = float(i), tilt = 0.5 * sin(time * (0.5 + n * 0.13) + n * 2.0);
      float d = abs(p.y - 0.18 - n * 0.2 - p.x * tilt);
      color += vec3(1.0, 0.06, 0.05) * (smoothstep(0.0035, 0.0, d) + exp(-d * 60.0) * 0.18) * (1.0 - burst);
    }
    float turn = atan(p.x, p.y - 0.9) + time * 4.0;
    vec3 siren = mix(vec3(1.0, 0.02, 0.02), vec3(0.03, 0.12, 1.0), step(0.0, sin(time * 7.0)));
    color += siren * (0.05 + 0.22 * pow(0.5 + 0.5 * sin(turn), 5.0)) * alarm * burst;
    color += vec3(1.0, 0.65, 0.15) * burst * power * exp(-length(p - vec2(0.0, 0.36)) * 5.0) * 0.6;
    color += vec3(1.0, 0.8, 0.4) * flash * 0.4;
    gl_FragColor = vec4(color, 1.0);
  }
`;

function robbery(face: Texture, tier: number, calm: boolean): Actor {
  const object = new Group(), vault = new Group(), hinge = new Group();
  const steel = new MeshPhysicalMaterial({ color: 0x9aa8b8, metalness: 0.9, roughness: 0.28 }), gold = new MeshPhysicalMaterial({ color: 0xffc030, metalness: 0.95, roughness: 0.2, emissive: 0x6a3c00, emissiveIntensity: 0.5 });
  const door = new Group();
  door.position.x = 1;
  door.add(new Mesh(new CylinderGeometry(1, 1, 0.26, 64).rotateX(Math.PI / 2), steel));
  for (const [r, thick] of [[0.94, 0.04], [0.62, 0.025]] as const) {
    const ring = new Mesh(new TorusGeometry(r, thick, 12, 64), gold);
    ring.position.z = 0.13;
    door.add(ring);
  }
  for (let i = 0; i < 12; i++) {
    const bolt = new Mesh(new SphereGeometry(0.05, 12, 8), steel);
    bolt.position.set(Math.cos((i / 12) * Math.PI * 2) * 0.78, Math.sin((i / 12) * Math.PI * 2) * 0.78, 0.14);
    door.add(bolt);
  }
  const wheel = new Group();
  wheel.position.z = 0.3;
  wheel.add(new Mesh(new TorusGeometry(0.36, 0.045, 12, 48), gold));
  for (let i = 0; i < 3; i++) wheel.add(new Mesh(new CylinderGeometry(0.03, 0.03, 0.95, 10).rotateZ((i * Math.PI) / 3), gold));
  door.add(wheel);
  hinge.position.x = -1;
  hinge.add(door);
  const inside = new Mesh(new CircleGeometry(0.98, 48), new MeshBasicMaterial({ color: tier === 0 ? 0x14100a : new Color(1.0, 0.6, 0.14) }));
  inside.position.z = -0.1;
  vault.add(inside, new Mesh(new TorusGeometry(1.06, 0.11, 16, 64), steel), hinge);
  object.add(vault);
  const shine = new PointLight(0xffc050, 0, 9);
  object.add(shine);

  // The mastermind, upside down on a rope.
  const thief = buddy(tileSkin(face), 0x15151a);
  const mask = new Mesh(new BoxGeometry(0.79, 0.2, 0.54), paint(0x0c0c10, 0.7));
  mask.position.y = 0.36;
  const sack = new Mesh(new SphereGeometry(0.34, 20, 16).scale(1, 1.15, 0.9), paint(0x9a7040, 0.9));
  sack.position.set(0, 0.95, 0.1);
  thief.root.add(mask, sack);
  const rope = new Mesh(new CylinderGeometry(0.018, 0.018, 1, 6).translate(0, 0.5, 0), paint(0xd8c8a0, 0.9));
  object.add(thief.root, rope);

  const count = [1, 16, 32, 52, 80, 110, 150][tier]!;
  const loot = new InstancedMesh(new CylinderGeometry(0.11, 0.11, 0.03, 20), gold, count);
  loot.instanceMatrix.setUsage(DynamicDrawUsage);
  loot.frustumCulled = false;
  object.add(loot);
  const coins = Array.from({ length: count }, (_, i) => ({ x: Math.random() * 2 - 1, up: 1.6 + Math.random() * 2.6, near: 0.5 + Math.random() * 1.6, wait: count === 1 ? 0.5 : 0.25 + (i / count) * 1.5, spin: 3 + Math.random() * 9 }));
  const poser = new Object3D();

  return {
    object,
    frame(time, _step, _burst, ended, view) {
      const wide = Math.min(1.3, view.halfWidth), size = wide * 1.12, y = -view.halfHeight * 0.2;
      vault.position.set(0, y, -2.4);
      vault.scale.setScalar(size);
      const open = during(ended, 0.08, tier === 0 ? 1.6 : 0.45);
      hinge.rotation.y = -(tier === 0 ? open : easeOut(open)) * 2;
      // Clockwise, no, the other way.
      wheel.rotation.z = Math.sin(time * 2.6) * 1.6 + (ended > 0 ? ended * 4 : 0);
      vault.rotation.z = !calm && ended > 0 ? Math.sin(time * 50) * 0.03 * Math.exp(-ended * 3) : 0;
      shine.position.set(0, y, -1);
      shine.intensity = tier === 0 ? 0 : easeOut(open) * (3 + tier);

      const down = easeOut(during(time, 0, 1.3)), away = during(ended, 0.7, 0.9), top = view.halfHeight * 1.3;
      const level = y + 0.5 * wide, hang = top + (level - top) * down + (view.halfHeight * 0.74 - level) * away * away * (3 - 2 * away);
      const sway = Math.sin(time * 1.8) * (0.1 + away * 0.35), scale = 0.62 * wide;
      thief.root.position.set(0.42 * wide * (1 - away) + sway * wide, hang, -1.1);
      thief.root.rotation.set(0, -0.35 * (1 - away), Math.PI + sway * 0.6);
      thief.root.scale.setScalar(scale);
      thief.arms[0].rotation.z = -1.2 - Math.sin(time * 5.2) * 0.5 * (1 - away) - away * 1.5;
      thief.arms[1].rotation.z = 1.2 + Math.sin(time * 5.2) * 0.5 * (1 - away) + away * 1.5;
      thief.look(ended > 0 ? 0 : Math.sin(time * 3), ended > 0 ? 0.6 : 0.2);
      sack.visible = tier > 0 && ended > 0.6;
      sack.scale.setScalar(0.6 + tier * 0.12);
      rope.position.set(thief.root.position.x, hang + 0.6 * scale, -1.1);
      rope.scale.y = Math.max(0.01, top + 1 - hang);

      coins.forEach((coin, i) => {
        const age = ended - coin.wait;
        poser.scale.setScalar(age > 0 ? size : 0);
        if (tier === 0) poser.position.set(0, y + 0.1 - Math.min(1.3, age * age * 1.6), -1.6);
        // The rich ones keep on giving.
        const t = tier >= 5 ? Math.max(0, age) % 2.6 : Math.max(0, age);
        if (tier > 0) poser.position.set(coin.x * (0.5 + t * 0.7) * wide, y + coin.up * t - 2.4 * t * t, -2.1 + coin.near * Math.min(1.4, t));
        poser.rotation.set(t * coin.spin, t * coin.spin * 0.7, i);
        poser.updateMatrix();
        loot.setMatrixAt(i, poser.matrix);
      });
      loot.instanceMatrix.needsUpdate = true;
    },
  };
}

/** One last job. */
export const heist: MakeStyle = ({ tier, calm, face }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: tier === 0 ? 0 : 0.35 + tier / 12 }, alarm: { value: tier >= 3 && !calm ? 1 : 0 } },
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0xffd060, metalness: 0.6, roughness: 0.22, clearcoat: 1, emissive: 0xa05800, emissiveIntensity: 0.12 }),
    new MeshPhysicalMaterial({ color: 0x28303c, metalness: 0.8, roughness: 0.3 }),
  ],
  warm: 0xffb040, warmth: 0.6, bloom: 0.05, shake: 0.03 + tier * 0.04, hidesTile: true,
  cast: [robbery(face, tier, calm), subtitles(["One last job.", "Left… no, right…"]), ...(tier >= 4 ? [tileBurst(face, tier * 7, tier === 6), sparks(tier * 25, new Color(0xffc860), 0)] : [])],
});
