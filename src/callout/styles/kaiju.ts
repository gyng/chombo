import {
  BoxGeometry, Color, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, SphereGeometry,
} from "three";
import type { Texture } from "three";
import { drawn, sparks, tileBurst, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/dela.json";
import { buddy, during, easeOut, paint, subtitles } from "./story";

const BACKDROP = /* glsl */ `
  uniform float power;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    // Night until the hero turns up, then sunrise.
    vec3 night = mix(vec3(0.30, 0.08, 0.20), vec3(0.02, 0.03, 0.12), smoothstep(0.1, 0.8, p.y));
    vec3 dawn = mix(vec3(1.0, 0.50, 0.12), vec3(0.08, 0.35, 0.80), smoothstep(0.1, 0.85, p.y));
    float ray = smoothstep(-0.08, 0.08, sin(atan(p.x, p.y - 0.3) * 16.0 + time * 0.4));
    vec3 color = mix(night, dawn * (0.8 + 0.35 * ray), burst * power);
    float smoke = fbm(vec2(p.x * 2.6 + time * 0.06, p.y * 2.2 - time * 0.16));
    color = mix(color, vec3(0.06, 0.03, 0.07), smoothstep(0.45, 0.75, smoke) * 0.7 * (1.0 - burst * power));
    for (int i = 0; i < 2; i++) {
      float n = float(i), wide = 11.0 - n * 4.0, block = floor(p.x * wide + n * 7.0), tall = 0.30 - n * 0.09 + 0.12 * hash(vec2(block, n + 2.0));
      vec2 grid = vec2(p.x * wide * 5.0, p.y * (52.0 - n * 16.0)), pane = fract(grid);
      float lit = step(0.6, hash(floor(grid) + n)) * step(0.3, pane.x) * step(0.4, pane.y);
      vec3 wall = mix(vec3(0.07, 0.05, 0.13), vec3(0.03, 0.02, 0.07), n) + vec3(0.2, 0.1, 0.05) * burst * power;
      color = mix(color, mix(wall, vec3(1.0, 0.75, 0.35), lit * 0.75), step(p.y, tall));
      color += vec3(1.0, 0.35, 0.05) * exp(-abs(p.y - tall) * 26.0) * noise(vec2(p.x * 22.0, time * 5.0 + n)) * step(tall, p.y) * 0.8 * (1.0 - burst * power);
    }
    color += vec3(1.0, 0.95, 0.8) * flash * 0.5;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** Tall, scaly and in a mood. About two units high, feet at zero, facing left. */
function lizard(skin: MeshPhysicalMaterial) {
  const root = new Group(), head = new Group(), tail: Mesh[] = [];
  const belly = paint(0xe8d090), white = paint(0xffffff, 0.2), black = paint(0x080808, 0.1), spike = paint(0xff5a90, 0.3);
  const lump = (parent: Group, look: MeshPhysicalMaterial, r: number, at: [number, number, number], scale: [number, number, number]) => {
    const part = new Mesh(new SphereGeometry(r, 28, 20), look);
    part.position.set(...at);
    part.scale.set(...scale);
    parent.add(part);
    return part;
  };
  lump(root, skin, 0.62, [0, 0.8, 0], [0.9, 1.15, 0.85]);
  lump(root, belly, 0.52, [-0.16, 0.76, 0.1], [0.85, 1.1, 0.85]);
  const legs = [-1, 1].map((side) => lump(root, skin, 0.27, [-0.05, 0.22, side * 0.34], [1.25, 0.95, 0.85]));
  const arms = [-1, 1].map((side) => lump(root, skin, 0.15, [-0.5, 1.1, side * 0.36], [1.9, 0.7, 0.7]));
  head.position.set(-0.12, 1.62, 0);
  lump(head, skin, 0.42, [0, 0.05, 0], [1, 0.9, 0.95]);
  lump(head, skin, 0.3, [-0.38, 0.02, 0], [1.25, 0.62, 1.05]);
  const jaw = lump(head, belly, 0.27, [-0.34, -0.16, 0], [1.25, 0.4, 0.95]);
  for (const side of [-1, 1]) {
    lump(head, white, 0.12, [-0.2, 0.28, side * 0.22], [1, 1, 1]);
    lump(head, black, 0.06, [-0.29, 0.28, side * 0.26], [1, 1, 1]);
    for (let i = 0; i < 3; i++) {
      const tooth = new Mesh(new ConeGeometry(0.04, 0.12, 6), white);
      tooth.rotation.x = Math.PI;
      tooth.position.set(-0.36 - i * 0.11, -0.1, side * (0.25 - i * 0.05));
      head.add(tooth);
    }
  }
  for (let i = 0; i < 6; i++) {
    const thorn = new Mesh(new ConeGeometry(0.13 - i * 0.008, 0.34 - i * 0.03, 5), spike);
    thorn.position.set(0.24 + Math.sin(i * 0.55) * 0.42, 1.95 - i * 0.3, 0);
    thorn.rotation.z = -0.7 - i * 0.16;
    root.add(thorn);
  }
  for (let i = 0; i < 7; i++) tail.push(lump(root, skin, 0.32 - i * 0.036, [0.5 + i * 0.22, 0.36, 0], [1, 0.9, 0.9]));
  root.add(head);
  return { root, head, jaw, legs, arms, tail };
}

function battle(face: Texture, tier: number, calm: boolean): Actor {
  const object = new Group();
  const cast = (tier >= 5 ? [0, 1, 2] : [0]).map((place) => {
    const beast = lizard(paint([0x2a9a68, 0x7a48c8, 0xd0702a][place]!, 0.45));
    object.add(beast.root);
    return { ...beast, place };
  });
  const hero = buddy(tileSkin(face), 0xe02020);
  const cape = new Mesh(new PlaneGeometry(0.72, 0.95, 6, 8).translate(0, -0.475, 0), new MeshPhysicalMaterial({ color: 0xe01818, roughness: 0.6, side: DoubleSide, emissive: 0x500000 }));
  cape.position.set(0, 0.36, -0.28);
  hero.root.add(cape);
  object.add(hero.root);
  const pow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, depthTest: false, map: drawn(256, 256, (pen) => {
    for (const [color, big] of [["#e01010", 1], ["#ffd820", 0.8], ["#ffffff", 0.52]] as const) {
      pen.beginPath();
      for (let i = 0; i < 28; i++) { const r = (i % 2 ? 72 : 122) * big, a = (i / 28) * Math.PI * 2; pen.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); }
      pen.closePath(); pen.fillStyle = color; pen.fill();
    }
  }) }));
  pow.renderOrder = 5;
  const star = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, map: drawn(128, 128, (pen) => {
    pen.fillStyle = "#fff"; pen.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 8 : 62, a = (i / 8) * Math.PI * 2; pen.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    pen.closePath(); pen.fill();
  }) }));
  object.add(pow, star);
  const blocks = Array.from({ length: 9 }, (_, i) => {
    const block = new Mesh(new BoxGeometry(0.34, 0.5 + ((i * 0.618) % 1) * 0.5, 0.34), paint([0x5a6080, 0x806070, 0x4a7078][i % 3]!, 0.7));
    object.add(block);
    return block;
  });

  return {
    object,
    frame(time, _step, _burst, ended, view) {
      const wide = Math.min(1.3, view.halfWidth), floor = -view.halfHeight * 0.74, size = wide * 1.08;
      const walk = during(time, 0, 1.4), stomp = time * 5;
      const thud = calm ? 0 : Math.max(0, Math.sin(stomp * 2)) * 0.04;
      for (const { root, head, jaw, legs, arms, tail, place } of cast) {
        const lesser = place === 0 ? 1 : 0.55, side = place === 1 ? -1 : 1;
        const from = (place === 0 ? 0.42 : side * 0.95) * wide, hit = ended - 0.42 - place * 0.16;
        root.position.set(from + (1 - easeOut(walk)) * 3, floor + Math.abs(Math.sin(stomp)) * 0.07 + (place ? 0.3 : 0), -1.7 - (place ? 0.9 : 0));
        root.rotation.set(0, 0.55, Math.sin(stomp) * 0.05);
        root.scale.setScalar(size * lesser);
        if (hit > 0 && tier === 0) {
          // Not worth the trouble.
          root.rotation.y = 0.55 + easeOut(during(hit, 0, 0.5)) * 2.6;
          root.position.x += Math.max(0, hit - 0.4) * 0.9;
        } else if (hit > 0) {
          const gone = during(hit, 0, 1.25);
          root.position.x += (view.halfWidth * 0.55 * (place === 1 ? -1 : 1) - from) * gone;
          root.position.y += (view.halfHeight * 1.55) * Math.sin((gone * Math.PI) / 2);
          root.position.z -= gone * 6;
          root.rotation.z = -hit * (7 + tier);
          root.scale.setScalar(size * lesser * (1 - gone));
        }
        head.rotation.z = Math.sin(time * 2.2 + place) * 0.12;
        const roar = Math.max(0, Math.sin(time * 2.2 + place));
        jaw.position.y = -0.16 - roar * 0.13;
        jaw.rotation.z = roar * 0.35;
        legs.forEach((leg, i) => { leg.position.y = 0.22 + Math.max(0, Math.sin(stomp + i * Math.PI)) * 0.16; });
        arms.forEach((arm, i) => { arm.rotation.z = Math.sin(time * 9 + i * 2) * 0.35; });
        tail.forEach((part, i) => { part.position.y = 0.36 + Math.sin(time * 3 - i * 0.6) * 0.035 * i; part.position.z = Math.sin(time * 2.4 - i * 0.5) * 0.08 * i; });
      }
      // Small and brave, then large and brave.
      const grow = easeOut(during(ended, 0, 0.3)), lunge = during(ended, 0.2, 0.22), rest = easeOut(during(ended, 0.75, 0.6)), tall = 0.26 + grow * 0.86;
      const jump = ended < 0 ? Math.abs(Math.sin(time * 6)) * 0.12 : 0;
      hero.root.scale.setScalar(tall * wide);
      hero.root.position.set((-0.68 + lunge * 0.5 - rest * 0.42) * wide, floor + 0.78 * tall * wide + jump + grow * 0.1, -0.9);
      hero.root.rotation.set(0, 0.5 - rest * 0.35, -lunge * 0.3 * (1 - rest));
      hero.arms[1].rotation.z = 0.4 + (ended < 0 ? Math.sin(time * 12) * 0.5 + 1.4 : lunge * (tier === 0 ? 0.6 : 1.5) + rest * 1.1);
      hero.arms[0].rotation.z = -0.5 - rest * 0.5;
      hero.look(1 - rest, 0.6 - rest * 0.6);
      cape.rotation.x = 0.35 + Math.sin(time * 5) * 0.14 + lunge * (1 - rest) * 0.6;
      const bang = ended - 0.4;
      pow.visible = tier > 0 && bang > 0 && bang < 0.45;
      pow.position.set(0.32 * wide, floor + 1.25 * wide, -0.4);
      pow.scale.setScalar(wide * (0.8 + tier * 0.12) * (0.6 + easeOut(during(bang, 0, 0.12)) * 0.6));
      pow.rotation.z = bang;
      // And there it goes.
      const wink = ended - 1.75;
      star.visible = tier > 0 && wink > 0 && wink < 0.8;
      star.position.set(view.halfWidth * 0.55, view.halfHeight * 0.8, -0.6);
      star.scale.setScalar(Math.sin(during(wink, 0, 0.8) * Math.PI) * 0.7);
      star.rotation.z = wink * 2;
      blocks.forEach((block, i) => {
        block.position.set((i / 8 - 0.5) * 2.5 * wide, floor - 0.05 + thud * (i % 2 ? 1 : 0.5), -0.55 + (i % 3) * 0.18);
        block.rotation.z = Math.sin(i * 3) * 0.1 * walk;
      });
    },
  };
}

/** The city sleeps. Something does not. */
export const kaiju: MakeStyle = ({ tier, calm, face }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: 0.55 + tier * 0.075 } },
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0xffd428, roughness: 0.4, clearcoat: 1, emissive: 0xff6a00, emissiveIntensity: 0.1 }),
    new MeshPhysicalMaterial({ color: 0xb00c18, roughness: 0.35, clearcoat: 1, emissive: 0x700000, emissiveIntensity: 0.4 }),
  ],
  warm: 0xff8030, warmth: 0.6, bloom: 0.05, shake: 0.05 + tier * 0.05, hidesTile: true,
  cast: [battle(face, tier, calm), subtitles(["It came from the discards!", "Who can save us?"]), sparks(20 + tier * 25, new Color(0xff9040), 0), ...(tier >= 4 ? [tileBurst(face, tier * 6, tier === 6)] : [])],
});
