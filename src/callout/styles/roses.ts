import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry } from "three";
import { drawn } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/marker.json";
import { gradient } from "./slides";

const BACKDROP = /* glsl */ `
  uniform float power;
  float glint(vec2 p) { return max(0.0, 1.0 - length(p) * 2.4) * 0.35 + 0.012 / (abs(p.x) * abs(p.y) * 90.0 + 0.012) * max(0.0, 1.0 - length(p) * 1.9); }
  void main() {
    // Saved, sent and saved again so often that it has gone blocky, at eight frames a second.
    float beat = floor(time * 8.0);
    vec2 soft = floor(vec2(at.x * aspect, at.y) * 150.0) / 150.0, block = floor(vec2(at.x * aspect, at.y) * 26.0);
    vec2 p = soft - vec2(aspect * 0.5, 0.0);
    vec3 color = mix(vec3(0.85, 0.42, 0.22), vec3(0.12, 0.30, 0.72), smoothstep(0.25, 0.95, p.y));
    color = mix(color, vec3(0.85, 0.28, 0.50), exp(-abs(p.y - 0.62) * 7.0) * 0.7);
    vec2 sun = p - vec2(0.0, 0.6);
    float ray = 0.5 + 0.5 * sin(atan(sun.y, sun.x) * 18.0 + time * 0.3);
    color += vec3(1.0, 0.92, 0.6) * (exp(-length(sun) * 7.0) * 0.7 + ray * exp(-length(sun) * 3.0) * (0.12 + 0.2 * burst * power));
    float cloud = fbm(vec2(p.x * 3.0 + time * 0.04, p.y * 6.0));
    color = mix(color, vec3(1.0, 0.95, 0.98), smoothstep(0.55, 0.75, cloud) * smoothstep(0.4, 0.8, p.y) * 0.45);
    color = mix(color, vec3(0.10, 0.34, 0.10) + 0.1 * noise(p * 30.0), smoothstep(0.004, -0.004, p.y - 0.2 - 0.04 * sin(p.x * 5.0)));
    color += (hash(block + 7.0) - 0.5) * 0.045;
    for (int i = 0; i < 2; i++) {
      float n = 5.0 + float(i) * 4.0;
      vec2 q = vec2(at.x * aspect, at.y) * n, cell = floor(q);
      float seed = hash(cell + float(i) * 9.0), on = step(1.0 - 0.32 - burst * power * 0.4, hash(cell + floor((beat + seed * 8.0) / 3.0)));
      vec3 tint = seed < 0.33 ? vec3(1.0, 0.95, 0.5) : seed < 0.66 ? vec3(1.0, 0.65, 0.95) : vec3(1.0);
      color += tint * glint(fract(q) - 0.5) * on * 0.8;
    }
    color += flash * 0.2;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const rose = (light: string, deep: string) => drawn(256, 256, (pen) => {
  for (const turn of [0.5, 2.5, 4.4]) {
    pen.save(); pen.translate(128, 128); pen.rotate(turn); pen.beginPath(); pen.moveTo(50, 0); pen.quadraticCurveTo(92, -42, 126, 0); pen.quadraticCurveTo(92, 42, 50, 0);
    const leaf = pen.createLinearGradient(50, 0, 126, 0); leaf.addColorStop(0, "#0c4a18"); leaf.addColorStop(1, "#4fbf4a"); pen.fillStyle = leaf; pen.fill(); pen.strokeStyle = "#0a3c12"; pen.lineWidth = 2; pen.stroke(); pen.restore();
  }
  // Petals from the outside in, each turned a little from the last.
  for (let ring = 0; ring < 5; ring++) {
    const petals = 6 - Math.floor(ring / 2), away = 48 - ring * 11, big = 42 - ring * 7;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2 + ring * 0.7, x = 128 + Math.cos(a) * away, y = 128 + Math.sin(a) * away;
      const paint = pen.createRadialGradient(x + Math.cos(a) * big * 0.7, y + Math.sin(a) * big * 0.7, 2, x, y, big * 1.25);
      paint.addColorStop(0, light); paint.addColorStop(1, deep);
      pen.beginPath(); pen.ellipse(x, y, big, big * 0.82, a + Math.PI / 2, 0, 7); pen.fillStyle = paint; pen.fill(); pen.strokeStyle = "rgb(60 0 20 / 0.35)"; pen.lineWidth = 2; pen.stroke();
    }
  }
});

const wing = (color: string) => drawn(128, 160, (pen) => {
  pen.beginPath(); pen.moveTo(0, 84); pen.bezierCurveTo(20, 0, 120, -10, 124, 40); pen.bezierCurveTo(124, 76, 70, 88, 40, 88); pen.bezierCurveTo(90, 92, 104, 128, 78, 148); pen.bezierCurveTo(48, 166, 12, 124, 0, 92); pen.closePath();
  const paint = pen.createRadialGradient(10, 84, 4, 40, 70, 100); paint.addColorStop(0, "#fff"); paint.addColorStop(0.45, color); paint.addColorStop(1, "#1a1040"); pen.fillStyle = paint; pen.fill();
  pen.fillStyle = "#fff"; for (const [x, y, r] of [[104, 32, 6], [90, 20, 4], [80, 130, 5]] as const) { pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill(); }
});

function bouquet(tier: number): Actor {
  const object = new Group();
  const colors = [rose("#ff9ab0", "#b00630"), rose("#ffd0e6", "#e0408c"), rose("#fff3b0", "#f0a020")];
  const count = 9 + tier * 2;
  const flowers = Array.from({ length: count }, (_, i) => {
    const flower = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: colors[i % 3]!, transparent: true }));
    object.add(flower);
    return flower;
  });
  const flying = Array.from({ length: 1 + Math.ceil(tier / 2) }, (_, i) => {
    const butterfly = new Group(), map = wing(["#40a8ff", "#ff70c0", "#ffb020"][i % 3]!);
    const wings = [-1, 1].map((side) => {
      const half = new Group(), shape = new Mesh(new PlaneGeometry(0.8, 1).translate(0.4, 0, 0), new MeshBasicMaterial({ map, transparent: true, side: DoubleSide }));
      half.scale.x = side;
      half.add(shape);
      butterfly.add(half);
      return { shape, side };
    });
    object.add(butterfly);
    return { butterfly, wings };
  });
  return {
    object,
    frame(time, _step, _burst, ended, view) {
      const wide = view.halfWidth * 1.2, high = view.halfHeight * 1.2, size = Math.min(1.1, wide * 0.62);
      flowers.forEach((flower, i) => {
        // Most along the bottom, some hanging from the top corners.
        const top = i % 3 === 2, k = (i * 0.618) % 1, side = i % 2 ? 1 : -1;
        const x = top ? side * wide * (0.98 - k * 0.35) : ((i / count) * 2 - 1) * wide * 1.05, y = top ? high * (0.97 - k * 0.12) : -high * (0.96 - k * 0.14);
        const bloom = 1 - Math.pow(1 - Math.min(1, Math.max(0, time * 1.2 - i * 0.06)), 3), pulse = ended > 0 ? 1 + 0.09 * Math.sin(time * 5 + i) : 1;
        flower.position.set(x, y, -1.2 + i * 0.01);
        flower.rotation.z = i * 1.3 + Math.sin(time * 0.8 + i) * 0.1;
        flower.scale.setScalar(size * bloom * pulse * (0.75 + k * 0.4));
      });
      flying.forEach(({ butterfly, wings }, i) => {
        const go = time * (0.35 + i * 0.07) + i * 2.1;
        butterfly.position.set(Math.sin(go) * wide * 0.85, Math.sin(go * 1.7 + i) * high * 0.5 + 0.15, 0.7);
        butterfly.rotation.z = Math.cos(go) * 0.4;
        butterfly.scale.setScalar(0.42);
        for (const { shape } of wings) shape.rotation.y = -0.25 - Math.abs(Math.sin(time * 9 + i)) * 1.05;
      });
    },
  };
}

/** Sent to the family group at 5:42 in the morning. */
export const roses: MakeStyle = ({ tier, calm }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: calm ? 0 : 0.2 + tier / 8 } },
  font,
  letters: [
    new MeshPhysicalMaterial({ map: gradient(font.unitsPerEm, [[0, "#fff6a0"], [0.35, "#ff70c8"], [0.7, "#b030e0"], [1, "#5020c0"]], false), roughness: 0.3, clearcoat: 1, emissive: 0xff50b0, emissiveIntensity: 0.05 }),
    new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, clearcoat: 1, emissive: 0xffffff, emissiveIntensity: 0.1 }),
  ],
  warm: 0xffd0a0, warmth: 0.5, bloom: 0.03, shake: 0.01 + tier * 0.01,
  cast: [bouquet(tier)],
});
