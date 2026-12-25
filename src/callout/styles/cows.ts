import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh,
  LatheGeometry, Mesh, MeshPhysicalMaterial, Object3D, PointLight, ShaderMaterial, SphereGeometry, Vector2,
} from "three";
import type { Texture } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sparks, tileShape, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/potta.json";

const BACKDROP = /* glsl */ `
  uniform float power;
  float hill(float x, float seed) { return noise(vec2(x * 1.6 + seed, seed)) * 0.09 + noise(vec2(x * 5.0, seed)) * 0.02; }
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y);
    vec3 color = mix(vec3(0.10, 0.03, 0.20), vec3(0.005, 0.01, 0.06), smoothstep(0.1, 0.8, p.y));
    color += vec3(0.02, 0.25, 0.12) * smoothstep(0.5, 0.1, p.y) * (0.5 + burst * power);
    vec2 cell = floor(p * 38.0), q = fract(p * 38.0) - 0.5;
    float star = step(0.955, hash(cell)) * smoothstep(0.2, 0.0, length(q));
    color += star * (0.6 + 0.4 * sin(time * 3.0 + hash(cell + 3.0) * 40.0));
    // Northern lights that nobody on this farm has asked for.
    float glow = fbm(vec2(p.x * 3.0 + time * 0.15, p.y * 1.2 - time * 0.05));
    color += mix(vec3(0.0, 0.9, 0.5), vec3(0.6, 0.1, 1.0), p.y) * smoothstep(0.45, 0.8, glow) * 0.35 * (0.25 + burst * power);
    float moon = length(p - vec2(aspect * 0.33, 0.9));
    color = mix(color, vec3(1.0, 0.95, 0.75) * (0.8 + 0.2 * noise(p * 40.0)), smoothstep(0.052, 0.048, moon));
    color += vec3(0.4, 0.35, 0.2) * exp(-moon * 11.0);
    color = mix(color, vec3(0.015, 0.07, 0.05), smoothstep(0.004, -0.004, p.y - 0.17 - hill(p.x, 3.0)));
    // Every so often, a fence post.
    float post = step(abs(fract(p.x * 9.0) - 0.5), 0.05) * step(p.y, 0.155) + step(abs(p.y - 0.14), 0.0035) + step(abs(p.y - 0.12), 0.0035);
    color = mix(color, vec3(0.06, 0.13, 0.05), smoothstep(0.004, -0.004, p.y - 0.09 - hill(p.x, 9.0)));
    color = mix(color, vec3(0.28, 0.2, 0.14), clamp(post, 0.0, 1.0) * step(0.085, p.y));
    color += vec3(0.5, 1.0, 0.7) * flash * 0.5;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** One cow, looking right, about one unit long. */
function cowShape(): BufferGeometry {
  const WHITE = new Color(0xf6f0e6), BLACK = new Color(0x15120f), PINK = new Color(0xf59ab0), HORN = new Color(0xd8c39a);
  const painted = (shape: BufferGeometry, tint: (x: number, y: number, z: number) => Color) => {
    const plain = shape.index ? shape.toNonIndexed() : shape;
    const spots = plain.getAttribute("position"), colors = new Float32Array(spots.count * 3);
    for (let i = 0; i < spots.count; i++) tint(spots.getX(i), spots.getY(i), spots.getZ(i)).toArray(colors, i * 3);
    plain.setAttribute("color", new BufferAttribute(colors, 3));
    return plain;
  };
  const patchy = (x: number, y: number, z: number) => (Math.sin(x * 9 + 1) + Math.sin(y * 11 + z * 6) + Math.sin(z * 8 - x * 4) > 0.75 ? BLACK : WHITE);
  const flat = (tint: Color) => () => tint;
  const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z);
  return mergeGeometries([
    painted(new RoundedBoxGeometry(0.72, 0.42, 0.4, 7, 0.17), patchy),
    painted(new RoundedBoxGeometry(0.25, 0.27, 0.25, 4, 0.09).translate(0.44, 0.2, 0), flat(WHITE)),
    painted(new RoundedBoxGeometry(0.15, 0.15, 0.24, 3, 0.06).translate(0.57, 0.13, 0), flat(PINK)),
    ...[-1, 1].flatMap((side) => [
      painted(ball(0.028, 0.555, 0.265, side * 0.075), flat(BLACK)),
      painted(ball(0.016, 0.645, 0.15, side * 0.05), flat(BLACK)),
      painted(ball(0.07, 0.4, 0.28, side * 0.17, 0.6, 0.45, 1.2), flat(BLACK)),
      painted(new ConeGeometry(0.028, 0.12, 8).rotateX(side * 0.5).translate(0.42, 0.37, side * 0.09), flat(HORN)),
      ...[-0.24, 0.24].map((x) => painted(new CylinderGeometry(0.05, 0.055, 0.32, 8).translate(x, -0.31, side * 0.12), flat(WHITE))),
      ...[-0.24, 0.24].map((x) => painted(new CylinderGeometry(0.058, 0.062, 0.07, 8).translate(x, -0.45, side * 0.12), flat(BLACK))),
    ]),
    painted(ball(0.1, -0.14, -0.21, 0, 1.1, 0.7, 1), flat(PINK)),
    painted(new CylinderGeometry(0.014, 0.014, 0.34, 6).rotateZ(-0.5).translate(-0.43, 0.02, 0), flat(BLACK)),
  ]);
}

function saucer(): Group {
  const ship = new Group();
  const rim = [[0, -0.2], [0.35, -0.19], [0.62, -0.1], [1.02, 0], [0.98, 0.05], [0.55, 0.17], [0.4, 0.2], [0, 0.2]] as const;
  ship.add(new Mesh(new LatheGeometry(rim.map(([x, y]) => new Vector2(x, y)), 48), new MeshPhysicalMaterial({
    color: 0xc4ccd8, metalness: 1, roughness: 0.16, side: DoubleSide,
  })));
  const dome = new Mesh(new SphereGeometry(0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new MeshPhysicalMaterial({
    color: 0x7dffc8, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.45, emissive: 0x18a060, emissiveIntensity: 0.5,
  }));
  dome.position.y = 0.17;
  // Someone has to drive.
  const pilot = new Mesh(new SphereGeometry(0.15, 20, 14).scale(1, 1.2, 0.9), new MeshPhysicalMaterial({ color: 0x5ee04a, roughness: 0.4, emissive: 0x1c6a10 }));
  pilot.position.y = 0.33;
  for (const side of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(0.05, 12, 8).scale(1, 1.6, 0.6).rotateZ(side * -0.4), new MeshPhysicalMaterial({ color: 0x050505, roughness: 0.05, clearcoat: 1 }));
    eye.position.set(side * 0.06, 0.36, 0.13);
    ship.add(eye);
  }
  ship.add(pilot, dome);
  return ship;
}

const LAMPS = 14;

function abduction(face: Texture, tier: number): Actor {
  const object = new Group();
  const fleet = [0, ...(tier >= 5 ? [1, 2] : [])].map((place) => {
    const ship = saucer();
    const lamps = Array.from({ length: LAMPS }, (_, i) => {
      const lamp = new Mesh(new SphereGeometry(0.045, 10, 8), new MeshPhysicalMaterial({ color: 0x000000, emissive: new Color().setHSL(i / LAMPS, 1, 0.55) }));
      lamp.position.set(Math.cos((i / LAMPS) * Math.PI * 2) * 0.84, 0.075, Math.sin((i / LAMPS) * Math.PI * 2) * 0.84);
      ship.add(lamp);
      return lamp;
    });
    ship.scale.setScalar(place === 0 ? 0.95 : 0.42);
    object.add(ship);
    return { ship, lamps, place };
  });

  const light = { time: { value: 0 }, open: { value: 0 } };
  const beam = new Mesh(new CylinderGeometry(0.25, 1, 1, 48, 1, true).translate(0, -0.5, 0), new ShaderMaterial({
    uniforms: light, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform float time, open; varying vec2 at;
      void main() {
        float ring = 0.55 + 0.45 * sin(at.y * 46.0 - time * 11.0);
        gl_FragColor = vec4(mix(vec3(0.2, 1.0, 0.45), vec3(0.7, 1.0, 0.5), ring), (0.05 + ring * 0.09) * open * smoothstep(0.0, 0.12, at.y));
      }`,
  }));
  object.add(beam);
  const glow = new PointLight(0x60ff90, 0, 9);
  object.add(glow);

  const herd = 3 + tier * 3, poser = new Object3D();
  const cows = new InstancedMesh(cowShape(), new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, clearcoat: 0.3 }), herd);
  const tiles = new InstancedMesh(tileShape(), tileSkin(face), 4 + tier * 4);
  for (const crowd of [cows, tiles]) {
    crowd.instanceMatrix.setUsage(DynamicDrawUsage);
    crowd.frustumCulled = false;
    object.add(crowd);
  }
  const each = Array.from({ length: Math.max(cows.count, tiles.count) }, (_, i) => ({
    wait: i * 0.24, spot: ((i * 0.618) % 1) * 2 - 1, turn: (i * 2.4) % 6.28, spin: 1.5 + ((i * 0.37) % 1) * 3, size: 0.9 + ((i * 0.73) % 1) * 0.35,
  }));

  return {
    object,
    frame(time, _step, _burst, ended, view) {
      const on = Math.min(1, Math.max(0, ended / 0.35)), top = view.halfHeight * 0.78, ground = -view.halfHeight * 0.93;
      const wide = Math.min(1.25, view.halfWidth);
      light.time.value = time;
      light.open.value = on;
      const cruise = Math.min(1, time / 1.6), settle = 1 - (1 - cruise) ** 3;
      const x = Math.sin(time * 0.7) * 0.22 * wide + (1 - settle) * 5, y = top + Math.sin(time * 1.9) * 0.06 + (1 - settle) * 1.5;
      for (const { ship, lamps, place } of fleet) {
        const side = place === 1 ? -1 : 1;
        if (place === 0) ship.position.set(x, y, -1.2);
        else ship.position.set(side * wide * (0.85 + Math.sin(time * 1.3 + place) * 0.12) + (1 - on) * side * 4, top * 0.3 + Math.sin(time * 1.7 + place * 2) * 0.2 - place * 0.25, -2.4);
        ship.rotation.set(0.24, time * 0.9, Math.sin(time * 1.4 + place) * 0.12 - (1 - settle) * 0.5);
        lamps.forEach((lamp, i) => { (lamp.material as MeshPhysicalMaterial).emissiveIntensity = (i + Math.floor(time * 9)) % 3 === 0 ? 3.2 : 0.35; });
      }
      beam.position.set(x, y - 0.12, -1.2);
      beam.scale.set(wide * 1.05, y - ground, wide * 0.8);
      beam.visible = on > 0;
      glow.position.set(x, 0, 1);
      glow.intensity = on * 5;

      const lift = (crowd: InstancedMesh, index: number, size: number, late: number) => {
        const one = each[index]!, age = ended - 0.2 - late - one.wait;
        // Yakuman herds never run out.
        const round = 2.6, up = age < 0 ? 0 : tier === 6 ? (age % (each.length * 0.24 + 0.4)) / round : age / round;
        const home = one.spot * wide * 0.95, k = Math.min(1, up);
        const reach = Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.85 + 0.05, whirl = one.turn + k * 5;
        const gather = Math.min(1, k * 5);
        poser.position.set(
          home * (1 - gather) + (x + Math.cos(whirl) * reach * wide) * gather,
          ground + 0.3 + (y - 0.2 - ground) * k * k * (k > 0 ? 1 : 0) + (k === 0 ? Math.abs(Math.sin(time * 2 + one.turn)) * 0.03 : 0),
          -0.9 - (index % 3) * 0.35 * (1 - gather) + Math.sin(whirl) * reach * gather * 1.6,
        );
        const loose = Math.min(1, k * 3);
        poser.rotation.set(loose * one.spin * k * 2.4, (index % 2 ? 0.35 : Math.PI - 0.35) + loose * one.spin * k, loose * one.spin * k * 1.7);
        poser.scale.setScalar(k >= 1 ? 0 : size * one.size * (1 - k ** 4 * 0.8));
        poser.updateMatrix();
        crowd.setMatrixAt(index, poser.matrix);
      };
      for (let i = 0; i < cows.count; i++) lift(cows, i, 0.62, 0);
      for (let i = 0; i < tiles.count; i++) lift(tiles, i, ended < 0.2 ? 0 : 0.3, 0.12);
      cows.instanceMatrix.needsUpdate = tiles.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Visitors from far away have come for the cows. They will take the tiles too. */
export const cows: MakeStyle = ({ tier, calm, face }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: calm ? 0.2 : 0.3 + tier / 9 } },
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0x7dff5a, metalness: 0.2, roughness: 0.18, clearcoat: 1, emissive: 0x2cc81e, emissiveIntensity: 0.12 }),
    new MeshPhysicalMaterial({ color: 0x4a1a90, roughness: 0.25, clearcoat: 1, emissive: 0x30088a, emissiveIntensity: 0.5 }),
  ],
  warm: 0x40ff80, warmth: 0.5, bloom: 0.1 + tier * 0.015, shake: 0.03 + tier * 0.03,
  cast: [abduction(face, tier), sparks(20 + tier * 20, new Color(0x70ffa0), 0.6)],
});
