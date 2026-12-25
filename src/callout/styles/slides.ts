import { CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, RepeatWrapping } from "three";
import type { Texture } from "three";
import { drawn, tileBurst } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/dela.json";

const BACKDROP = /* glsl */ `
  vec3 slide(float n, vec2 p) {
    float k = mod(n, 4.0);
    vec3 a = k < 1.0 ? vec3(0.02, 0.10, 0.52) : k < 2.0 ? vec3(0.0, 0.32, 0.34) : k < 3.0 ? vec3(0.42, 0.03, 0.30) : vec3(0.10, 0.34, 0.06);
    vec3 b = k < 1.0 ? vec3(0.35, 0.68, 1.0) : k < 2.0 ? vec3(0.95, 0.92, 0.55) : k < 3.0 ? vec3(1.0, 0.62, 0.25) : vec3(0.75, 0.95, 0.5);
    vec3 color = mix(a, b, k < 2.0 ? 1.0 - p.y : length(p - vec2(0.5, 0.3)));
    // A tasteful swoosh, twice.
    color = mix(color, color * 1.35, smoothstep(0.004, 0.0, p.y - 0.2 - 0.09 * sin(p.x * 3.0 + k)));
    color = mix(color, vec3(1.0, 0.8, 0.1), smoothstep(0.005, 0.0, abs(p.y - 0.2 - 0.09 * sin(p.x * 3.0 + k))));
    return color;
  }
  void main() {
    float each = 2.4, n = floor(time / each), t = clamp(fract(time / each) * 2.6, 0.0, 1.0);
    vec2 cell = floor(vec2(at.x * aspect, at.y) * 9.0);
    float wipe;
    float kind = mod(n, 3.0);
    if (kind < 1.0) wipe = step(fract(at.x * aspect * 4.5 + mod(cell.y, 2.0) * 0.5), t);
    else if (kind < 2.0) wipe = step(fract(at.y * 9.0), t);
    else wipe = step(hash(cell + n), t);
    vec3 color = mix(slide(n + 3.0, at), slide(n, at), wipe);
    // Somebody has the laser pointer.
    vec2 dot = vec2(0.5 + 0.34 * sin(time * 1.7) + 0.05 * sin(time * 9.0), 0.44 + 0.2 * cos(time * 2.3) + 0.03 * sin(time * 11.0));
    vec2 d = (at - dot) * vec2(aspect, 1.0);
    color += vec3(1.0, 0.03, 0.05) * (smoothstep(0.009, 0.004, length(d)) * 1.5 + exp(-length(d) * 55.0) * 0.6);
    color += flash * 0.4;
    gl_FragColor = vec4(color, 1.0);
  }
`;

type Pen = CanvasRenderingContext2D;
const outline = (pen: Pen, fill: string, width = 7) => { pen.fillStyle = fill; pen.fill(); pen.lineWidth = width; pen.strokeStyle = "#111"; pen.lineJoin = "round"; pen.stroke(); };
const PICTURES: readonly ((pen: Pen) => void)[] = [
  // Up and to the right.
  (pen) => {
    for (const [i, color] of ["#d83a2a", "#f0a020", "#3a9a40", "#2a60d0"].entries()) { pen.beginPath(); pen.rect(28 + i * 52, 205 - i * 38, 38, 25 + i * 38); outline(pen, color); }
    pen.beginPath(); pen.moveTo(18, 170); pen.lineTo(170, 48); pen.lineTo(158, 32); pen.lineTo(232, 14); pen.lineTo(204, 86); pen.lineTo(190, 70); pen.lineTo(34, 194); pen.closePath(); outline(pen, "#39d048");
  },
  // Employee of the month.
  (pen) => {
    for (const side of [-1, 1]) { pen.beginPath(); pen.ellipse(128 + side * 62, 82, 32, 38, 0, 0, 7); pen.lineWidth = 24; pen.strokeStyle = "#111"; pen.stroke(); pen.lineWidth = 11; pen.strokeStyle = "#ffcf2a"; pen.stroke(); }
    pen.beginPath(); pen.moveTo(62, 26); pen.lineTo(194, 26); pen.quadraticCurveTo(190, 140, 142, 156); pen.lineTo(142, 192); pen.lineTo(178, 198); pen.lineTo(182, 230); pen.lineTo(74, 230); pen.lineTo(78, 198); pen.lineTo(114, 192); pen.lineTo(114, 156); pen.quadraticCurveTo(66, 140, 62, 26); outline(pen, "#ffc81a");
    pen.fillStyle = "#111"; pen.font = "bold 74px Arial, sans-serif"; pen.textAlign = "center"; pen.fillText("1", 128, 112);
  },
  (pen) => {
    pen.beginPath();
    for (let i = 0; i < 32; i++) { const r = i % 2 ? 84 : 122, a = (i / 32) * Math.PI * 2; pen.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.86); }
    pen.closePath(); outline(pen, "#ff2f2f"); pen.fillStyle = "#ffec3a"; pen.font = "italic bold 62px Arial, sans-serif"; pen.textAlign = "center"; pen.translate(128, 150); pen.rotate(-0.12); pen.lineWidth = 10; pen.strokeStyle = "#111"; pen.strokeText("WOW!", 0, 0); pen.fillText("WOW!", 0, 0);
  },
  // An idea.
  (pen) => {
    pen.lineWidth = 9; pen.strokeStyle = "#ffe23a"; for (let i = 0; i < 9; i++) { const a = Math.PI * (0.92 + i * 0.145); pen.beginPath(); pen.moveTo(128 + Math.cos(a) * 92, 104 + Math.sin(a) * 88); pen.lineTo(128 + Math.cos(a) * 118, 104 + Math.sin(a) * 100); pen.stroke(); }
    pen.beginPath(); pen.moveTo(100, 184); pen.quadraticCurveTo(98, 158, 78, 138); pen.arc(128, 100, 64, 2.5, 0.64); pen.quadraticCurveTo(158, 158, 156, 184); pen.closePath(); outline(pen, "#fff59a");
    pen.beginPath(); pen.roundRect(100, 184, 56, 46, 10); outline(pen, "#b8bcc4");
  },
];

function clipArt(tier: number): Actor {
  const object = new Group();
  const pieces = Array.from({ length: 2 + tier * 2 }, (_, i) => {
    const map = drawn(256, 256, PICTURES[i % PICTURES.length]!);
    const piece = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map, transparent: true, side: DoubleSide }));
    piece.visible = false;
    object.add(piece);
    return piece;
  });
  // Around the edges, clear of the word and the points.
  const spots = [[-0.72, 0.8], [0.72, 0.8], [-0.7, -0.52], [0.72, -0.5], [0, 0.88], [0.05, -0.62], [-0.8, 0.55], [0.82, 0.5], [-0.35, 0.68], [0.4, 0.66], [-0.4, -0.7], [0.42, -0.72], [0.8, 0], [-0.8, 0]] as const;
  return {
    object,
    frame(time, _step, _burst, ended, view) {
      pieces.forEach((piece, i) => {
        const age = ended - 0.15 - i * 0.28, land = Math.min(1, Math.max(0, age / 0.75)), left = (1 - land) ** 3;
        piece.visible = age > 0;
        const [x, y] = spots[i % spots.length]!, side = i % 2 ? 1 : -1, size = Math.min(1.05, view.halfWidth * 0.72);
        const hop = Math.abs(Math.sin(land * Math.PI * 2.5)) * (1 - land) * 0.9;
        piece.position.set(x * view.halfWidth * 1.12 + side * left * 4, y * view.halfHeight * 1.12 + hop, -1.4 + i * 0.01);
        piece.rotation.set(0, i % 3 === 0 ? left * 14 : 0, side * left * 7 + Math.sin(time * 2.4 + i) * 0.08);
        piece.scale.setScalar(size * (0.35 + 0.65 * land));
      });
    },
  };
}

/** Letters all the colors of the rainbow, from left to right or top to bottom. */
export function gradient(em: number, stops: readonly (readonly [at: number, color: string])[], across: boolean): Texture {
  const map = drawn(across ? 256 : 4, across ? 4 : 256, (pen) => {
    const { width, height } = pen.canvas, paint = pen.createLinearGradient(0, 0, across ? width : 0, across ? 0 : height);
    for (const [at, color] of stops) paint.addColorStop(at, color);
    pen.fillStyle = paint; pen.fillRect(0, 0, width, height);
  }) as CanvasTexture;
  // The letters are laid out in font units, from 0.12 em below the line to 0.88 above it.
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(1 / em, 1 / em);
  map.offset.set(0, 0.12);
  return map;
}

/** The deck you made for the wedding, the funeral and the quarterly review. */
export const slides: MakeStyle = ({ tier, face }) => ({
  backdrop: BACKDROP,
  uniforms: {},
  font,
  letters: [
    new MeshPhysicalMaterial({ map: gradient(font.unitsPerEm, [[0, "#ff2020"], [0.2, "#ff9a00"], [0.4, "#ffee00"], [0.6, "#20d040"], [0.8, "#2070ff"], [1, "#b030ff"]], true), roughness: 0.6 }),
    new MeshPhysicalMaterial({ color: 0x5a5a78, roughness: 0.7 }),
  ],
  warm: 0xffffff, warmth: 0.6, bloom: 0.04, shake: 0.02 + tier * 0.02, reels: true,
  cast: [clipArt(tier), ...(tier >= 4 ? [tileBurst(face, tier * 6, tier === 6)] : [])],
});
