import { Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry } from "three";
import { drawn, sparks } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/serif.json";
import { gradient } from "./slides";

const BACKDROP = /* glsl */ `
  uniform float power;
  float lick(vec2 p, float n) {
    // One long airbrushed tongue of flame, curling as it goes up.
    float x = p.x * n + sin(p.y * 7.0 + time * 1.3 + floor(p.x * n)) * 0.22 * p.y * 3.0;
    float tall = 0.20 + 0.16 * hash(vec2(floor(x), n)) + 0.03 * sin(time * 3.0 + floor(x) * 2.0);
    return tall * (0.6 + burst * power) * pow(max(0.0, 1.0 - abs(fract(x) - 0.5) * 2.0), 0.65) - p.y;
  }
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    vec3 color = mix(vec3(0.10, 0.03, 0.28), vec3(0.0, 0.015, 0.09), smoothstep(0.2, 1.0, p.y));
    float cloud = fbm(vec2(p.x * 2.4 + time * 0.05, p.y * 4.0));
    color += mix(vec3(0.05, 0.25, 0.55), vec3(0.5, 0.1, 0.55), p.y) * smoothstep(0.4, 0.8, cloud) * 0.7;
    vec2 moon = p - vec2(0.0, 0.76);
    float far = length(moon) / 0.19;
    color += vec3(0.4, 0.65, 1.0) * exp(-far * 1.3) * 1.2;
    float rock = noise(p * 13.0) * 0.6 + noise(p * 31.0) * 0.4;
    color = mix(color, vec3(0.86, 0.93, 1.0) * (0.55 + 0.6 * rock), smoothstep(1.0, 0.975, far));
    vec2 cell = floor(p * 40.0);
    color += step(0.96, hash(cell)) * smoothstep(0.22, 0.0, length(fract(p * 40.0) - 0.5)) * step(1.0, far) * (0.5 + 0.5 * sin(time * 4.0 + cell.x));
    float pines = 0.235 + 0.075 * abs(fract(p.x * 9.0) - 0.5) + 0.05 * noise(vec2(p.x * 4.0, 2.0)) + 0.02 * abs(fract(p.x * 31.0) - 0.5);
    color = mix(color, vec3(0.01, 0.02, 0.06), smoothstep(0.004, -0.004, p.y - pines));
    if (burst > 0.4) color += vec3(0.6, 0.7, 1.0) * bolt(p, 0.0) * power;
    float a = max(lick(p, 5.0), lick(p + vec2(0.13, 0.0), 3.4));
    vec3 paint = mix(vec3(0.95, 0.08, 0.02), vec3(1.0, 0.85, 0.15), smoothstep(0.0, 0.17, a));
    color = mix(color, paint, smoothstep(0.0, 0.012, a));
    color = mix(color, vec3(0.25, 0.55, 1.0), smoothstep(0.009, 0.0, abs(a)) * 0.9);
    color += vec3(0.7, 0.8, 1.0) * flash * 0.4;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** Sitting, head thrown back, nose up and to the right. */
const WOLF = "M172 22 L150 44 L166 46 L142 70 C140 84 146 98 142 110 L154 122 L145 130 L156 146 L146 154 C152 178 150 214 151 262 L166 274 L166 284 L130 284 C132 254 128 236 116 222 C110 240 114 262 128 274 L128 284 L58 284 C30 288 2 276 -12 250 C6 262 22 258 32 248 C22 206 42 168 66 140 L58 134 L72 122 L66 112 L80 102 L74 90 L86 82 L76 54 L100 64 L98 46 L114 58 C130 46 150 28 172 22 Z";

function wolves(tier: number): Actor {
  const object = new Group();
  const skin = drawn(256, 384, (pen) => {
    pen.translate(40, 60);
    const body = new Path2D(WOLF), fur = pen.createLinearGradient(170, 20, -10, 280);
    for (const [at, color] of [[0, "#e8f0ff"], [0.3, "#8494b8"], [0.6, "#36405e"], [1, "#10142a"]] as const) fur.addColorStop(at, color);
    pen.shadowColor = "#9ad0ff"; pen.shadowBlur = 16;
    pen.fillStyle = fur; pen.fill(body);
    pen.shadowBlur = 0; pen.clip(body);
    // Fur, one airbrushed hair at a time.
    for (let i = 0; i < 620; i++) {
      const x = (i * 97.3) % 190 - 15, y = (i * 61.7) % 270 + 20, long = 9 + (i % 7) * 2;
      pen.strokeStyle = i % 2 ? "rgb(225 236 255 / 0.32)" : "rgb(8 10 28 / 0.42)"; pen.lineWidth = 1.6;
      pen.beginPath(); pen.moveTo(x, y); pen.quadraticCurveTo(x - 2, y + long * 0.6, x - 7, y + long); pen.stroke();
    }
    pen.fillStyle = "#ffcf40"; pen.beginPath(); pen.ellipse(127, 55, 5, 2.4, -0.7, 0, 7); pen.fill();
    pen.fillStyle = "#0a0a12"; pen.beginPath(); pen.arc(169, 25, 5, 0, 7); pen.fill();
  });
  // Three wolves, one moon.
  const pack = Array.from({ length: tier >= 4 ? 3 : tier >= 2 ? 2 : 1 }, (_, i) => {
    const wolf = new Mesh(new PlaneGeometry(1, 1.5), new MeshBasicMaterial({ map: skin, transparent: true }));
    object.add(wolf);
    return { wolf, x: [-0.52, 0.55, 0.02][i]!, y: [-0.42, -0.46, -0.6][i]!, size: [1.25, 1.1, 1.35][i]!, way: [1, -1, 1][i]! };
  });
  return {
    object,
    frame(time, _step, _burst, ended, view) {
      pack.forEach(({ wolf, x, y, size, way }, i) => {
        const rise = 1 - Math.pow(1 - Math.min(1, Math.max(0, time * 0.9 - i * 0.25)), 3), howl = ended > 0 ? Math.max(0, Math.sin(ended * 1.6 - i * 0.6)) : 0;
        const big = size * Math.min(1, view.halfWidth) * (1 + howl * 0.06);
        wolf.scale.set(big * way, big * (1 + howl * 0.05), 1);
        wolf.position.set(x * view.halfWidth * 1.2, y * view.halfHeight - (1 - rise) * 2.4, -1.3 + i * 0.12);
        wolf.rotation.z = way * howl * 0.07;
      });
    },
  };
}

/** Available on a black T-shirt in every size above large. */
export const wolf: MakeStyle = ({ tier, calm }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: calm ? 0 : 0.3 + tier / 10 } },
  font,
  letters: [
    // Chrome, the way it was painted on vans: sky above, desert below.
    new MeshPhysicalMaterial({ map: gradient(font.unitsPerEm, [[0, "#1858c8"], [0.3, "#a8dcff"], [0.48, "#ffffff"], [0.52, "#4a2008"], [0.68, "#d88830"], [1, "#fff0c0"]], false), metalness: 0.25, roughness: 0.15, clearcoat: 1 }),
    new MeshPhysicalMaterial({ color: 0x8a1010, metalness: 0.7, roughness: 0.2, clearcoat: 1, emissive: 0x500404, emissiveIntensity: 0.5 }),
  ],
  warm: 0xff7a30, warmth: 0.6, bloom: 0.1 + tier * 0.02, shake: 0.04 + tier * 0.04,
  cast: [wolves(tier), sparks(20 + tier * 25, new Color(0xffa040), 0)],
});
