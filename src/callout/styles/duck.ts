import {
  AdditiveBlending, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D,
  PointLight, SphereGeometry, Vector3,
} from "three";
import type { Texture } from "three";
import { sparks, tileShape, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/rock.json";

const BACKDROP = /* glsl */ `
  uniform float power;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    // An old monster film poster: a burning sky, printed in dots.
    vec3 color = mix(vec3(1.0, 0.36, 0.06), vec3(0.22, 0.02, 0.16), smoothstep(0.12, 0.95, p.y));
    float ray = sin(atan(p.x, p.y - 0.28) * 14.0 + time * 0.25);
    color = mix(color, color * 1.5 + vec3(0.12, 0.05, 0.0), smoothstep(-0.05, 0.05, ray) * (0.35 + 0.65 * burst * power));
    float smoke = fbm(vec2(p.x * 2.2, p.y * 1.7 - time * 0.12));
    color = mix(color, vec3(0.10, 0.03, 0.07), smoothstep(0.42, 0.75, smoke) * 0.75);
    vec2 cell = fract(p * 70.0) - 0.5;
    color *= 0.86 + 0.28 * smoothstep(0.42, 0.2, length(cell) - 0.1 * (1.0 - p.y));
    // Searchlights.
    for (int i = 0; i < 2; i++) {
      float side = float(i) * 2.0 - 1.0;
      vec2 d = p - vec2(side * aspect * 0.4, 0.05);
      float aim = atan(d.x, d.y) + side * (0.35 + 0.25 * sin(time * 0.8 + side));
      color += vec3(1.0, 0.9, 0.6) * smoothstep(0.09, 0.0, abs(aim)) * 0.28 * step(0.0, d.y);
    }
    float block = floor(p.x * 13.0), height = 0.12 + 0.13 * hash(vec2(block, 4.0));
    vec2 pane = fract(vec2(p.x * 13.0 * 5.0, p.y * 60.0));
    float lit = step(0.55, hash(floor(vec2(p.x * 65.0, p.y * 60.0)))) * step(0.3, pane.x) * step(0.4, pane.y);
    color = mix(color, mix(vec3(0.07, 0.02, 0.06), vec3(1.0, 0.7, 0.25), lit * 0.8), step(p.y, height));
    color += vec3(1.0, 0.85, 0.5) * flash * 0.55;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const rubber = (color: number) => new MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.4 });

function bathToy() {
  const toy = new Group(), head = new Group();
  const yellow = rubber(0xffc808), orange = rubber(0xff6208), white = rubber(0xffffff), black = rubber(0x0a0a0a);
  const lump = (parent: Group, skin: MeshPhysicalMaterial, r: number, at: [number, number, number], scale: [number, number, number], turn = 0) => {
    const part = new Mesh(new SphereGeometry(r, 40, 28), skin);
    part.position.set(...at);
    part.scale.set(...scale);
    part.rotation.x = turn;
    parent.add(part);
    return part;
  };
  lump(toy, yellow, 1, [0, 0, 0], [1.08, 0.86, 1.25]);
  lump(toy, yellow, 0.42, [0, 0.42, -1.12], [0.9, 0.75, 1], -0.8);
  for (const side of [-1, 1]) lump(toy, yellow, 0.55, [side * 0.98, 0.08, -0.12], [0.34, 0.62, 1.15], 0.25);
  head.position.set(0, 1.25, 0.42);
  lump(head, yellow, 0.72, [0, 0, 0], [1, 0.96, 1]);
  lump(head, orange, 0.36, [0, -0.1, 0.72], [1.15, 0.3, 0.95], -0.12);
  const jaw = lump(head, orange, 0.3, [0, -0.24, 0.64], [1.05, 0.26, 0.9], 0.2);
  const eyes = [-1, 1].map((side) => {
    lump(head, white, 0.17, [side * 0.3, 0.2, 0.55], [1, 1.2, 0.6]);
    lump(head, black, 0.1, [side * 0.28, 0.2, 0.66], [1, 1.25, 0.6]);
    // Not a happy duck.
    const brow = new Mesh(new CylinderGeometry(0.035, 0.035, 0.34, 10), black);
    brow.position.set(side * 0.3, 0.45, 0.58);
    brow.rotation.z = Math.PI / 2 + side * 0.45;
    head.add(brow);
    return new Vector3(side * 0.28, 0.2, 0.74);
  });
  toy.add(head);
  return { toy, head, jaw, eyes };
}

const STOMP = 1.25;

function rampage(face: Texture, tier: number, calm: boolean): Actor {
  const object = new Group();
  const { toy, head, jaw, eyes } = bathToy();
  object.add(toy);
  const beams = tier >= 4 && !calm ? eyes.map((eye) => {
    const beam = new Mesh(new CylinderGeometry(0.05, 0.13, 9, 12, 1, true).translate(0, -4.5, 0).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: new Color(4, 0.35, 0.2), transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false }));
    beam.position.copy(eye);
    head.add(beam);
    return beam;
  }) : [];
  const chicks = tier === 6 ? [-1, 1].map((side) => {
    const chick = bathToy();
    object.add(chick.toy);
    return { ...chick, side };
  }) : [];
  const fire = new PointLight(0xff7020, 0, 12);
  object.add(fire);

  // A city of winning tiles, for a while.
  const across = 7, deep = 4;
  const city = new InstancedMesh(tileShape(), tileSkin(face), across * deep);
  city.instanceMatrix.setUsage(DynamicDrawUsage);
  city.frustumCulled = false;
  object.add(city);
  const towers = Array.from({ length: city.count }, (_, i) => ({
    x: ((i % across) / (across - 1)) * 2 - 1 + (Math.floor(i / across) % 2) * 0.12, z: -Math.floor(i / across) * 0.6, tall: 0.42 + ((i * 0.618) % 1) * 0.35,
    at: new Vector3(), speed: new Vector3(), turn: new Vector3(), spin: new Vector3(), loose: false,
  }));
  const poser = new Object3D();
  let stomps = -1;

  return {
    object,
    frame(time, step, _burst, ended, view) {
      const ground = -view.halfHeight * 0.95, wide = Math.max(0.95, Math.min(1.5, view.halfWidth));
      const size = (0.52 + tier * 0.065) * Math.min(1, wide);
      const since = Math.max(0, ended), rise = Math.min(1, since / 0.5);
      const beat = since / STOMP, k = beat % 1;
      // Up slowly, down hard, then squashed for a moment.
      const lively = (calm ? 0.25 : 1) * Math.exp(-Math.max(0, since - 7) * 0.4) + 0.12;
      const hop = Math.sin(Math.min(1, k / 0.75) * Math.PI) * 0.42 * lively * rise;
      const squash = k > 0.75 ? Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.13 * lively : -hop * 0.12;
      const lurk = Math.min(1, time / 1.2) * 0.3;
      const y = ground + 0.35 + (-3.4 + lurk) * (1 - rise * (2 - rise)) + hop + size * 0.75;
      toy.position.set(Math.sin(beat * Math.PI) * 0.22 * wide * rise, y, -2.3);
      toy.scale.set(size * (1 + squash * 0.8), size * (1 - squash), size * (1 + squash * 0.8));
      toy.rotation.set(0.05, Math.sin(time * 0.9) * 0.4, Math.sin(beat * Math.PI) * 0.1);
      head.rotation.set(beams.length ? 0.34 : 0.1, Math.sin(time * 1.6) * 0.45, Math.sin(time * 2.3) * 0.06);
      jaw.rotation.x = 0.2 + Math.max(0, Math.sin(time * 9)) * 0.35 * rise;
      for (const beam of beams) {
        beam.visible = since > 1.1 && Math.sin(time * 1.6) > -0.75;
        beam.scale.set(1 + Math.sin(time * 40) * 0.2, 1 + Math.sin(time * 40) * 0.2, 1);
      }
      for (const { toy: chick, side, head: nod } of chicks) {
        const late = Math.max(0, since - 1.2), up = Math.min(1, late / 0.5);
        chick.scale.setScalar(size * 0.36);
        chick.position.set(side * wide * 0.82, ground + 0.25 - (1 - up) * 2 + Math.abs(Math.sin(time * 5 + side)) * 0.25 * up, -0.7);
        chick.rotation.y = -side * 0.5 + Math.sin(time * 3 + side) * 0.3;
        nod.rotation.z = Math.sin(time * 6 + side) * 0.2;
      }
      fire.position.set(0, ground + 0.6, 0.8);
      fire.intensity = rise * (9 + Math.sin(time * 23) * 2 + Math.sin(time * 37) * 2);

      const landed = Math.floor(beat + 0.25);
      if (since > 0 && landed !== stomps) {
        stomps = landed;
        for (const tower of towers) {
          if (tower.loose ? tower.at.y > ground + 0.6 : Math.random() > 0.3 + tier * 0.1) continue;
          tower.loose = true;
          const force = 0.7 + tier * 0.13;
          tower.speed.set((tower.x * 1.4 + Math.random() - 0.5) * force, (2.4 + Math.random() * 3.2) * force, (Math.random() * 1.8 - 0.3) * force);
          tower.spin.set(Math.random() * 12 - 6, Math.random() * 8 - 4, Math.random() * 12 - 6);
        }
      }
      towers.forEach((tower, i) => {
        if (!tower.loose) {
          const up = Math.min(1, Math.max(0, time * 1.8 - i * 0.03));
          tower.at.set(tower.x * wide, ground + tower.tall * 0.5 - (1 - up) * 1.2, tower.z - 0.1);
          tower.turn.z = Math.sin(time * 26 + i) * 0.02 * (since > 0 ? 1 : 0);
        } else {
          tower.speed.y -= 6.5 * step;
          tower.at.addScaledVector(tower.speed, step);
          tower.turn.addScaledVector(tower.spin, step);
          // Never right in front of your nose.
          if (tower.at.z > 0.7) { tower.at.z = 0.7; tower.speed.z *= -0.4; }
          if (tower.at.y < ground + 0.15) {
            tower.at.y = ground + 0.15;
            tower.speed.set(tower.speed.x * 0.4, Math.abs(tower.speed.y) * 0.3, tower.speed.z * 0.4);
            tower.spin.multiplyScalar(0.4);
          }
        }
        poser.position.copy(tower.at);
        poser.rotation.set(tower.turn.x, tower.turn.y, tower.turn.z);
        poser.scale.set(0.42, tower.tall, 0.42);
        poser.updateMatrix();
        city.setMatrixAt(i, poser.matrix);
      });
      city.instanceMatrix.needsUpdate = true;
    },
  };
}

/** It came from the bath. */
export const duck: MakeStyle = ({ tier, calm, face }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: calm ? 0 : 0.3 + tier / 9 } },
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0xfff2d8, metalness: 0.1, roughness: 0.3, clearcoat: 1, emissive: 0xff5a10, emissiveIntensity: 0.18 }),
    new MeshPhysicalMaterial({ color: 0xc01010, roughness: 0.3, clearcoat: 1, emissive: 0x900400, emissiveIntensity: 0.6 }),
  ],
  warm: 0xff6a20, warmth: 0.7, bloom: 0.1 + tier * 0.02, shake: 0.06 + tier * 0.05,
  cast: [rampage(face, tier, calm), sparks(60 + tier * 60, new Color(0xff8a30), 0)],
});
