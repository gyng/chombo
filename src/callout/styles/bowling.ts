import {
  CanvasTexture, Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshPhysicalMaterial, Object3D, PlaneGeometry, PointLight,
  RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3,
} from "three";
import type { Texture } from "three";
import { dragons, sparks, tileBurst, tileShape, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/pop.json";

const BACKDROP = /* glsl */ `
  uniform float power, gold;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y - 0.5), c = p - vec2(0.0, 0.16);
    float far = length(c), angle = atan(c.y, c.x);
    // The scoreboard cartoon: a turning sunburst in colors nobody would paint a wall.
    float ray = smoothstep(-0.08, 0.08, sin(angle * 12.0 + time * (0.4 + power)));
    vec3 a = mix(vec3(0.10, 0.015, 0.28), vec3(0.75, 0.10, 0.30), burst * min(1.0, power * 1.6));
    vec3 b = mix(vec3(0.02, 0.06, 0.32), vec3(1.0, 0.52, 0.04), burst * min(1.0, power * 1.6));
    vec3 color = mix(a, b, ray) * (1.15 - far * 0.8);
    // Squiggles and dots straight off a 1990s carpet.
    vec2 cell = floor(p * 7.0 + vec2(time * 0.12, 0.0)), q = fract(p * 7.0 + vec2(time * 0.12, 0.0)) - 0.5;
    float pick = hash(cell);
    float mark = pick < 0.18 ? smoothstep(0.03, 0.0, abs(length(q) - 0.17) - 0.02)
      : pick < 0.36 ? smoothstep(0.03, 0.0, abs(q.y - 0.09 * sin(q.x * 18.0)) - 0.02) * step(abs(q.x), 0.32) : 0.0;
    vec3 tint = pick < 0.09 ? vec3(0.1, 0.9, 0.9) : pick < 0.27 ? vec3(1.0, 0.85, 0.1) : vec3(1.0, 0.2, 0.6);
    color = mix(color, tint, mark * 0.5);
    float edge = (far - wave.x) / (0.012 + wave.x * 0.05);
    color += vec3(1.0, 0.9, 0.4) * exp(-edge * edge) * wave.y;
    color += vec3(1.0, 0.8, 0.3) * gold * burst * 0.25 * exp(-far * 3.0);
    color += vec3(1.0, 0.95, 0.8) * flash * 0.6;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** Seconds from the end cue to the crash. The sound is cut to match. */
export const APPROACH = 0.55;
const FLOOR = -1.35;
const AWAY = 46;
const PIN = 0.42;

function planks(): Texture {
  const board = Object.assign(document.createElement("canvas"), { width: 256, height: 512 });
  const pen = board.getContext("2d")!;
  for (let i = 0; i < 12; i++) {
    pen.fillStyle = `hsl(${30 + (i * 7) % 9} 62% ${50 + ((i * 5) % 7) * 2}%)`;
    pen.fillRect(i * 21.4, 0, 21.4, 512);
    pen.fillStyle = "rgb(60 25 0 / 0.5)";
    pen.fillRect(i * 21.4, 0, 1.2, 512);
  }
  // Arrows, so the lane can be seen rushing by.
  pen.fillStyle = "#5a1c08";
  for (const [x, y] of [[43, 190], [85, 150], [128, 110], [171, 150], [213, 190]] as const) {
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + 9, y + 44);
    pen.lineTo(x - 9, y + 44);
    pen.fill();
  }
  const texture = new CanvasTexture(board);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(1, 12);
  texture.anisotropy = 8;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A lane, a ball, and ten winning tiles for pins. */
function lane(face: Texture, tier: number): Actor {
  const object = new Group();
  const wood = planks();
  const floor = new Mesh(new PlaneGeometry(2.5, 62), new MeshPhysicalMaterial({ map: wood, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR, -25);
  object.add(floor);
  for (const side of [-1, 1]) {
    const rail = new Mesh(new PlaneGeometry(0.16, 62), new MeshPhysicalMaterial({ color: 0x000000, emissive: side < 0 ? 0x18e0ff : 0xff2a90, emissiveIntensity: 1.6 }));
    rail.rotation.x = -Math.PI / 2;
    rail.position.set(side * 1.34, FLOOR + 0.01, -25);
    object.add(rail);
  }
  const hot = tier >= 3;
  const ball = new Mesh(new SphereGeometry(0.4, 48, 32), new MeshPhysicalMaterial({
    color: hot ? 0xff5a10 : 0x3a18c8, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 1, iridescenceIOR: 1.7,
    emissive: hot ? 0xff3200 : 0x100440, emissiveIntensity: hot ? 0.7 + tier * 0.15 : 0.4,
  }));
  const holes = new MeshPhysicalMaterial({ color: 0x000000, roughness: 0.9 });
  for (const [x, y] of [[-0.09, 0.1], [0.09, 0.1], [0, -0.06]] as const) {
    const hole = new Mesh(new SphereGeometry(0.055, 12, 8), holes);
    hole.position.set(x, y, Math.sqrt(0.158 - x * x - y * y));
    ball.add(hole);
  }
  object.add(ball);
  const glow = new PointLight(hot ? 0xff6a10 : 0xffffff, hot ? 7 : 2, 9);
  object.add(glow);

  // The usual triangle. A small win leaves the two back corners: the dreaded split.
  const spots = [0, 1, 2, 3].flatMap((row) => Array.from({ length: row + 1 }, (_, i) => ({ row, x: (i - row / 2) * 0.5, z: -row * 0.44 })));
  const pins = spots.map(({ row, x, z }, index) => ({
    x, z, stays: tier === 0 && row === 3 && (index === 6 || index === 9),
    at: new Vector3(), speed: new Vector3(), turn: new Vector3(), spin: new Vector3(),
  }));
  const rack = new InstancedMesh(tileShape(), tileSkin(face), pins.length);
  rack.instanceMatrix.setUsage(DynamicDrawUsage);
  rack.frustumCulled = false;
  object.add(rack);
  const poser = new Object3D();
  const HIT = -2.6;
  let crashed = false;

  return {
    object,
    frame(time, step, _burst, ended, _view) {
      const coming = Math.min(1, Math.max(0, ended / APPROACH));
      // Rolls in from behind you, then the lane rushes under it until the pins arrive.
      const rolledIn = Math.min(1, time / 0.9);
      const pace = crashed ? 0 : 9 + tier * 2 + coming * 26;
      wood.offset.y += (pace * step * 12) / 62;
      const onward = crashed ? (ended - APPROACH) * 11 : 0;
      ball.position.set(Math.sin(time * 1.7) * 0.16 * (1 - coming), FLOOR + 0.4, 5.2 - rolledIn * 6.9 - coming * 0.6 - onward);
      ball.rotation.x -= (pace + (crashed ? 11 : 0)) * step * 1.4;
      ball.visible = ball.position.z > -30;
      glow.position.copy(ball.position).y += 0.9;
      const rackZ = crashed ? HIT : -AWAY + (AWAY + HIT) * coming * coming;
      if (ended >= APPROACH && !crashed) {
        crashed = true;
        for (const pin of pins) {
          pin.at.set(pin.x, FLOOR + PIN, HIT + pin.z);
          if (pin.stays) continue;
          const force = 1 + tier * 0.22;
          pin.speed.set((pin.x * 2.4 + (Math.random() - 0.5) * 2) * force, (2.4 + Math.random() * 3) * force, (Math.random() * 4.6 - 1.7) * force);
          pin.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 18);
        }
      }
      pins.forEach((pin, index) => {
        if (!crashed) poser.position.set(pin.x, FLOOR + PIN, rackZ + pin.z);
        else {
          if (!pin.stays) {
            pin.speed.y -= 7.5 * step;
            pin.at.addScaledVector(pin.speed, step);
            pin.turn.addScaledVector(pin.spin, step);
            if (pin.at.y < FLOOR + 0.2 && Math.abs(pin.at.x) < 1.5) {
              pin.at.y = FLOOR + 0.2;
              pin.speed.set(pin.speed.x * 0.6, Math.abs(pin.speed.y) * 0.38, pin.speed.z * 0.6);
              pin.spin.multiplyScalar(0.45);
            }
          }
          poser.position.copy(pin.at);
        }
        // The two left standing wobble, just to be cruel.
        const wobble = pin.stays && crashed ? Math.sin((ended - APPROACH) * 11) * 0.22 * Math.exp(-(ended - APPROACH) * 0.9) : 0;
        poser.rotation.set(pin.turn.x, pin.turn.y, pin.turn.z + wobble);
        poser.scale.setScalar(pin.at.z > 4 ? 0 : PIN * 2);
        poser.updateMatrix();
        rack.setMatrixAt(index, poser.matrix);
      });
      rack.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The overhead screen at the bowling alley, but the pins are your winning tile. */
export const bowling: MakeStyle = ({ tier, calm, face, winds }) => {
  const front = new MeshPhysicalMaterial({ color: 0xffd21a, metalness: 0.15, roughness: 0.16, clearcoat: 1, emissive: 0xff8a00, emissiveIntensity: 0.35 });
  const edge = new MeshPhysicalMaterial({ color: 0xe0145a, metalness: 0.1, roughness: 0.2, clearcoat: 1, emissive: 0x8a0030, emissiveIntensity: 0.5 });
  return {
    backdrop: BACKDROP,
    uniforms: { power: { value: calm ? 0 : tier / 6 }, gold: { value: tier === 6 ? 1 : 0 } },
    font,
    letters: [front, edge], warm: 0xff6a20, warmth: 0.6, bloom: 0.2 + tier * 0.05, shake: 0.04 + tier * 0.05, hidesTile: true,
    cast: [
      lane(face, tier),
      sparks(tier * 90, new Color(0xffc040), 0),
      ...(tier >= 4 ? [tileBurst(face, tier * 14, tier === 6)] : []),
      ...(tier === 6 ? [dragons(winds ?? [0xff9a10, 0x18c0d8])] : []),
    ],
  };
};
