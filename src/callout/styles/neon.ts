import { Color, MeshPhysicalMaterial } from "three";
import { dragons, sparks, tileBurst } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/train.json";

const BACKDROP = /* glsl */ `
  uniform float power, lightning;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y - 0.5);
    float horizon = 0.36, up = at.y - horizon;
    vec3 pink = vec3(1.0, 0.08, 0.55), blue = vec3(0.05, 0.55, 1.0);
    vec3 color = mix(vec3(0.16, 0.02, 0.2), vec3(0.006, 0.008, 0.035), smoothstep(-0.05, 0.6, up));
    // Stars, then a sun cut into strips.
    vec2 cell = floor(p * 70.0);
    float star = step(0.985, hash(cell)) * smoothstep(0.5, 0.0, length(fract(p * 70.0) - 0.5));
    color += star * (0.4 + 0.6 * sin(time * 2.0 + hash(cell + 3.0) * 40.0)) * step(0.0, up);
    float size = 0.13 + 0.12 * power * burst;
    vec2 s = p - vec2(0.0, horizon - 0.5 + size * 0.75);
    float disc = smoothstep(size, size - 0.004, length(s));
    float strip = step(0.0, sin((s.y - time * 0.012) * 170.0) + 0.4 + s.y / size * 1.6);
    color = mix(color, mix(pink, vec3(1.3, 0.75, 0.15), smoothstep(-size, size, s.y)) * 0.95, disc * strip * step(0.0, up));
    color += pink * 0.28 * exp(-max(length(s) - size, 0.0) * 9.0) * step(0.0, up);
    // A skyline with lit windows.
    float block = floor((p.x + 9.0) * 13.0);
    float tall = 0.025 + 0.12 * hash(vec2(block, 2.0)) * smoothstep(0.03, 0.3, abs(p.x));
    if (up > 0.0 && up < tall) {
      vec2 window = vec2(fract((p.x + 9.0) * 52.0), fract(at.y * 110.0));
      float lit = step(0.62, hash(vec2(floor((p.x + 9.0) * 52.0), floor(at.y * 110.0)))) * step(0.25, window.x) * step(0.35, window.y);
      color = vec3(0.012, 0.01, 0.03) + lit * mix(blue, pink, hash(vec2(block, 5.0))) * 0.6;
    }
    // The road: a grid rushing towards you.
    if (up < 0.0) {
      float depth = 0.12 / (-up + 0.004);
      vec2 g = vec2(p.x * depth * 5.0, depth * 2.2 + time * (1.2 + power * 4.0));
      vec2 line = abs(fract(g) - 0.5);
      float wide = 0.03 + depth * 0.012;
      float grid = smoothstep(0.5 - wide, 0.5, line.x) + smoothstep(0.5 - wide, 0.5, line.y);
      color = vec3(0.012, 0.004, 0.035) + mix(pink, blue, smoothstep(0.0, 0.36, -up)) * grid * exp(-depth * 0.16) * (0.5 + burst * power);
      color += pink * 0.35 * exp(up * 16.0);
    }
    // Light trails overhead as the hand grows.
    for (int i = 0; i < 7; i++) {
      float f = float(i);
      if (f >= power * 7.0) break;
      float go = fract(time * (0.25 + 0.1 * hash(vec2(f, 1.0))) + hash(vec2(f, 4.0)));
      vec2 way = normalize(vec2(hash(vec2(f, 7.0)) - 0.5, 0.28));
      vec2 q = p - vec2(0.0, horizon - 0.5) - way * go * go * 1.5;
      float along = dot(q, way), off = abs(dot(q, vec2(-way.y, way.x)));
      color += mix(blue, pink, step(0.5, hash(vec2(f, 9.0)))) * exp(-off * (260.0 - 150.0 * go)) * smoothstep(-0.35 * go, 0.0, along) * step(along, 0.0) * 1.8 * burst;
    }
    float edge = (length(p - vec2(0.0, 0.15)) - wave.x) / (0.008 + wave.x * 0.03);
    color += mix(blue, pink, 0.5 + 0.5 * sin(time * 3.0)) * exp(-edge * edge) * wave.y * 1.4;
    if (lightning > 0.0) {
      float beat = floor(time * 1.6);
      color += pink * bolt(p, beat + 0.3) * step(0.4, hash(vec2(beat, 9.0))) * exp(-fract(time * 1.6) * 5.0) * burst * lightning;
    }
    color += vec3(0.8, 0.5, 1.0) * flash * 0.5;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** A night drive: chrome letters, a striped sun and a glowing road. */
export const neon: MakeStyle = ({ tier, calm, face, winds }) => {
  const front = new MeshPhysicalMaterial({
    color: 0xd8e6ff, metalness: 1, roughness: 0.14, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.8, emissive: 0x0a3cff, emissiveIntensity: 0.05,
  });
  const edge = new MeshPhysicalMaterial({ color: 0x20001a, metalness: 0.4, roughness: 0.3, emissive: 0xff1a90, emissiveIntensity: 1 + tier * 0.25 });
  return {
    backdrop: BACKDROP,
    uniforms: { power: { value: calm ? 0.1 : 0.12 + tier * 0.15 }, lightning: { value: tier >= 4 && !calm ? 1 : 0 } },
    font,
    letters: [front, edge], warm: 0xff1a90, warmth: 0.9, bloom: 0.35 + tier * 0.06, shake: 0.02 + tier * 0.035,
    cast: [
      sparks(40 + tier * 90, new Color(0x4ab8ff), 0),
      ...(tier >= 3 ? [tileBurst(face, tier * 16, tier >= 5)] : []),
      ...(tier === 6 ? [dragons(winds ?? [0x18b8ff, 0xff2090], true)] : []),
    ],
  };
};
