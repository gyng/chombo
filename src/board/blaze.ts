import { Color, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import type { Camera, Object3D } from "three";
import type { CallStyle } from "../look/table-styles";
import type { MeldType } from "../score/types";

/*
 * Fire for what is called out: small versions of the win screens, over the table.
 * One sheet of flame burns behind the lettering, and one goes up where the tiles land, with the cloth glowing under it.
 */
export type Blazing = MeldType | "kan" | "riichi";
interface Look { readonly deep: string; readonly mid: string; readonly hot: string; readonly high: number; readonly bolts: number }
const LOOKS: Record<"chi" | "pon" | "kan" | "riichi", Look> = {
  chi: { deep: "#00452f", mid: "#1fd08a", hot: "#e2fff0", high: 0.62, bolts: 0 },
  pon: { deep: "#8a1c00", mid: "#ff7a12", hot: "#fff0a0", high: 0.85, bolts: 0 },
  kan: { deep: "#5a0010", mid: "#ff2a18", hot: "#ffd890", high: 1, bolts: 1 },
  riichi: { deep: "#7a0010", mid: "#ff4a10", hot: "#fff2ae", high: 1, bolts: 0 },
};
/** The other styles have one set of colors, and only burn higher or lower. The number picks the shape in the shader. */
const STYLES: Record<Exclude<CallStyle, "fire">, Pick<Look, "deep" | "mid" | "hot"> & { readonly shape: number }> = {
  storm: { deep: "#0a1f66", mid: "#3f8cff", hot: "#eaf6ff", shape: 0 },
  sakura: { deep: "#d9487e", mid: "#ff9cc2", hot: "#fff0f6", shape: 1 },
  neon: { deep: "#6a00ff", mid: "#ff2bd6", hot: "#5ff6ff", shape: 2 },
  ink: { deep: "#050505", mid: "#141414", hot: "#d8a63a", shape: 3 },
};
function lookOf(what: Blazing, style: CallStyle): Look & { readonly shape: number; /** Lightning behind the lettering too. */ readonly everywhere: boolean } {
  const own = LOOKS[what === "chi" || what === "pon" || what === "riichi" ? what : "kan"];
  return style === "fire" ? { ...own, shape: 0, everywhere: false } : { ...own, ...STYLES[style], everywhere: true, bolts: style === "storm" ? Math.max(0.6, own.bolts) : 0 };
}
/** How long a fire burns, in seconds. */
const LASTS = 1.25;
/** Where the lettering stands, as `called.module.css` places it. Fire starts at its feet. */
const LETTERS = [[-4.2, 6.6], [4.8, 4.8], [4, -4.2], [-4.8, -2.2]] as const;

const NOISE = /* glsl */ `
  uniform float age, power, seed;
  uniform vec2 size;
  uniform vec3 deep, mid, hot;
  varying vec2 at;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, part = 0.5;
    for (int i = 0; i < OCTAVES; i++) { sum += part * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; part *= 0.5; }
    return sum;
  }
  vec3 heat(float h) { return mix(mix(deep, mid, smoothstep(0.0, 0.42, h)), hot, smoothstep(0.42, 1.0, h)); }
`;
const VERTEX = /* glsl */ `varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Tongues that climb, thin out and break off. */
const FLAMES = /* glsl */ `
  ${NOISE}
  uniform float bolts, shape;
  /** Petals blown upwards, turning over as they go. */
  vec4 petals(vec2 p, float body) {
    vec4 all = vec4(0.0);
    for (int i = 0; i < 3; i++) {
      float f = float(i), big = 0.8 + f * 0.3;
      vec2 q = p * big + vec2(sin(age * 2.0 + p.y * 0.7 + f) * 0.4 - age * 0.8, -age * (2.4 + f)) + f * 13.7 + seed;
      vec2 cell = floor(q), way = vec2(hash(cell), hash(cell + 5.3));
      vec2 d = fract(q) - 0.5 - (way - 0.5) * 0.45;
      float turn = way.x * 6.28 + age * (3.0 + way.y * 5.0), c = cos(turn), s = sin(turn);
      d = mat2(c, -s, s, c) * d;
      d.x /= 0.4 + 0.6 * abs(cos(turn * 0.8 + way.y * 6.0));
      // Round at one end, pointed at the other, with a notch.
      float petal = smoothstep(0.03, -0.01, length(vec2(d.x * (1.5 + d.y * 2.4), d.y)) - 0.25 + 0.07 * smoothstep(0.05, 0.0, abs(d.x)) * step(0.0, -d.y)) * step(way.y, power * (1.15 - at.y) * (0.3 + body));
      all = mix(all, vec4(mix(mid, hot, way.x), 1.0), petal);
    }
    return vec4(all.rgb * all.a, all.a);
  }
  /** Bars that jump, like a level meter. */
  vec4 bars(float body) {
    vec2 grid = at * vec2(size.x * 2.4, size.y * 3.2), cell = floor(grid), part = fract(grid);
    float high = (0.25 + 0.75 * noise(vec2(cell.x * 3.1 + seed, age * 9.0))) * power * (0.3 + 0.7 * body) * size.y * 3.2;
    float on = step(cell.y, high) * step(0.14, part.x) * step(0.22, part.y);
    vec3 color = mix(hot, mid, smoothstep(0.0, 0.55, at.y));
    float halo = exp(-max(cell.y - high, 0.0) * 0.6) * 0.25 * body * power;
    return vec4(color * (on * 0.95 + halo), on * 0.8 + halo * 0.4);
  }
  void main() {
    if (shape > 0.5 && shape < 2.5) {
      float middle = at.x * 2.0 - 1.0, full = 1.0 - middle * middle;
      gl_FragColor = shape < 1.5 ? petals(at * size, full) : bars(full);
      return;
    }
    vec2 p = at * size;
    float x = at.x * 2.0 - 1.0, body = 1.0 - x * x;
    float n = fbm(vec2(p.x * 0.8 + seed + (noise(vec2(p.y * 0.6, age * 3.0)) - 0.5) * 0.7, p.y * 0.5 - age * 5.5));
    float flame = (n - 0.16) * 2.5 - at.y * 1.25 / max(power * (0.35 + 0.65 * body), 0.02) - smoothstep(0.7, 1.0, abs(x)) * 1.2;
    float cover = smoothstep(0.0, 0.3, flame) * smoothstep(0.0, 0.2, at.y - 0.05 * noise(vec2(p.x * 2.0, seed)));
    vec3 color = heat(flame) * cover;
    // Ink is the same shape with a hard edge, lined in gold.
    if (shape > 2.5) {
      cover = smoothstep(0.1, 0.16, flame);
      color = mix(hot, deep, smoothstep(0.16, 0.24, flame)) * cover;
    }
    // Bolts come down for a moment, two at a time.
    float strike = bolts * step(0.35, hash(vec2(floor(age * 22.0), seed))) * smoothstep(0.55, 0.08, age);
    for (int i = 0; i < 2; i++) {
      float way = seed * 7.0 + float(i) * 3.7;
      float path = 0.5 + (hash(vec2(way, 1.0)) - 0.5) * 0.5 * at.y + (fbm(vec2(at.y * 3.0 + way, way)) - 0.5) * 0.5 * at.y;
      float bolt = max(0.0, 0.012 / (abs(at.x - path) + 0.008) - 0.07) * smoothstep(1.0, 0.85, at.y) * strike * smoothstep(0.02, 0.1, min(at.x, 1.0 - at.x));
      color += mix(hot, vec3(1.0), 0.6) * bolt * 0.7;
      cover = min(1.0, cover + bolt * 0.3);
    }
    gl_FragColor = vec4(color, cover * 0.85);
  }
`;
/** The cloth, glowing in cracks that run outwards. */
const GLOW = /* glsl */ `
  ${NOISE}
  void main() {
    vec2 p = at * 2.0 - 1.0;
    float r = length(p), far = smoothstep(0.0, 0.25, age);
    float cracks = smoothstep(0.16, 0.0, abs(fbm(p * 3.2 + seed) - 0.47)) * smoothstep(far, far * 0.3, r);
    float pool = exp(-r * r * 7.0);
    float light = (cracks * 0.9 + pool * 0.75) * power * smoothstep(1.0, 0.7, r);
    gl_FragColor = vec4(heat(light) * light, light * 0.35);
  }
`;

interface Fire { readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>; start: number; high: number }

export function blazeOf(fine: boolean) {
  const sheet = new PlaneGeometry(1, 1);
  const fireOf = (fragmentShader: string, order: number, over: boolean): Fire => {
    const material = new ShaderMaterial({
      defines: { OCTAVES: fine ? 4 : 3 }, vertexShader: VERTEX, fragmentShader, transparent: true, premultipliedAlpha: true, blending: NormalBlending, depthWrite: false, depthTest: !over,
      uniforms: {
        age: { value: 0 }, power: { value: 0 }, seed: { value: 0 }, bolts: { value: 0 }, shape: { value: 0 }, size: { value: { x: 1, y: 1 } },
        deep: { value: new Color() }, mid: { value: new Color() }, hot: { value: new Color() },
      },
    });
    const mesh = new Mesh(sheet, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return { mesh, start: -1e9, high: 1 };
  };
  const word = fireOf(FLAMES, 12, true), hit = fireOf(FLAMES, 11, true), glow = fireOf(GLOW, 10, false), all = [word, hit, glow];
  glow.mesh.rotation.x = -Math.PI / 2;
  /** Kept as they are written, because these shaders draw straight to the screen. */
  const raw = (color: { value: Color }, text: string) => color.value.setStyle(text, "srgb-linear");

  function light(fire: Fire, look: ReturnType<typeof lookOf>, now: number, wide: number, tall: number) {
    const { uniforms } = fire.mesh.material;
    raw(uniforms.deep as { value: Color }, look.deep);
    raw(uniforms.mid as { value: Color }, look.mid);
    raw(uniforms.hot as { value: Color }, look.hot);
    uniforms.seed!.value = Math.random() * 50;
    uniforms.bolts!.value = fire === hit || look.everywhere ? look.bolts : 0;
    uniforms.shape!.value = look.shape;
    uniforms.size!.value = { x: wide, y: tall };
    fire.mesh.scale.set(wide, tall, 1);
    fire.start = now;
    fire.high = look.high;
  }
  const up = new Vector3();
  /** Facing the camera, with its lower edge at a place on the table. */
  function stand(fire: Fire, x: number, z: number, tall: number, camera: Camera) {
    fire.mesh.quaternion.copy(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    fire.mesh.position.set(x, 0.4, z).addScaledVector(up, tall / 2);
  }

  return {
    things: all.map(({ mesh }): Object3D => mesh),
    /** Fire behind the lettering, as the call is made. */
    called(what: Blazing, style: CallStyle, seat: number, now: number, camera: Camera) {
      const [x, z] = LETTERS[seat]!, across = what === "riichi";
      light(word, lookOf(what, style), now, across ? 24 : 11, across ? 9 : 7);
      stand(word, across ? 0 : x, across ? (seat % 2 ? 1.6 : z) : z, across ? 9 : 7, camera);
    },
    /** Fire where the tiles have hit the table. */
    landed(what: Blazing, style: CallStyle, at: Vector3, now: number, camera: Camera) {
      const look = lookOf(what, style), wide = 6 + look.high * 3, tall = look.bolts ? 13 : 4 + look.high * 3;
      light(hit, look, now, wide, tall);
      stand(hit, at.x, at.z + 0.6, tall, camera);
      // Taller for the lightning, but the fire itself stays low.
      if (look.bolts) hit.high = 0.62;
      light(glow, look, now, 11, 11);
      glow.mesh.position.set(at.x, 0.04, at.z);
    },
    /** How brightly it burns now, from 0 to 1, or null once everything is out. */
    move(now: number): { readonly power: number; readonly at: Vector3; readonly color: Color } | null {
      let brightest = 0, burning = false, from = word;
      for (const fire of all) {
        const age = (now - fire.start) / 1000, { uniforms } = fire.mesh.material;
        fire.mesh.visible = age >= 0 && age < LASTS;
        if (!fire.mesh.visible) continue;
        burning = true;
        const power = Math.min(1, age / 0.09) * (1 - Math.max(0, (age - 0.4) / (LASTS - 0.4)) ** 1.4);
        uniforms.age!.value = age;
        uniforms.power!.value = power * fire.high;
        if (power > brightest) { brightest = power; from = fire; }
      }
      return burning ? { power: brightest, at: from.mesh.position, color: from.mesh.material.uniforms.mid!.value as Color } : null;
    },
    close() { sheet.dispose(); for (const { mesh } of all) mesh.material.dispose(); },
  };
}
