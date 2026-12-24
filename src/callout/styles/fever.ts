import { Color, DynamicDrawUsage, InstancedMesh, MeshPhysicalMaterial, Object3D, SphereGeometry, Vector3 } from "three";
import { dragons, sparks, tileBurst } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";

const BACKDROP = /* glsl */ `
  uniform float power, pace;
  vec3 rainbow(float h) { return 0.5 + 0.5 * cos(6.2832 * (h + vec3(0.0, 0.33, 0.67))); }
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y - 0.5), c = p - vec2(0.0, 0.15);
    float far = length(c), angle = atan(c.y, c.x);
    float t = time * pace;
    float ray = smoothstep(-0.15, 0.15, sin(angle * 16.0 - t * 1.2 + sin(far * 9.0 - t) * 0.6));
    vec3 color = mix(vec3(0.06, 0.0, 0.10), rainbow(angle / 6.2832 + far * 0.7 - t * 0.12) * vec3(0.75, 0.5, 0.75), ray * (0.25 + 0.75 * burst * min(1.0, 0.3 + power)));
    // Rings of light running outwards.
    color += rainbow(far * 1.5 - t * 0.2) * pow(0.5 + 0.5 * sin(far * 34.0 - t * 5.0), 10.0) * power * burst * 0.5;
    color *= 1.1 - far * 0.65;
    // Chasing bulbs round the edge of the screen.
    vec2 from = min(at * vec2(aspect, 1.0), (1.0 - at) * vec2(aspect, 1.0));
    float rim = min(from.x, from.y), bulb = 0.045;
    if (rim < bulb) {
      float run = from.x < from.y ? at.y : at.x * aspect;
      vec2 q = vec2(fract(run / bulb) - 0.5, rim / bulb - 0.5);
      float lit = 0.25 + 0.75 * step(0.5, fract(floor(run / bulb) * 0.25 - floor(t * 2.5) * 0.25));
      color = mix(vec3(0.16, 0.01, 0.03), vec3(1.7, 1.15, 0.4) * lit, smoothstep(0.38, 0.22, length(q)));
    }
    float edge = (far - wave.x) / (0.015 + wave.x * 0.05);
    color += vec3(1.0, 0.8, 0.9) * exp(-edge * edge) * wave.y;
    color += vec3(1.0, 0.9, 0.95) * flash * 0.5;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** Steel balls pouring out of the machine and bouncing off the word. */
function balls(count: number): Actor {
  const object = new InstancedMesh(
    new SphereGeometry(1, 16, 12), new MeshPhysicalMaterial({ color: 0xeef2ff, metalness: 1, roughness: 0.08 }), count,
  );
  object.instanceMatrix.setUsage(DynamicDrawUsage);
  object.frustumCulled = false;
  const all = Array.from({ length: count }, (_, index) => ({ at: new Vector3(0, -99, 0), speed: new Vector3(), size: 0.03 + Math.random() * 0.035, wait: index / count }));
  const poser = new Object3D();
  return {
    object,
    frame(time, step, _burst, ended, view) {
      // A trickle first, then the jackpot.
      const flowing = ended > 0 ? 1 : 0.18;
      const top = view.halfHeight * 0.52;
      all.forEach((ball, index) => {
        if (ball.at.y < -view.halfHeight * 1.2 && ball.wait < flowing && time > ball.wait * 2) {
          ball.at.set((Math.random() - 0.5) * view.halfWidth * 2, view.halfHeight * (1.1 + Math.random() * 1.3), -1.6 + Math.random() * 1.5);
          ball.speed.set((Math.random() - 0.5) * 0.8, -Math.random() * 2, 0);
        }
        ball.speed.y -= 6.5 * step;
        const above = ball.at.y > top;
        ball.at.addScaledVector(ball.speed, step);
        // Bounce once off the top of the word.
        if (ended > 0.3 && above && ball.at.y <= top && Math.abs(ball.at.x) < view.halfWidth * 0.85 && index % 3) {
          ball.at.y = top;
          ball.speed.y *= -0.42;
          ball.speed.x += (Math.random() - 0.5) * 1.8;
          ball.speed.z = Math.random() * 0.9;
        }
        poser.position.copy(ball.at);
        poser.scale.setScalar(ball.at.z > 4 ? 0 : ball.size);
        poser.updateMatrix();
        object.setMatrixAt(index, poser.matrix);
      });
      object.instanceMatrix.needsUpdate = true;
    },
  };
}

/** A pachinko machine paying out. */
export const fever: MakeStyle = ({ tier, calm, face, winds }) => {
  const front = new MeshPhysicalMaterial({
    color: 0xffd34a, metalness: 1, roughness: 0.18, clearcoat: 1, iridescence: 1, iridescenceIOR: 2, emissive: 0xff4a00, emissiveIntensity: 0.12,
  });
  const edge = new MeshPhysicalMaterial({ color: 0xc8002a, metalness: 0.3, roughness: 0.2, clearcoat: 1, emissive: 0xff0040, emissiveIntensity: 0.5 });
  return {
    backdrop: BACKDROP,
    uniforms: { power: { value: tier / 6 }, pace: { value: calm ? 0.15 : 0.6 + tier * 0.12 } },
    letters: [front, edge], warm: 0xff30a0, warmth: 0.8, bloom: 0.25 + tier * 0.05, shake: 0.03 + tier * 0.04, reels: !calm,
    cast: [
      balls(40 + tier * 30),
      sparks(40 + tier * 100, new Color(0xffd040), tier * 0.15),
      ...(tier >= 4 ? [tileBurst(face, tier * 14, tier === 6)] : []),
      ...(tier === 6 ? [dragons(winds ?? [0xffb020, 0xe01878])] : []),
    ],
  };
};
