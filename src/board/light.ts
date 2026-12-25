import {
  BoxGeometry, Color, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, OrthographicCamera, Scene,
  ShaderMaterial, WebGLRenderTarget,
} from "three";
import type { CanvasTexture, Material, Texture, WebGLRenderer } from "three";
import { TILE } from "./places";

/*
 * How light behaves on the table. Real global illumination is too much for a phone, but this table is flat and its tiles are low,
 * so one small picture from straight above holds everything that light can bounce off. Its smaller and smaller copies are the blur.
 */

/** Low has plain shadows. Medium adds bounced light and light inside the tiles. High adds lacquer, sheen and finer shadows. */
export type Level = "low" | "medium" | "high";

const COLUMNS = 8, ROWS = 5;
/** How much of the table the picture from above takes in. */
const SPAN = 22;

export const newPaint = () => ({
  atlas: { value: null as CanvasTexture | null }, side: { value: new Color() }, behind: { value: new Color() }, front: { value: new Color() },
  /** What the cloth throws back onto the tiles. */
  cloth: { value: new Color(0.03, 0.26, 0.16) },
});
type Paint = ReturnType<typeof newPaint>;

/** The color of a tile at `vIn`, a place inside it. */
const TILE_PAINT = `
  uniform sampler2D atlas; uniform vec3 side, behind, front, cloth; varying float vFace; varying vec3 vIn;
  vec3 tilePaint() {
    float seam = ${(-TILE.thick * 0.08).toFixed(3)};
    vec3 skin = mix(behind, side, smoothstep(seam - 0.012, seam + 0.012, vIn.z));
    if (vIn.z > ${(TILE.thick / 2 - 0.03).toFixed(3)}) {
      vec2 at = clamp(vec2(vIn.x / ${TILE.wide.toFixed(2)}, vIn.y / ${TILE.tall.toFixed(2)}) + 0.5, 0.02, 0.98);
      float n = floor(vFace + 0.5);
      vec2 cell = vec2(mod(n, ${COLUMNS}.0), ${ROWS - 1}.0 - floor(n / ${COLUMNS}.0));
      skin = n < 0.0 ? front : texture2D(atlas, (cell + at) / vec2(${COLUMNS}.0, ${ROWS}.0), -0.7).rgb;
    }
    return skin;
  }`;

/** What lies around a spot: its color, and in the last number how much of it is covered, and how high. */
const AROUND = `
  uniform sampler2D above; uniform float finest;
  vec4 around(vec2 spot, float wide) {
    return textureLod(above, vec2(spot.x, -spot.y) / ${SPAN}.0 + 0.5, max(0.0, log2(wide / ${SPAN}.0 * finest)));
  }`;

export interface Bounce {
  readonly uniforms: { readonly above: { value: Texture }; readonly finest: { value: number } };
  readonly add: (tiles: InstancedMesh, paint: Paint, middle: number) => void;
  readonly render: (renderer: WebGLRenderer, count: number) => void;
  readonly close: () => void;
}
export function bounceOf(size: number): Bounce {
  const target = new WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const scene = new Scene(), eye = new OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0.1, 30), made: Material[] = [], box = new BoxGeometry();
  eye.position.set(0, 20, 0);
  eye.up.set(0, 0, -1);
  eye.lookAt(0, 0, 0);
  let copy: InstancedMesh | null = null;
  return {
    uniforms: { above: { value: target.texture }, finest: { value: size } },
    add(tiles, paint, middle) {
      const flat = new ShaderMaterial({
        uniforms: paint,
        vertexShader: `attribute float face; varying float vFace; varying vec3 vIn; varying float vHigh;
          void main() { vFace = face; vIn = position; vec4 at = instanceMatrix * vec4(position, 1.0); vHigh = at.y; gl_Position = projectionMatrix * viewMatrix * at; }`,
        fragmentShader: `${TILE_PAINT} varying float vHigh; void main() { gl_FragColor = vec4(tilePaint(), clamp(vHigh / ${TILE.tall.toFixed(2)}, 0.0, 1.0)); }`,
      });
      const dark = new ShaderMaterial({
        vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "void main() { gl_FragColor = vec4(0.01, 0.02, 0.016, 0.3); }",
      });
      made.push(flat, dark);
      copy = new InstancedMesh(tiles.geometry, flat, 1);
      copy.instanceMatrix = tiles.instanceMatrix;
      copy.frustumCulled = false;
      const display = new Mesh(box, dark);
      display.scale.set(middle * 2, 0.35, middle * 2);
      scene.add(copy, display);
    },
    render(renderer, count) {
      if (!copy) return;
      copy.count = count;
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
    },
    close() {
      for (const material of made) material.dispose();
      box.dispose();
      target.dispose();
    },
  };
}

/** Wool felt: a fine weave that catches light at an angle, a darker rim, and a gold line around the table. */
export function clothOf(rich: boolean, bounce: Bounce | null): MeshStandardMaterial {
  const look = { color: 0x0a6242, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 };
  const cloth = rich ? new MeshPhysicalMaterial({ ...look, sheen: 0.55, sheenRoughness: 0.5, sheenColor: new Color(0x5fd8a4) }) : new MeshStandardMaterial(look);
  cloth.onBeforeCompile = (shader) => {
    if (bounce) Object.assign(shader.uniforms, bounce.uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = vec2(position.x, -position.y);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying vec2 vSpot; ${bounce ? AROUND : ""}
      float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      float rim = smoothstep(4.0, 19.0, length(vSpot));
      diffuseColor.rgb *= mix(1.0, 0.16, rim);
      float thread = grain(floor(vSpot * 24.0));
      diffuseColor.rgb *= 0.9 + 0.2 * thread;
      vec2 q = abs(vSpot) - 8.0; float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 1.9;
      float gold = 0.7 * (1.0 - smoothstep(0.035, 0.035 + fwidth(edge), abs(edge)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.13), gold);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      normal = normalize(normal + (viewMatrix * vec4(thread - 0.5, 0.0, grain(floor(vSpot * 24.0) + 7.0) - 0.5, 0.0)).xyz * 0.22);`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
      ${bounce ? `
      // Close by it is dark where a tile meets the cloth. Further off, the tiles light the cloth with their own color.
      vec4 close = around(vSpot, 0.45), wider = around(vSpot, 1.6), far = around(vSpot, 3.4);
      float open = (1.0 - 0.62 * smoothstep(0.0, 0.75, close.a)) * (1.0 - 0.4 * wider.a);
      reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * open + diffuseColor.rgb * far.rgb * 0.42 * (1.0 - close.a);
      reflectedLight.directDiffuse *= mix(1.0, open, 0.35);` : ""}`);
  };
  return cloth;
}

/** Tiles: a glossy front over a colored back. Light gets a little way in, and glows where they are thin. */
export function clayOf(level: Level, paint: Paint, bounce: Bounce | null): MeshStandardMaterial {
  const look = { roughness: 0.3, metalness: 0, envMapIntensity: 0.9 };
  const clay = level === "high" ? new MeshPhysicalMaterial({ ...look, roughness: 0.42, clearcoat: 0.75, clearcoatRoughness: 0.12, ior: 1.52 }) : new MeshStandardMaterial(look);
  clay.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, paint, bounce?.uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float face; varying float vFace; varying vec3 vIn, vAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFace = face; vIn = position; vAt = (instanceMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${TILE_PAINT} varying vec3 vAt; ${bounce ? AROUND : ""}`)
      .replace("#include <color_fragment>", "diffuseColor.rgb = tilePaint();")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
      ${bounce ? `
      vec3 facing = inverseTransformDirection(normal, viewMatrix);
      // From below comes the cloth's green, from beside whatever stands there.
      vec4 beside = around(vAt.xz + facing.xz * 0.75, 0.9);
      float down = 0.5 - 0.5 * facing.y, low = exp(-vAt.y * 1.1);
      float shut = clamp(beside.a * 1.5 - vAt.y * 0.35, 0.0, 1.0) * (1.0 - abs(facing.y));
      reflectedLight.indirectDiffuse *= 1.0 - 0.55 * shut - 0.25 * down * low;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(cloth, beside.rgb * 0.5, beside.a) * down * (0.45 + 0.55 * low);
      // Light inside: it wraps around the edges, and shines through from behind where there is little to stop it.
      #if NUM_DIR_LIGHTS > 0
      vec3 sun = directionalLights[0].direction, lamp = directionalLights[0].color, eye = normalize(vViewPosition);
      float lit = dot(normal, sun), wrapped = max(0.0, (lit + 0.5) / 1.5) - max(0.0, lit);
      vec3 rest = vec3(${(TILE.wide / 2).toFixed(2)}, ${(TILE.tall / 2).toFixed(2)}, ${(TILE.thick / 2).toFixed(2)}) - abs(vIn);
      float thin = exp(-6.0 * (rest.x + rest.y + rest.z - min(rest.x, min(rest.y, rest.z))));
      float through = pow(max(0.0, dot(eye, -normalize(sun + normal * 0.35))), 3.0);
      vec3 flesh = diffuseColor.rgb * mix(vec3(1.0), vec3(1.0, 0.72, 0.5), 0.6);
      reflectedLight.directDiffuse += flesh * lamp * (wrapped * 0.16 + thin * (0.05 + 0.3 * through));
      #endif` : ""}`);
  };
  return clay;
}
