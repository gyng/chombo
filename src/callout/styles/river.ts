import { Color, DynamicDrawUsage, InstancedMesh, MeshPhysicalMaterial, Object3D } from "three";
import type { Texture } from "three";
import { sparks, tileShape, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/dance.json";

const BACKDROP = /* glsl */ `
  const float SHORE = 0.46;
  float peaks(float x) { return noise(vec2(x * 2.2, 1.0)) * 0.13 + noise(vec2(x * 7.0, 5.0)) * 0.03; }
  vec3 sky(vec2 p) {
    vec3 color = mix(vec3(0.10, 0.17, 0.30), vec3(0.01, 0.02, 0.07), smoothstep(SHORE, 1.0, p.y));
    vec2 moon = p - vec2(0.0, 0.82);
    color += vec3(0.75, 0.85, 1.0) * (smoothstep(0.085, 0.08, length(moon)) * (0.75 + 0.25 * noise(p * 26.0)) + exp(-length(moon) * 7.0) * 0.45);
    vec2 cell = floor(p * 44.0);
    color += step(0.965, hash(cell)) * smoothstep(0.2, 0.0, length(fract(p * 44.0) - 0.5)) * 0.7;
    color = mix(color, vec3(0.06, 0.10, 0.18), smoothstep(0.004, -0.004, p.y - SHORE - 0.05 - peaks(p.x + 3.0)));
    color = mix(color, vec3(0.02, 0.04, 0.08), smoothstep(0.004, -0.004, p.y - SHORE - peaks(p.x * 1.5 + 9.0) * 0.6));
    return color;
  }
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    vec3 color = sky(p);
    if (p.y < SHORE) {
      float deep = SHORE - p.y, far = 1.0 / (deep + 0.04);
      float swell = noise(vec2(p.x * far * 1.6 - time * 0.5, far * 2.0 + time * 0.7)) - 0.5;
      color = sky(vec2(p.x + swell * 0.05 * (1.0 + deep * 3.0), SHORE + deep * 1.1 + swell * 0.09)) * 0.62 + vec3(0.0, 0.015, 0.03);
      // The moon breaks up on the water.
      color += vec3(0.7, 0.82, 1.0) * smoothstep(0.62, 0.8, swell + 0.5) * exp(-abs(p.x) * 9.0) * 0.5;
    }
    float mist = fbm(vec2(p.x * 2.0 + time * 0.06, p.y * 7.0));
    color += vec3(0.35, 0.45, 0.6) * mist * exp(-abs(p.y - SHORE) * 16.0) * 0.55;
    color += vec3(0.6, 0.75, 1.0) * flash * 0.25;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** The discards drift away, and nobody wanted them. */
function drift(face: Texture): Actor {
  const object = new InstancedMesh(tileShape(), tileSkin(face), 22), poser = new Object3D();
  object.instanceMatrix.setUsage(DynamicDrawUsage);
  object.frustumCulled = false;
  const each = Array.from({ length: object.count }, (_, i) => ({ start: (i * 0.618) % 1, lane: (i * 0.37) % 1, turn: i * 2.4, up: i % 3 !== 0 }));
  return {
    object,
    frame(time, _step, _burst, _ended, view) {
      each.forEach(({ start, lane, turn, up }, i) => {
        const near = 0.25 + lane * 0.75, wide = view.halfWidth * 1.6 + 1.2;
        const along = (start + time * 0.022 * (0.5 + near)) % 1;
        poser.position.set((along * 2 - 1) * wide, -view.halfHeight * (0.12 + near * 0.95) + Math.sin(time * 1.2 + turn) * 0.025, -2.6 + near * 2.4);
        poser.rotation.set((up ? -1.15 : 1.95) + Math.sin(time * 0.9 + turn) * 0.09, Math.sin(time * 0.7 + turn) * 0.08, turn + time * 0.05);
        poser.scale.setScalar(0.42);
        poser.updateMatrix();
        object.setMatrixAt(i, poser.matrix);
      });
      object.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Nobody won: a quiet river at night. */
export const river: MakeStyle = ({ face }) => ({
  backdrop: BACKDROP,
  uniforms: {},
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0xe6eef8, metalness: 0.6, roughness: 0.35, clearcoat: 0.6 }),
    new MeshPhysicalMaterial({ color: 0x24508a, metalness: 0.6, roughness: 0.3, emissive: 0x0a2a60, emissiveIntensity: 0.6 }),
  ],
  warm: 0x4080d0, warmth: 0.5, bloom: 0.12, shake: 0.03, hidesTile: true,
  cast: [drift(face), sparks(34, new Color(0xbfe08a), 0.3)],
});
