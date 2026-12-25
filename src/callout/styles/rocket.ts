import {
  AdditiveBlending, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PointLight, Quaternion, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3,
} from "three";
import type { Texture } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { sparks, tileBurst, tileShape, tileSkin } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/tech.json";

/** `climb` runs from the launch pad at 0 to deep space at 1. */
const BACKDROP = /* glsl */ `
  uniform float climb, dash;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y - 0.5);
    vec3 low = mix(vec3(0.62, 0.86, 1.0), vec3(0.09, 0.40, 0.88), at.y);
    vec3 high = mix(vec3(0.10, 0.18, 0.55), vec3(0.01, 0.01, 0.07), at.y);
    vec3 color = mix(low, high, smoothstep(0.08, 0.45, climb));
    float puff = fbm(vec2(p.x * 2.6, p.y * 3.2 + climb * 26.0));
    color = mix(color, vec3(1.0), smoothstep(0.52, 0.75, puff) * smoothstep(0.42, 0.16, climb) * 0.95);
    float dark = smoothstep(0.25, 0.6, climb);
    for (int i = 0; i < 3; i++) {
      float layer = float(i), size = 16.0 + layer * 13.0;
      vec2 q = p * size + vec2(layer * 7.0, climb * 60.0 / (1.0 + layer) + time * (0.5 + dash * 9.0) / (1.0 + layer));
      vec2 cell = floor(q), f = fract(q) - 0.5;
      f.y /= 1.0 + dash * 5.0;
      color += step(0.93, hash(cell)) * smoothstep(0.16, 0.0, length(f)) * dark * (1.2 - layer * 0.3);
    }
    vec2 swirl = p - vec2(0.12, 0.24);
    float spin = atan(swirl.y, swirl.x * 1.4), far = length(swirl * vec2(1.4, 1.0));
    float arm = 0.5 + 0.5 * sin(spin * 2.0 - log(far + 0.02) * 5.0 + time * 0.35);
    color += mix(vec3(1.0, 0.35, 0.75), vec3(0.2, 0.5, 1.0), clamp(far * 2.2, 0.0, 1.0)) * arm * fbm(p * 7.0) * exp(-far * 3.4) * smoothstep(0.75, 1.0, climb) * 1.5;
    float sea = -0.42 - climb * 5.0;
    color = mix(color, mix(vec3(0.30, 0.62, 0.22), vec3(0.18, 0.45, 0.16), hash(floor(p * 90.0))), step(p.y, sea + 0.012 * sin(p.x * 9.0)));
    color += vec3(1.0, 0.8, 0.5) * flash * 0.5;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const FLAME = /* glsl */ `
  uniform float time, thrust; varying vec2 at;
  void main() {
    float flicker = 0.75 + 0.25 * sin(at.y * 30.0 + time * 45.0) * sin(at.x * 40.0 + time * 31.0);
    float hot = at.y * at.y;
    gl_FragColor = vec4(mix(vec3(1.0, 0.22, 0.02), vec3(1.3, 1.15, 0.7), hot), smoothstep(0.0, 0.65, at.y) * flicker * thrust);
  }
`;

/** The winning tile, with an engine tied to it. */
function shipOf(face: Texture) {
  const ship = new Group();
  const red = new MeshPhysicalMaterial({ color: 0xe8202a, roughness: 0.22, clearcoat: 1 });
  const steel = new MeshPhysicalMaterial({ color: 0x9aa4b2, metalness: 1, roughness: 0.25 });
  ship.add(new Mesh(tileShape(), tileSkin(face)));
  const nose = new Mesh(new ConeGeometry(0.38, 0.55, 4, 1).rotateY(Math.PI / 4).scale(1.02, 1, 0.7), red);
  nose.position.y = 0.76;
  const tip = new Mesh(new SphereGeometry(0.06, 14, 10), steel);
  tip.position.y = 1.05;
  ship.add(nose, tip);
  for (const side of [-1, 1]) {
    const fin = new Mesh(new RoundedBoxGeometry(0.36, 0.42, 0.09, 3, 0.035), red);
    fin.position.set(side * 0.45, -0.42, 0);
    fin.rotation.z = side * 0.5;
    const booster = new Mesh(new CylinderGeometry(0.11, 0.13, 0.75, 18), steel);
    booster.position.set(side * 0.5, -0.1, -0.05);
    const cap = new Mesh(new ConeGeometry(0.11, 0.22, 18), red);
    cap.position.set(side * 0.5, 0.385, -0.05);
    ship.add(fin, booster, cap);
  }
  const bell = new Mesh(new CylinderGeometry(0.14, 0.27, 0.24, 20, 1, true), new MeshPhysicalMaterial({ color: 0x59616c, metalness: 1, roughness: 0.3, side: DoubleSide }));
  bell.position.y = -0.6;
  // Safety first.
  const strap = new Mesh(new TorusGeometry(0.46, 0.028, 8, 4).rotateZ(Math.PI / 4).rotateX(Math.PI / 2).scale(1.24, 1, 0.86), steel);
  strap.position.y = -0.36;
  ship.add(bell, strap);
  const burn = { time: { value: 0 }, thrust: { value: 0 } };
  const fire = new ShaderMaterial({
    uniforms: burn, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fragmentShader: FLAME,
    vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  });
  const flames = ([[0, -0.68, 0.25, 1.3], [-0.5, -0.47, 0.12, 0.8], [0.5, -0.47, 0.12, 0.8]] as const).map(([x, y, wide, long]) => {
    // Upside down, so that the bright end is at the engine.
    const flame = new Mesh(new CylinderGeometry(wide, 0.02, long, 18, 6, true).translate(0, -long / 2, 0), fire);
    flame.position.set(x, y, 0);
    ship.add(flame);
    return flame;
  });
  const glow = new PointLight(0xff9a40, 0, 5);
  glow.position.y = -1;
  ship.add(glow);
  return { ship, burn, flames, glow };
}

/** How far each size of win gets. */
const REACH = [0.1, 0.24, 0.42, 0.6, 0.76, 0.9, 1];

function voyage(face: Texture, tier: number, sky: { climb: { value: number }; dash: { value: number } }, calm: boolean): Actor {
  const object = new Group();
  const { ship, burn, flames, glow } = shipOf(face);
  object.add(ship);

  const moon = new Group();
  if (tier >= 3) {
    const rock = new MeshStandardMaterial({ color: tier === 5 ? 0xd8603a : 0xd9d6c8, roughness: 0.95 });
    const crater = new MeshStandardMaterial({ color: tier === 5 ? 0xa8401f : 0xa9a596, roughness: 1 });
    moon.add(new Mesh(new SphereGeometry(1, 48, 32), rock));
    for (const [x, y, r] of [[-0.35, 0.35, 0.2], [0.3, 0.5, 0.13], [0.12, -0.05, 0.25], [-0.45, -0.3, 0.14], [0.55, -0.3, 0.17], [0.02, -0.6, 0.12]] as const) {
      const dent = new Mesh(new SphereGeometry(r, 20, 14).scale(1, 1, 0.16), crater);
      dent.position.set(x, y, Math.sqrt(1 - x * x - y * y)).multiplyScalar(0.985);
      dent.lookAt(dent.position.clone().multiplyScalar(2));
      moon.add(dent);
    }
    if (tier >= 5) {
      const ring = new Mesh(new TorusGeometry(1.5, 0.11, 2, 80).scale(1, 1, 0.1).rotateX(1.25), new MeshBasicMaterial({ color: 0xffc890, side: DoubleSide }));
      moon.add(ring);
    }
    object.add(moon);
  }

  const smoke = new InstancedMesh(new SphereGeometry(1, 14, 10), new MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.85 }), 70);
  smoke.instanceMatrix.setUsage(DynamicDrawUsage);
  smoke.frustumCulled = false;
  object.add(smoke);
  const puffs = Array.from({ length: smoke.count }, () => ({ at: new Vector3(), speed: new Vector3(), age: 9, big: 0 }));
  const poser = new Object3D(), up = new Vector3(0, 1, 0), heading = new Vector3(), last = new Vector3(), turn = new Quaternion(), tail = new Vector3();
  let next = 0, owed = 0;

  return {
    object,
    frame(time, step, _burst, ended, view) {
      const ground = -view.halfHeight * 0.72, since = Math.max(0, ended), wide = Math.min(1.5, view.halfWidth);
      const fizzled = tier === 0 && since > 1.1;
      const size = Math.min(1, wide) * 0.62;
      burn.time.value = time;
      // The engines cough on the pad, then mean it.
      const thrust = ended < 0 ? 0.25 + 0.25 * Math.max(0, Math.sin(time * 13)) * Math.min(1, time) : fizzled ? 0 : 1;
      burn.thrust.value += (thrust - burn.thrust.value) * (1 - Math.exp(-9 * step));
      const lit = burn.thrust.value;
      for (const flame of flames) flame.scale.set(1, lit * (1 + Math.sin(time * 50) * 0.12), 1);
      glow.intensity = lit * 3.5;

      const far = 1 - Math.exp(-since * 0.85);
      sky.climb.value = REACH[tier]! * far * (fizzled ? Math.max(0, 1 - (since - 1.1) * 0.9) : 1);
      sky.dash.value = calm ? 0 : far * Math.exp(-Math.max(0, since - 2.5) * 0.5) * (tier / 6);

      last.copy(ship.position);
      if (ended < 0) {
        const jitter = calm ? 0 : 0.018;
        ship.position.set((Math.random() - 0.5) * jitter, ground + (Math.random() - 0.5) * jitter, 0);
        ship.quaternion.identity();
      } else if (tier === 0) {
        // Up a bit, a pause to think it over, and down again.
        const hang = since - 1.1;
        ship.position.set(Math.max(0, hang) * 0.25, Math.max(ground - 0.25, ground + 2.6 * since - (hang > 0 ? 3.4 * hang * hang + 1.2 * hang : 0)), 0.3);
        ship.quaternion.setFromAxisAngle(heading.set(0, 0, 1), -Math.min(1.75, Math.max(0, hang) * 1.6));
      } else {
        // Away, then round and round the word.
        const lap = Math.max(0, since - 0.55) * (1.25 + tier * 0.12), join = Math.min(1, since / 0.9);
        const ease = join * join * (3 - 2 * join);
        ship.position.set(
          Math.sin(lap) * wide * 1.02 * ease,
          ground + (view.halfHeight * 0.33 - ground + Math.sin(lap * 2) * 0.5 + Math.sin(lap * 0.7) * 0.35) * ease,
          Math.cos(lap) * 1.5 * ease - 0.2,
        );
        heading.copy(ship.position).sub(last);
        if (heading.lengthSq() > 1e-7) {
          heading.normalize();
          turn.setFromUnitVectors(up, heading);
          ship.quaternion.slerp(turn, 1 - Math.exp(-7 * step));
        }
      }
      ship.scale.setScalar(size);

      moon.visible = since > 0.6;
      const near = Math.min(1, Math.max(0, since - 0.6) / 2.2), arrive = 1 - (1 - near) ** 3;
      moon.scale.setScalar(tier === 3 ? 0.75 : 1.15);
      moon.position.set(-wide * 0.75, view.halfHeight * (2.6 - arrive * 1.75), -4);
      moon.rotation.set(0.1, Math.sin(time * 0.2) * 0.4, 0.2);

      owed += step * (ended < 0 ? 10 : fizzled ? 14 : 30);
      tail.set(0, -0.95, 0).applyQuaternion(ship.quaternion).multiplyScalar(size);
      for (; owed > 1; owed--) {
        const puff = puffs[next = (next + 1) % puffs.length]!;
        puff.age = 0;
        puff.big = (ended < 0 ? 0.13 : 0.075) * (0.7 + Math.random() * 0.7);
        puff.at.copy(ship.position).add(tail);
        const low = puff.at.y < ground - 0.2 || ended < 0.4;
        puff.speed.copy(tail).multiplyScalar(low ? 0 : 1.4).add(heading.set((Math.random() - 0.5) * (low ? 2.6 : 0.5), low ? Math.random() * 0.3 : (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.6));
      }
      puffs.forEach((puff, i) => {
        puff.age += step;
        puff.at.addScaledVector(puff.speed, step);
        puff.speed.multiplyScalar(Math.exp(-1.6 * step));
        const life = puff.age / 1.5;
        poser.position.copy(puff.at);
        poser.scale.setScalar(life >= 1 ? 0 : puff.big * (0.4 + life * 1.8) * (1 - life * life));
        poser.updateMatrix();
        smoke.setMatrixAt(i, poser.matrix);
      });
      smoke.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Your winning tile leaves the planet. How far depends on the hand. */
export const rocket: MakeStyle = ({ tier, calm, face }) => {
  const sky = { climb: { value: 0 }, dash: { value: 0 } };
  return {
    backdrop: BACKDROP,
    uniforms: sky,
    font,
    letters: [
      new MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.2, clearcoat: 1, emissive: 0x4060ff, emissiveIntensity: 0.14 }),
      new MeshPhysicalMaterial({ color: 0xff3a1c, roughness: 0.25, clearcoat: 1, emissive: 0xd01800, emissiveIntensity: 0.45 }),
    ],
    warm: 0xffa050, warmth: 0.6, bloom: 0.08 + tier * 0.015, shake: 0.05 + tier * 0.04, hidesTile: true,
    cast: [
      voyage(face, tier, sky, calm), sparks(tier * 25, new Color(0xffc070), 0),
      ...(tier >= 4 ? [tileBurst(face, tier * 7, tier === 6)] : []),
    ],
  };
};
