import { ConeGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshPhysicalMaterial, Object3D, PlaneGeometry, SphereGeometry } from "three";
import type { Texture } from "three";
import { tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/dance.json";
import { buddy, during, easeOut, paint, subtitles } from "./story";

const BACKDROP = /* glsl */ `
  uniform float power;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    // The good sitting room, in soft focus.
    vec3 color = mix(vec3(0.34, 0.16, 0.14), vec3(0.50, 0.30, 0.22), p.y) * (0.9 + 0.1 * sin(p.x * 90.0));
    vec2 w = (p - vec2(0.0, 0.70)) / vec2(0.17, 0.21);
    float pane = step(max(abs(w.x), abs(w.y)), 1.0), bars = step(min(abs(w.x), abs(w.y)), 0.035);
    vec3 sky = mix(vec3(1.0, 0.55, 0.25), vec3(0.30, 0.22, 0.55), clamp(p.y * 2.2 - 1.1, 0.0, 1.0));
    // It rains when hearts break.
    float rain = step(0.93, hash(vec2(floor((p.x + p.y * 0.08) * 170.0), floor(p.y * 9.0 + time * 9.0))));
    sky = mix(sky, sky * 0.35 + rain * 0.35, burst * power);
    color = mix(color, mix(sky, vec3(0.85, 0.75, 0.6), bars), pane);
    float drape = smoothstep(0.13, 0.17, abs(p.x) + 0.02 * sin(p.y * 5.0)) * step(0.36, p.y);
    vec3 velvet = vec3(0.50, 0.03, 0.10) * (0.55 + 0.45 * sin(p.x * 120.0 + sin(p.y * 6.0)));
    color = mix(color, velvet, drape * smoothstep(0.27, 0.25, abs(p.x)));
    color = mix(color, vec3(0.24, 0.10, 0.05) * (0.8 + 0.4 * noise(vec2(p.x * 6.0, p.y * 90.0))), step(p.y, 0.24));
    color += vec3(1.0, 0.7, 0.45) * exp(-length(p - vec2(0.0, 0.62)) * 3.0) * 0.25;
    if (burst > 0.4) color += vec3(0.7, 0.75, 1.0) * bolt(p, floor(time * 1.5)) * power * pane * 2.0;
    color *= 1.05 - 1.3 * dot(p, p - vec2(0.0, 1.0)) * 0.25;
    color *= 1.0 - 0.75 * smoothstep(0.25, 0.75, length((p - vec2(0.0, 0.5)) * vec2(1.6, 1.0)));
    color += flash * 0.45;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const CUT = 1.15;

function scandal(face: Texture, tier: number, calm: boolean): Actor {
  const object = new Group();
  const wronged = buddy(tileSkin(face), 0xf8f0e0), plain = tileSkin(face);
  plain[4] = plain[0]!;
  const culprit = buddy(plain, 0xf8f0e0);
  const ribbon = paint(0xe81848, 0.35), dark = paint(0x24140c, 0.6);
  for (const side of [-1, 1]) {
    const bow = new Mesh(new ConeGeometry(0.13, 0.26, 16), ribbon);
    bow.rotation.z = side * (Math.PI / 2);
    bow.position.set(0.3 + side * 0.13, 0.72, 0.1);
    wronged.root.add(bow);
    // Never trust a moustache.
    const curl = new Mesh(new SphereGeometry(0.13, 16, 12).scale(1.3, 0.42, 0.5), dark);
    curl.position.set(side * 0.14, 0.12, 0.28);
    curl.rotation.z = side * 0.35;
    culprit.root.add(curl);
  }
  object.add(wronged.root, culprit.root);
  const scatter = (mesh: InstancedMesh) => { mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false; object.add(mesh); return mesh; };
  const tears = scatter(new InstancedMesh(new SphereGeometry(0.05, 10, 8), new MeshPhysicalMaterial({ color: 0x60b8ff, roughness: 0.05, clearcoat: 1, emissive: 0x1050a0, emissiveIntensity: 0.6 }), 8 + tier * 8));
  const petals = scatter(new InstancedMesh(new PlaneGeometry(0.13, 0.1), new MeshPhysicalMaterial({ color: 0xe01040, roughness: 0.5, side: DoubleSide, emissive: 0x600010 }), 10 + tier * 14));
  const poser = new Object3D(), slaps = tier === 0 ? 0 : Math.max(1, tier - 2);

  return {
    object,
    frame(time, _step, _burst, ended, view) {
      const wide = Math.min(1.3, view.halfWidth), y = -view.halfHeight * 0.32;
      if (ended < 0) {
        // Cut. Zoom. Zoom. Cut.
        const shot = Math.floor(time / CUT), k = (time / CUT) % 1, zoom = (calm ? 1.2 : [1, 1.28, 1.6][Math.min(2, Math.floor(k * 3.4))]!) * wide * 1.15;
        for (const [who, on, side] of [[wronged, shot % 2 === 0, 1], [culprit, shot % 2 === 1, -1]] as const) {
          who.root.visible = on;
          who.root.position.set(side * -0.08, y - (zoom - wide) * 0.25, -1.1);
          who.root.scale.setScalar(zoom);
          who.root.rotation.set(0, side * 0.3 - side * k * 0.2, side * 0.04);
          who.look(side * 0.8, k > 0.6 ? 0.5 : 0);
          // Hands to the cheeks.
          who.arms[0].rotation.z = k > 0.55 ? -2.6 : -0.3;
          who.arms[1].rotation.z = k > 0.55 ? 2.6 : 0.3;
        }
      } else {
        const beat = 0.55, round = Math.min(slaps - 1, Math.floor(Math.max(0, ended - 0.1) / beat)), swing = slaps ? during(ended - 0.1 - round * beat, 0, 0.26) : 0;
        const last = 0.1 + (slaps - 1) * beat + 0.2, after = slaps ? Math.max(0, ended - last) : 0, struck = slaps ? Math.max(0, ended - 0.3 - round * beat) : 0;
        wronged.root.visible = culprit.root.visible = true;
        wronged.root.scale.setScalar(wide * 0.92);
        culprit.root.scale.setScalar(wide * 0.92);
        wronged.root.position.set(-0.46 * wide, y, -0.9);
        wronged.root.rotation.set(0, 0.6 - swing * 0.5, -swing * 0.12);
        wronged.arms[1].rotation.z = 2.4 - swing * 1.1;
        wronged.arms[1].rotation.x = -1.2 + swing * 1.4;
        wronged.arms[0].rotation.z = -0.9;
        wronged.look(0.9, 0.2);
        // Spun round by each slap, and off their feet by the last of a big hand.
        const spin = struck > 0 ? easeOut(during(struck, 0, 0.5)) * Math.PI * 2 : 0, fall = tier >= 3 ? easeOut(during(after, 0.25, 0.6)) : 0, thrown = tier === 6 ? during(after, 0, 1.1) : 0;
        culprit.root.position.set((0.46 + fall * 0.12 + thrown * 0.3) * wide, y - fall * 0.32 * wide * (1 - thrown) + Math.sin(thrown * Math.PI * 0.5) * view.halfHeight * 1.05, -1 - thrown * 1.2);
        culprit.root.rotation.set(0, -0.6 + spin, -fall * 1.45 - thrown * 9);
        culprit.arms[0].rotation.z = -0.6 - (struck > 0 ? 2 : 0);
        culprit.arms[1].rotation.z = 0.6 + (struck > 0 ? 2 : 0);
        culprit.look(-0.9, slaps ? -0.2 : 0.6);
      }
      for (let i = 0; i < tears.count; i++) {
        const age = ended - 0.45 - (i / tears.count) * 0.9, t = Math.max(0, age) % 0.9, side = i % 2 ? 1 : -1;
        poser.position.set(culprit.root.position.x + side * (0.18 + t * (0.5 + (i % 5) * 0.12)) * wide, culprit.root.position.y + 0.5 * wide + 1.3 * t - 3 * t * t, -0.6);
        poser.rotation.set(0, 0, 0);
        poser.scale.setScalar(age > 0 ? wide : 0);
        poser.updateMatrix();
        tears.setMatrixAt(i, poser.matrix);
      }
      for (let i = 0; i < petals.count; i++) {
        const seed = (i * 0.618) % 1, t = (time * 0.13 + seed) % 1;
        poser.position.set((((i * 0.37) % 1) * 2 - 1) * view.halfWidth * 1.2 + Math.sin(time + i) * 0.15, (1.1 - t * 2.2) * view.halfHeight, -0.8 + ((i * 0.71) % 1) * 1.2);
        poser.rotation.set(time * 1.4 + i, time * 0.9 + i, i);
        poser.scale.setScalar(ended > 0 ? 1 : 0);
        poser.updateMatrix();
        petals.setMatrixAt(i, poser.matrix);
      }
      tears.instanceMatrix.needsUpdate = petals.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Last week, on Days of Our Tiles. */
export const soap: MakeStyle = ({ tier, calm, face }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: tier >= 2 && !calm ? 1 : 0.2 } },
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0xffd070, metalness: 0.5, roughness: 0.25, clearcoat: 1, emissive: 0xc05010, emissiveIntensity: 0.3 }),
    new MeshPhysicalMaterial({ color: 0x8a0c30, roughness: 0.3, clearcoat: 1, emissive: 0x500010, emissiveIntensity: 0.5 }),
  ],
  warm: 0xffa080, warmth: 0.6, bloom: 0.05, shake: 0.03 + tier * 0.04, hidesTile: true,
  cast: [scandal(face, tier, calm), subtitles(["I trusted you!", "It was only a tile…", "It was MY tile!"], CUT)],
});
