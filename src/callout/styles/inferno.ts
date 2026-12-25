import { Color, MeshPhysicalMaterial, PointLight } from "three";
import { dragons, sparks, tileBurst } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/brush.json";

/** How each level looks. Every number only ever goes up. */
interface Look {
  readonly metal: number;
  readonly glow: number;
  readonly glowColor: number;
  /** How high the fire climbs, 0 to 1. */
  readonly fire: number;
  readonly embers: number;
  readonly bloom: number;
  readonly shake: number;
  readonly lightning: number;
  readonly rays: number;
  readonly swirl: number;
}
const LOOKS: readonly Look[] = [
  { metal: 0xc9d1da, glow: 0.0, glowColor: 0x334455, fire: 0.0, embers: 40, bloom: 0.15, shake: 0.03, lightning: 0, rays: 0.0, swirl: 0 },
  { metal: 0xe8b04a, glow: 0.12, glowColor: 0xff7a18, fire: 0.16, embers: 140, bloom: 0.3, shake: 0.07, lightning: 0, rays: 0.12, swirl: 0 },
  { metal: 0xffb13d, glow: 0.3, glowColor: 0xff4a0a, fire: 0.5, embers: 420, bloom: 0.5, shake: 0.14, lightning: 0, rays: 0.25, swirl: 0 },
  { metal: 0xffa62b, glow: 0.45, glowColor: 0xff3205, fire: 0.72, embers: 800, bloom: 0.65, shake: 0.2, lightning: 0, rays: 0.4, swirl: 0.3 },
  { metal: 0xffc14d, glow: 0.55, glowColor: 0xff2a10, fire: 0.88, embers: 1200, bloom: 0.8, shake: 0.27, lightning: 0.7, rays: 0.55, swirl: 0.6 },
  { metal: 0xffcf66, glow: 0.65, glowColor: 0xff2040, fire: 1.0, embers: 1700, bloom: 0.95, shake: 0.34, lightning: 1.0, rays: 0.75, swirl: 0.9 },
  { metal: 0xffe08a, glow: 0.7, glowColor: 0xff8a08, fire: 1.1, embers: 2200, bloom: 0.8, shake: 0.45, lightning: 1.3, rays: 0.9, swirl: 1.0 },
];


const BACKDROP = /* glsl */ `
  uniform float fire, lightning, rays, swirl, gold, cool;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y - 0.5);
    float r = length(p), angle = atan(p.y, p.x);
    vec3 color = mix(vec3(0.02, 0.022, 0.035), vec3(0.05, 0.012, 0.01), min(fire, 1.0)) * (1.15 - r * 0.7);

    // Rays and the shockwave come from behind the word.
    vec2 c = p - vec2(0.0, 0.15);
    float far = length(c), around = atan(c.y, c.x);
    float beams = pow(0.5 + 0.5 * sin(around * 14.0 + time * 0.35 + sin(around * 5.0 - time * 0.2)), 3.0);
    vec3 beam = mix(vec3(0.55, 0.09, 0.015), vec3(0.6, 0.27, 0.03), gold);
    color += beam * beams * rays * burst * 0.55 * smoothstep(0.85, 0.15, far) * smoothstep(0.02, 0.25, far);
    float edge = (far - wave.x) / (0.012 + wave.x * 0.05);
    color += mix(vec3(0.9, 0.3, 0.08), vec3(0.35, 0.55, 0.9), cool) * exp(-edge * edge) * wave.y;

    float a = angle + swirl * (1.6 / (r + 0.25)) - time * 0.9 * swirl;
    float ring = fbm(vec2(a * 2.2, r * 7.0 - time * 1.4));
    color += heat(ring * 1.2) * swirl * 0.22 * smoothstep(0.75, 0.3, r) * smoothstep(0.15, 0.4, r) * burst;

    // Flames climb from the bottom, and up the sides once they are tall enough.
    float side = smoothstep(0.12, 0.5, abs(p.x) / max(aspect, 0.4));
    float reach = fire * burst * (0.42 + 0.6 * side * smoothstep(0.4, 1.0, fire));
    if (reach > 0.001) {
      vec2 q = vec2(p.x * 6.5, at.y * 3.0 - time * 2.1);
      float n = fbm(q + vec2((fbm(q * 0.8 + vec2(3.0, time * 0.4)) - 0.5) * 2.4, 0.0));
      float tall = at.y / reach;
      float flame = (n - 0.24) * 2.5 - tall * 0.95;
      // Thins out as it climbs, so the tips break into tongues.
      vec3 blaze = heat(clamp(flame + 0.12 * (1.0 - tall), 0.0, 1.2));
      color = mix(color, blaze, smoothstep(0.0, 0.35, flame));
      color += vec3(0.32, 0.05, 0.008) * exp(-tall * 2.2) * min(fire, 1.0) * burst;
    }

    if (lightning > 0.0) {
      // Slow enough never to strobe: under two strikes a second.
      float beat = floor(time * 1.6), since = fract(time * 1.6);
      float on = step(0.35, hash(vec2(beat, 9.0))) * exp(-since * 5.0) * burst;
      vec3 tint = mix(vec3(0.5, 0.7, 1.6), vec3(1.5, 1.05, 0.45), gold);
      color += tint * (bolt(p, beat + 0.3) + bolt(p, beat + 5.7) * step(1.0, lightning)) * on * lightning;
    }
    color += mix(vec3(1.0, 0.75, 0.5), vec3(1.0, 0.95, 0.8), gold) * flash * 0.6;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** Fire that climbs higher the more the hand is worth. */
export const inferno: MakeStyle = ({ tier, calm, scene, face, winds }) => {
  const look = LOOKS[tier]!;
  const front = new MeshPhysicalMaterial({
    color: look.metal, metalness: 1, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.15,
    emissive: look.glowColor, emissiveIntensity: 0, iridescence: tier === 6 ? 0.8 : 0, iridescenceIOR: 1.6,
  });
  const edge = new MeshPhysicalMaterial({
    color: tier === 0 ? 0x22303f : 0x6b1204, metalness: 0.8, roughness: 0.35, emissive: look.glowColor, emissiveIntensity: look.glow * 0.8,
  });
  const under = new PointLight(look.glowColor, 0, 14);
  under.position.set(0, -2, 2.5);
  scene.add(under);
  const cast = [
    sparks(look.embers, new Color(tier === 0 ? 0x9fc4ff : tier === 6 ? 0xffa526 : 0xff7a2a), look.swirl),
    ...(tier >= 3 ? [tileBurst(face, [0, 0, 0, 36, 60, 90, 130][tier]!, tier >= 5)] : []),
    ...(tier === 6 ? [dragons(winds ?? [0xffb52e, 0xd8301a])] : []),
  ];
  return {
    backdrop: BACKDROP,
    uniforms: {
      fire: { value: look.fire }, lightning: { value: calm ? 0 : look.lightning }, rays: { value: look.rays },
      swirl: { value: look.swirl }, gold: { value: tier === 6 ? 1 : 0 }, cool: { value: tier === 0 ? 1 : 0 },
    },
    font,
    letters: [front, edge],
    warm: look.glowColor, warmth: 0.25 + look.fire * 0.5, bloom: look.bloom * 0.6, shake: look.shake,
    cast,
    frame(time, burst) {
      front.emissiveIntensity = look.glow * 0.3 * burst * (0.8 + 0.2 * Math.sin(time * 5));
      under.intensity = (1 + 4 * look.fire) * burst * (0.85 + 0.15 * Math.sin(time * 13) * Math.sin(time * 7));
    },
  };
};
