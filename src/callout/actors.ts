import { currentLook } from "../look/names";
import { TILE_COLORS } from "../look/tile-styles";
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, ConeGeometry,
  DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Points,
  RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3,
} from "three";
import type { Color, ColorRepresentation, Material, Texture } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface View {
  readonly halfWidth: number;
  readonly halfHeight: number;
  /** Screen height in real pixels, for sizing points. */
  readonly pixels: number;
}

/** Something that moves about on the stage. */
export interface Actor {
  readonly object: Object3D;
  /** `burst` goes from 0 to 1 as the show builds. `ended` is seconds since the points landed, or below 0. */
  readonly frame: (time: number, step: number, burst: number, ended: number, view: View) => void;
}

const EMBERS = /* glsl */ `
  attribute vec4 seed;
  uniform float time, spread, height, pixels, swirl, burst;
  varying float life; varying float hot;
  void main() {
    float speed = 0.25 + seed.y * 0.5;
    life = fract(seed.z + time * speed * 0.45);
    float turn = seed.x * 6.283 + life * (1.5 + swirl * 5.0);
    float wide = mix(abs(seed.x - 0.5) * 2.0 * spread, spread * (0.35 + seed.w * 0.6), min(swirl, 1.0) * 0.7);
    vec3 place = vec3(cos(turn) * wide, (life - 0.5) * height, sin(turn) * 1.6 - 0.5);
    place.x += sin(time * (1.0 + seed.w * 2.0) + seed.x * 20.0) * 0.18;
    vec4 seen = modelViewMatrix * vec4(place, 1.0);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = pixels * (0.012 + 0.03 * seed.w * seed.w) * (1.0 - life * 0.6) * burst / max(-seen.z, 0.5) * 3.0;
    hot = seed.w;
  }
`;
const EMBER = /* glsl */ `
  uniform vec3 tint;
  varying float life; varying float hot;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.5, life);
    gl_FragColor = vec4(tint * (0.6 + hot * 1.4), a);
  }
`;


/** Drifting embers, sparks or dust. */
export function sparks(count: number, tint: Color, swirl: number): Actor {
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  shape.setAttribute("seed", new BufferAttribute(new Float32Array(count * 4).map(() => Math.random()), 4));
  const uniforms = {
    time: { value: 0 }, spread: { value: 2 }, height: { value: 6 }, pixels: { value: 800 }, swirl: { value: swirl },
    burst: { value: 0 }, tint: { value: tint },
  };
  const object = new Points(shape, new ShaderMaterial({
    uniforms, vertexShader: EMBERS, fragmentShader: EMBER, transparent: true, depthWrite: false, blending: AdditiveBlending,
  }));
  object.frustumCulled = false;
  return {
    object,
    frame(time, _step, burst, _ended, view) {
      uniforms.time.value = time;
      uniforms.burst.value = burst;
      uniforms.spread.value = view.halfWidth * 1.3;
      uniforms.height.value = view.halfHeight * 2.6;
      uniforms.pixels.value = view.pixels;
    },
  };
}

export const tileShape = () => new RoundedBoxGeometry(0.75, 1, 0.5, 3, 0.07);
/** The winning tile on its front, and the sides and back of the chosen style. */
export function tileSkin(face: Texture): Material[] {
  const { side, back: behind } = TILE_COLORS[currentLook().tiles];
  const ivory = new MeshPhysicalMaterial({ color: side, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 });
  const front = new MeshPhysicalMaterial({ map: face, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 });
  const back = new MeshPhysicalMaterial({ color: behind, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 });
  return [ivory, ivory, ivory, ivory, front, back];
}

interface Flier {
  readonly at: Vector3;
  readonly speed: Vector3;
  readonly turn: Vector3;
  readonly spin: Vector3;
  size: number;
}
const spread = (size: number) => (Math.random() - 0.5) * 2 * size;

/** Tiles blown out from behind the word. With `rain`, they keep coming. */
export function tileBurst(face: Texture, count: number, rain: boolean): Actor {
  const object = new InstancedMesh(tileShape(), tileSkin(face), count);
  object.instanceMatrix.setUsage(DynamicDrawUsage);
  object.frustumCulled = false;
  object.visible = false;
  const fliers: Flier[] = Array.from({ length: count }, () => ({
    at: new Vector3(), speed: new Vector3(), turn: new Vector3(spread(3), spread(3), spread(3)),
    spin: new Vector3(spread(6), spread(6), spread(6)), size: 0.16 + Math.random() * 0.2,
  }));
  const poser = new Object3D();
  let blown = false;
  return {
    object,
    frame(_time, step, _burst, ended, view) {
      if (ended < 0.12) return;
      if (!blown) {
        blown = true;
        object.visible = true;
        for (const flier of fliers) {
          const way = Math.random() * Math.PI * 2, force = 1.2 + Math.random() * 3.4;
          flier.at.set(spread(0.3), view.halfHeight * 0.3 + spread(0.2), -1.2);
          flier.speed.set(Math.cos(way) * force * Math.min(1.4, view.halfWidth), Math.sin(way) * force + 2.4, 0.4 + Math.random() * 3.4);
        }
      }
      fliers.forEach((flier, index) => {
        flier.speed.y -= 6 * step;
        flier.at.addScaledVector(flier.speed, step);
        flier.turn.addScaledVector(flier.spin, step);
        if (rain && flier.at.y < -view.halfHeight * 1.4) {
          flier.at.set(spread(view.halfWidth * 1.5), view.halfHeight * (1.4 + Math.random()), -3 + Math.random() * 3);
          flier.speed.set(spread(0.3), -0.6 - Math.random(), 0);
        }
        poser.position.copy(flier.at);
        poser.rotation.set(flier.turn.x, flier.turn.y, flier.turn.z);
        // Never let one fly through the camera.
        poser.scale.setScalar(flier.at.z > 3.6 ? 0 : flier.size);
        poser.updateMatrix();
        object.setMatrixAt(index, poser.matrix);
      });
      object.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Overlapping scales, with wide plates along the belly. */
function scaleTexture(): CanvasTexture {
  const board = Object.assign(document.createElement("canvas"), { width: 128, height: 512 });
  const pen = board.getContext("2d")!;
  pen.fillStyle = "#777";
  pen.fillRect(0, 0, 128, 512);
  for (let row = 0; row < 17; row++) {
    for (let column = 5; column >= -1; column--) {
      const x = column * 32 + 8, y = row * 32 + (column % 2 ? 16 : 0);
      const shine = pen.createRadialGradient(x + 8, y, 2, x + 14, y, 26);
      shine.addColorStop(0, "#fff");
      shine.addColorStop(0.7, "#aaa");
      shine.addColorStop(1, "#1c1c1c");
      pen.fillStyle = shine;
      pen.beginPath();
      pen.ellipse(x + 8, y, 26, 18, 0, 0, Math.PI * 2);
      pen.fill();
    }
  }
  for (let x = 0; x < 128; x += 32) {
    const plate = pen.createLinearGradient(x, 0, x + 32, 0);
    plate.addColorStop(0, "#fff");
    plate.addColorStop(0.8, "#ddd");
    plate.addColorStop(1, "#222");
    pen.fillStyle = plate;
    pen.fillRect(x, 200, 32, 112);
  }
  const texture = new CanvasTexture(board);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(16, 1);
  texture.anisotropy = 4;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const LINKS = 120;
const AROUND = 14;
/** How far behind the head the tail is, in seconds. */
const TRAIL = 2.5;

/** One long eastern dragon that flies out from behind the word, then circles it. */
function dragon(color: ColorRepresentation, turn: number, way: 1 | -1, ghost: boolean): Actor {
  const object = new Group();
  const scales = scaleTexture();
  const skin = new MeshPhysicalMaterial({
    color, map: scales, bumpMap: scales, bumpScale: 2.5, metalness: 0.75, roughness: 0.3, clearcoat: 0.7,
    clearcoatRoughness: 0.2, emissive: color, emissiveIntensity: ghost ? 0.9 : 0.14, wireframe: ghost,
  });
  const smooth = new MeshPhysicalMaterial({
    color, metalness: 0.75, roughness: 0.28, clearcoat: 0.7, emissive: color, emissiveIntensity: ghost ? 0.9 : 0.12, wireframe: ghost,
  });
  const horn = new MeshStandardMaterial({ color: 0xf3e3bd, roughness: 0.35, emissive: 0x6b4a12, emissiveIntensity: 0.25 });
  const mane = new MeshStandardMaterial({ color: ghost ? color : 0xffe2a0, roughness: 0.5, emissive: color, emissiveIntensity: 0.5 });
  const eye = new MeshStandardMaterial({ color: 0x000000, emissive: 0xfff2a0, emissiveIntensity: 5 });
  const mouth = new MeshStandardMaterial({ color: 0x5c0808, emissive: 0xff3a08, emissiveIntensity: 1.2 });

  const body = new BufferGeometry();
  const count = LINKS * (AROUND + 1);
  const points = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const normals = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const uvs = new Float32Array(count * 2);
  const faces: number[] = [];
  for (let i = 0; i < LINKS; i++) {
    for (let j = 0; j <= AROUND; j++) {
      const at = i * (AROUND + 1) + j;
      uvs[at * 2] = i / LINKS;
      uvs[at * 2 + 1] = j / AROUND;
      if (i < LINKS - 1 && j < AROUND) faces.push(at, at + 1, at + AROUND + 1, at + 1, at + AROUND + 2, at + AROUND + 1);
    }
  }
  body.setAttribute("position", points);
  body.setAttribute("normal", normals);
  body.setAttribute("uv", new BufferAttribute(uvs, 2));
  body.setIndex(faces);
  const trunk = new Mesh(body, skin);
  trunk.frustumCulled = false;
  const spines = new InstancedMesh(new ConeGeometry(0.4, 1, 4), mane, 56);
  spines.instanceMatrix.setUsage(DynamicDrawUsage);
  spines.frustumCulled = false;
  object.add(trunk, spines);

  // The head looks along +z with +y as its crown. One unit is the thickness of the neck.
  const head = new Group();
  const add = (shape: BufferGeometry, material: Material, x: number, y: number, z: number, scale: readonly [number, number, number] = [1, 1, 1], turned: readonly [number, number, number] = [0, 0, 0]) => {
    const part = new Mesh(shape, material);
    part.position.set(x, y, z);
    part.scale.set(...scale);
    part.rotation.set(...turned);
    head.add(part);
    return part;
  };
  const ball = new SphereGeometry(1, 20, 14);
  const cone = new ConeGeometry(1, 1, 10);
  add(ball, smooth, 0, 0.15, 0.2, [1.15, 1, 1.4]);
  add(ball, smooth, 0, 0.1, 1.75, [0.72, 0.5, 1.35]);
  add(ball, smooth, 0, 0.38, 2.75, [0.6, 0.36, 0.42]);
  add(ball, mouth, 0, -0.28, 1.5, [0.55, 0.2, 1.25], [0.2, 0, 0]);
  const jaw = add(ball, smooth, 0, -0.72, 1.35, [0.58, 0.24, 1.35], [0.36, 0, 0]);
  for (const side of [-1, 1]) {
    add(ball, eye, side * 0.72, 0.55, 0.95, [0.2, 0.2, 0.26]);
    add(cone, smooth, side * 0.75, 0.88, 0.85, [0.3, 1.1, 0.24], [-1.1, 0, side * -0.35]);
    add(ball, smooth, side * 0.33, 0.62, 2.85, [0.2, 0.18, 0.22]);
    add(cone, smooth, side * 1.25, 0.35, -0.4, [0.28, 1.2, 0.14], [-1.2, 0, side * -1]);
    const curve = (all: readonly (readonly [number, number, number])[]) =>
      new CatmullRomCurve3(all.map(([x, y, z]) => new Vector3(x * side, y, z)));
    add(new TubeGeometry(curve([[0.45, 0.9, 0], [0.75, 1.9, -0.9], [1.05, 2.3, -2.1], [0.9, 3.1, -3]]), 16, 0.17, 7), horn, 0, 0, 0);
    add(new TubeGeometry(curve([[0.88, 2.1, -1.4], [1.35, 2.8, -1.5], [1.4, 3.3, -1.9]]), 8, 0.11, 6), horn, 0, 0, 0);
    add(new TubeGeometry(curve([[0.45, 0.2, 2.8], [1.6, 0.5, 3.1], [2.3, -0.2, 2], [3.1, 0.3, 0.4], [3.2, -0.3, -1.2]]), 26, 0.06, 5), mane, 0, 0, 0);
    for (let i = 0; i < 6; i++) {
      add(cone, horn, side * (0.32 + 0.05 * (i % 2)), -0.2, 2.6 - i * 0.36, [0.07, i === 0 ? 0.55 : 0.3, 0.07], [Math.PI, 0, 0]);
    }
  }
  for (let i = 0; i < 18; i++) {
    const around = (i / 18) * Math.PI * 2;
    add(cone, mane, Math.sin(around) * 1.05, Math.cos(around) * 1.05 + 0.1, -1, [0.24, 2 + (i % 3) * 0.6, 0.24],
      [-1.15 * Math.cos(around) - Math.PI / 2 * (1 - Math.abs(Math.cos(around))), 0, -Math.sin(around) * 1.1]);
  }
  object.add(head);

  const legs = [0.2, 0.27, 0.55, 0.62].map((along, index) => {
    const leg = new Group();
    const thigh = new Mesh(new CapsuleGeometry(0.34, 1.1, 4, 8), smooth);
    thigh.position.y = -0.7;
    const shin = new Mesh(new CapsuleGeometry(0.22, 0.9, 4, 8), smooth);
    shin.position.set(0, -1.6, 0.35);
    shin.rotation.x = -0.9;
    leg.add(thigh, shin);
    for (const claw of [-1, 0, 1]) {
      const nail = new Mesh(new ConeGeometry(0.11, 0.7, 6), horn);
      nail.position.set(claw * 0.22, -2, 0.9);
      nail.rotation.set(2, 0, claw * -0.4);
      leg.add(nail);
    }
    object.add(leg);
    return { leg, along, side: index % 2 ? 1 : -1 };
  });

  const here = new Vector3(), ahead = new Vector3(), along = new Vector3(), up = new Vector3(), across = new Vector3();
  const matrix = new Matrix4(), size = new Vector3(), poser = new Object3D();
  const place = (when: number, view: View, out: Vector3) => {
    // Out of the distance, then round and round the edge of the screen.
    const out0 = Math.min(1, Math.max(0, when / 1.5));
    const out1 = out0 * out0 * (3 - 2 * out0);
    const angle = turn + way * when * 1.25;
    const weave = Math.sin(when * 5.5 + turn) * 0.09;
    const wide = view.halfWidth * (0.8 + weave), tall = view.halfHeight * (0.74 + weave * 0.6);
    out.set(
      Math.cos(angle) * wide * out1,
      view.halfHeight * 0.3 * (1 - out1) + (Math.sin(angle) * tall + view.halfHeight * 0.06) * out1,
      -16 * (1 - out1) + out1 * (Math.sin(angle * 2 + turn) * 0.75 + 0.1),
    );
    return out;
  };
  /** Where a part of the body is, and which way it faces. Its back is on the outside of the circle. */
  const pose = (when: number, view: View) => {
    place(when, view, here);
    place(when + 0.03, view, ahead);
    along.subVectors(ahead, here).normalize();
    up.set(here.x / view.halfWidth, here.y / view.halfHeight, 0.35);
    up.addScaledVector(along, -up.dot(along)).normalize();
    across.crossVectors(up, along);
  };

  return {
    object,
    frame(_time, _step, _burst, ended, view) {
      object.visible = ended > 0.25;
      if (!object.visible) return;
      const when = ended - 0.25;
      const thick = Math.min(view.halfWidth, view.halfHeight) * 0.12;
      const { array: xyz } = points, { array: nrm } = normals;
      for (let i = 0; i < LINKS; i++) {
        const s = i / (LINKS - 1);
        pose(when - s * TRAIL, view);
        const radius = thick * Math.min(1, 0.72 + s * 2.2) * Math.pow(1 - s, 0.55) + 0.002;
        for (let j = 0; j <= AROUND; j++) {
          const round = (j / AROUND) * Math.PI * 2;
          const u = Math.cos(round), v = Math.sin(round), at = (i * (AROUND + 1) + j) * 3;
          for (let k = 0; k < 3; k++) {
            const n = up.getComponent(k) * u + across.getComponent(k) * v;
            nrm[at + k] = n;
            xyz[at + k] = here.getComponent(k) + n * radius;
          }
        }
      }
      points.needsUpdate = normals.needsUpdate = true;
      for (let i = 0; i < spines.count; i++) {
        const s = 0.02 + (i / spines.count) * 0.95;
        pose(when - s * TRAIL, view);
        const radius = thick * Math.min(1, 0.72 + s * 2.2) * Math.pow(1 - s, 0.55);
        // Swept back towards the tail.
        poser.position.copy(here).addScaledVector(up, radius * 1.25).addScaledVector(along, -radius * 0.3);
        size.copy(up).addScaledVector(along, -0.8).normalize();
        poser.quaternion.setFromUnitVectors(Object3D.DEFAULT_UP, size);
        poser.scale.set(radius * 0.5, radius * 1.5 + 0.004, radius * 0.5);
        poser.updateMatrix();
        spines.setMatrixAt(i, poser.matrix);
      }
      spines.instanceMatrix.needsUpdate = true;
      for (const { leg, along: s, side } of legs) {
        pose(when - s * TRAIL, view);
        matrix.makeBasis(across, up, along);
        leg.quaternion.setFromRotationMatrix(matrix);
        leg.rotateZ(side * 0.9);
        leg.rotateX(0.5 + Math.sin(when * 4 + s * 20) * 0.35);
        leg.position.copy(here).addScaledVector(across, side * thick * 0.6);
        leg.scale.setScalar(thick * 0.8);
      }
      pose(when, view);
      matrix.makeBasis(across, up, along);
      head.quaternion.setFromRotationMatrix(matrix);
      head.position.copy(here).addScaledVector(along, thick * 0.4);
      head.scale.setScalar(thick * 1.15);
      jaw.rotation.x = 0.36 + Math.max(0, Math.sin(when * 2.3)) * 0.3;
    },
  };
}

/** Dragons chasing each other's tails. Three for the three dragons hand, otherwise two. */
export function dragons(colors: readonly ColorRepresentation[], ghost = false): Actor {
  const object = new Group();
  const all = colors.map((color, index) => dragon(color, (index / colors.length) * Math.PI * 2 + 0.6, 1, ghost));
  object.add(...all.map((one) => one.object));
  return { object, frame: (...now) => all.forEach((one) => one.frame(...now)) };
}

/** A picture painted on the spot. */
export function drawn(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void): Texture {
  const board = Object.assign(document.createElement("canvas"), { width, height });
  draw(board.getContext("2d")!);
  const texture = new CanvasTexture(board);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
