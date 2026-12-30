import { currentLook } from "../look/names";
import { TILE_COLORS } from "../look/tile-styles";
import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, HalfFloatType, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Sprite, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  Texture, Vector2, WebGLRenderer, WebGLRenderTarget,
} from "three";
import type { IUniform, Material } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { tileShape, tileSkin } from "./actors";
import type { Actor, View } from "./actors";
import { COMMON, FLAT } from "./glsl";
import { hitAt, lettersOf, powerOf, solidOf, sweep, writingOf } from "./lettering";
import { ROOM, writer } from "./strokes";
import type { Tier } from "./show";

export interface Setting {
  readonly tier: Tier;
  /** Less movement and no flashing, because the phone asks for it. */
  readonly calm: boolean;
  readonly scene: Scene;
  /** The winning tile's face. */
  readonly face: Texture;
  /** Three colors when the hand is the three dragons. */
  readonly winds: readonly number[] | undefined;
}

/** What makes one style different from the next. */
export interface Style {
  /** The body of a fragment shader. See glsl.ts for what it can use. */
  readonly backdrop: string;
  readonly uniforms: Record<string, IUniform>;
  /** The front of the letters, then their sides. */
  readonly letters: readonly [Material, Material];
  /** The color and strength of the light the metal picks up from below. */
  readonly warm: number;
  readonly warmth: number;
  readonly bloom: number;
  readonly shake: number;
  readonly cast: readonly Actor[];
  /** Whether the winning tile gets its own moment with the call. */
  readonly hidesTile?: boolean;
  /** Tumble the letters in like the reels of a slot machine. */
  readonly reels?: boolean;
  readonly frame?: (time: number, burst: number, ended: number) => void;
}
export type MakeStyle = (setting: Setting) => Style;

/** Colors pull apart from the middle for a moment when something lands. */
const IMPACT = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 at;
    void main() {
      vec2 away = (at - vec2(0.5, 0.62)) * amount;
      vec3 sum = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        float f = float(i) / 5.0;
        sum += vec3(texture2D(tDiffuse, at - away * f * 0.8).r, texture2D(tDiffuse, at - away * f).g, texture2D(tDiffuse, at - away * f * 1.3).b);
      }
      gl_FragColor = vec4(sum / 6.0, 1.0);
    }`,
};

/**
 * What the metal reflects: dark below, a bright horizon, and one soft light.
 * Strong contrast is what makes chrome and gold look like metal.
 */
function studioFor(warm: number, warmth: number): Scene {
  const studio = new Scene();
  studio.add(new Mesh(new SphereGeometry(10, 48, 32), new ShaderMaterial({
    side: BackSide,
    uniforms: { warm: { value: new Color(warm) }, heat: { value: warmth } },
    vertexShader: "varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 way; uniform vec3 warm; uniform float heat;
      void main() {
        float y = way.y;
        vec3 c = mix(vec3(0.05, 0.045, 0.05), vec3(0.42, 0.42, 0.46), smoothstep(-0.1, 0.9, y));
        c += vec3(0.7, 0.66, 0.6) * exp(-pow((y - 0.1) / 0.11, 2.0));
        c += warm * heat * smoothstep(0.1, -0.7, y);
        c += vec3(2.6, 2.4, 2.1) * smoothstep(0.94, 0.985, dot(way, normalize(vec3(-0.5, 0.55, 0.65))));
        gl_FragColor = vec4(c, 1.0);
      }`,
  })));
  return studio;
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 4);

/** The tile's picture on ivory, ready to print on the front of a tile. */
function faceTexture(url: string | null): CanvasTexture {
  const board = Object.assign(document.createElement("canvas"), { width: 384, height: 512 });
  const pen = board.getContext("2d")!;
  pen.fillStyle = TILE_COLORS[currentLook().tiles].face;
  pen.fillRect(0, 0, 384, 512);
  const texture = new CanvasTexture(board);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  if (url) {
    const picture = new Image();
    picture.onload = () => {
      const fit = Math.min(310 / picture.width, 425 / picture.height);
      const w = picture.width * fit, h = picture.height * fit;
      pen.drawImage(picture, (384 - w) / 2, (512 - h) / 2, w, h);
      texture.needsUpdate = true;
    };
    picture.src = url;
  }
  return texture;
}

interface Word {
  readonly group: Group;
  readonly letters: readonly {
    readonly solid: Mesh;
    /** Written on first, stroke by stroke. */
    readonly sheet: Mesh<PlaneGeometry, MeshBasicMaterial>;
    readonly write: (share: number) => void;
  }[];
  readonly since: number;
  readonly heat: number;
  readonly small: boolean;
  /** Seconds between its letters. */
  readonly gap: number;
}

export interface Stage {
  /** Settles once the graphics are warmed up, so nothing is missed at the start. */
  readonly ready: Promise<unknown>;
  /** Write a word and slam it in, one letter every `gap` seconds. `heat` says how much of the full look to use, 0 to 1. */
  readonly word: (letters: string, heat: number, gap: number) => void;
  /** Tuck the word away at the top, to make room for the list. */
  readonly shrink: () => void;
  /** A smaller hit, as each line of the list lands. */
  readonly tap: (strength: number) => void;
  /** The big moment. The last word follows after the style's own lead-in. */
  readonly end: () => void;
  readonly close: () => void;
}

interface StageOptions {
  readonly tier: Tier;
  readonly tileUrl: string | null;
  readonly calm: boolean;
  readonly winds: readonly number[] | undefined;
}

/** Throws when the phone has no WebGL. The words still show without it. */
export function openStage(canvas: HTMLCanvasElement, make: MakeStyle, { tier, tileUrl, calm, winds }: StageOptions): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 60);
  const face = faceTexture(tileUrl);
  const style = make({ tier, calm, scene, face, winds });

  const maker = new PMREMGenerator(renderer);
  const studio = studioFor(style.warm, style.warmth);
  let room: ReturnType<typeof maker.fromScene> | null = null;
  const key = new DirectionalLight(0xfff1dd, 1.1);
  key.position.set(-2, 4, 6);
  scene.add(key, ...style.cast.map((actor) => actor.object));

  const uniforms = {
    ...style.uniforms,
    time: { value: 0 }, aspect: { value: 1 }, flash: { value: 0 }, burst: { value: 0 }, wave: { value: new Vector2(0, 0) },
  };
  const backdrop = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms, vertexShader: FLAT, fragmentShader: COMMON + style.backdrop, depthTest: false, depthWrite: false,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  scene.add(backdrop);

  const tile = new Mesh(tileShape(), tileSkin(face));
  tile.visible = false;
  scene.add(tile);

  // Black ink behind the word, so it can be read on anything.
  const ink = new Mesh(sweep(), new MeshBasicMaterial({ color: 0x050304, transparent: true, opacity: 0.82, depthWrite: false }));
  ink.renderOrder = -1;
  ink.visible = false;
  scene.add(ink);

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new Vector2(1, 1), style.bloom, 0.45, 1);
  const impact = new ShaderPass(IMPACT);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(impact);
  composer.addPass(new OutputPass());

  let view: View = { halfWidth: 1, halfHeight: 1, pixels: 800 };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    // Bloom and fire cost by the pixel, and nobody can tell at this speed.
    const ratio = Math.min(devicePixelRatio, 1.5);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.position.z = 6;
    camera.updateProjectionMatrix();
    const halfHeight = Math.tan((20 * Math.PI) / 180) * 6;
    view = { halfHeight, halfWidth: halfHeight * camera.aspect, pixels: height * ratio };
    uniforms.aspect.value = camera.aspect;
  };
  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  resize();

  const started = performance.now();
  const now = () => (performance.now() - started) / 1000;
  let word: Word | null = null;
  /** Whether a yakuman has been named. The tile has had its moment by then. */
  let named = false;
  let kick = 0, flash = 0, waveAt = -9, waveSize = 1, before = 0, endedAt = Infinity;
  const drop = (gone: Word) => {
    scene.remove(gone.group);
    for (const { solid, sheet } of gone.letters) {
      solid.geometry.dispose();
      sheet.geometry.dispose();
      sheet.material.map?.dispose();
      sheet.material.dispose();
    }
  };

  const frame = () => {
    const time = now(), step = Math.min(time - before, 0.05);
    before = time;
    const { halfWidth, halfHeight } = view;
    const wide = camera.aspect > 1;
    uniforms.time.value = time;
    // By the clock, so a slow phone and a fast one see the same thing.
    kick *= Math.exp(-6 * step);
    flash *= Math.exp(-7.5 * step);
    uniforms.flash.value = calm ? 0 : flash;
    uniforms.burst.value += ((word?.heat ?? 0) - uniforms.burst.value) * (1 - Math.exp(-7.5 * step));
    const burst = uniforms.burst.value, ended = time - endedAt;
    style.frame?.(time, burst, ended);
    for (const actor of style.cast) actor.frame(time, step, burst, ended, view);

    if (word) {
      const age = time - word.since;
      const letters = word.letters.length;
      // Upright, four letters go two by two, or they would be small.
      const across = letters > 3 && !wide ? Math.ceil(letters / 2) : letters, rows = Math.ceil(letters / across);
      // Sideways, everything has to share half the height.
      const fit = Math.min((halfWidth * 1.7) / across, halfHeight * (wide ? 0.62 : 0.8)) * (0.85 + tier * 0.025);
      const pulse = word.heat === 1 && !calm ? 1 + 0.025 * Math.sin(time * 4) : 1;
      const scale = fit * (word.small ? 0.42 : 1) * pulse;
      const at = word.small ? halfHeight * 0.8 : halfHeight * (wide ? 0.52 : 0.3);
      const follow = 1 - Math.exp(-14 * step);
      const { group } = word;
      group.scale.setScalar(age > 0.3 ? group.scale.x + (scale - group.scale.x) * follow : scale);
      group.position.y += (at - group.position.y) * (age > 0.3 ? follow : 1);
      // Each letter is written, then falls on that from in front of the screen. The bigger the win, the further.
      const { gap } = word, writing = writingOf(gap);
      word.letters.forEach(({ solid: letter, sheet, write }, index) => {
        const since = age - index * gap - writing, up = 1 - ease(since / 0.22);
        letter.visible = since >= 0;
        const x = (index % across) + 0.5 - across / 2, y = ((rows - 1) / 2 - Math.floor(index / across)) * 0.98;
        sheet.visible = !calm && since > -writing && since < 0.15;
        if (sheet.visible) {
          sheet.position.set(x, y, 0);
          if (since < 0.05) {
            write(1 + since / writing);
            sheet.material.map!.needsUpdate = true;
          }
        }
        letter.position.set(x, y, calm ? 0 : up * 1.5);
        letter.scale.setScalar(calm ? 1 : 1 + up * (1.6 + tier * 0.25));
        // Tumbles like the reels of a slot machine, or comes down askew.
        if (style.reels) letter.rotation.x = calm ? 0 : (1 - ease(since / 0.6)) * 12;
        else letter.rotation.z = calm ? 0 : up * (index % 2 ? 0.4 : -0.4);
      });
      group.rotation.set(-0.12 + Math.sin(time * 0.9) * 0.04, Math.sin(time * 0.7) * 0.16, 0);
    }
    ink.visible = word !== null && !word.small;
    if (word && ink.visible) {
      const letters = word.letters.length, two = letters > 3 && camera.aspect <= 1;
      const out = ease((time - word.since) / 0.2), size = word.group.scale.x, wide = ((two ? Math.ceil(letters / 2) : letters) + 0.7) * size;
      ink.scale.set(wide * (calm ? 1 : out), size * (two ? 2.1 : 1.15), 1);
      ink.position.set((ink.scale.x - wide) / 2, word.group.position.y, -0.35);
    }
    // Arrives with the call, then leaves room for the list.
    const showing = tileUrl && !style.hidesTile && !named && word && !word.small && endedAt === Infinity;
    tile.visible = Boolean(showing) && time - word!.since > 0.12;
    if (tile.visible) {
      const land = ease((time - word!.since - 0.12) / 0.3);
      tile.scale.setScalar(halfHeight * (wide ? 0.5 : 0.62) * (1 + (1 - land) * 2));
      tile.position.set(0, -halfHeight * 0.38, (1 - land) * 3.5);
      tile.rotation.set(-0.25 + (1 - land) * 2.4, 0.35 * Math.sin(time * 1.1) + (1 - land) * 5, 0.06);
    }
    const spread = Math.min((time - waveAt) / 0.75, 1);
    uniforms.wave.value.set(0.05 + ease(spread) * waveSize * 0.75, (1 - spread) ** 2 * Math.min(waveSize, 1));

    const shake = calm ? 0 : kick * style.shake;
    // The whole view is knocked back.
    camera.position.z = 6 - (calm ? 0 : Math.min(kick, 3) * 0.16);
    camera.position.x = (Math.random() - 0.5) * shake;
    camera.position.y = (Math.random() - 0.5) * shake;
    impact.uniforms["amount"]!.value = calm ? 0 : Math.min(0.12, kick * style.shake * 0.4);
    composer.render();
  };
  // Draw one of everything out of sight, or the first letter would be over before it could be seen.
  const trial = new Group();
  trial.add(new Mesh(new PlaneGeometry(0.01, 0.01), new MeshBasicMaterial({ map: face, transparent: true, depthWrite: false })));
  const slab = new BoxGeometry(0.01, 0.01, 0.01);
  slab.clearGroups();
  slab.addGroup(0, 18, 0);
  slab.addGroup(18, 18, 1);
  trial.add(new Mesh(slab, [...style.letters]));
  trial.position.set(0, 0, -3);
  scene.add(trial);
  let warm = () => {};
  const ready = new Promise<void>((done) => { warm = done; });
  let frames = 0;
  let closed = false;
  /** The chip builds its programs beside the page. Drawing straight away would freeze it until the last was done. */
  const build = (things: Scene) => {
    renderer.setRenderTarget(target);
    const built = renderer.compileAsync(things, camera);
    renderer.setRenderTarget(null);
    return built;
  };
  const start = async () => {
    await build(studio);
    if (closed) return;
    room = maker.fromScene(studio, 0.02);
    scene.environment = room.texture;
    const passes = new Scene(), sheet = new PlaneGeometry(1, 1);
    for (const material of [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial, impact.material]) passes.add(new Mesh(sheet, material));
    await Promise.all([build(scene), build(passes)]);
    sheet.dispose();
    if (closed) return;
    renderer.setAnimationLoop(() => {
      frame();
      if (++frames !== 3) return;
      scene.remove(trial);
      for (const part of trial.children) if (part instanceof Mesh) part.geometry.dispose();
      warm();
    });
  };
  void start();

  return {
    ready,
    word(letters, heat, gap) {
      if (word) {
        named = true;
        drop(word);
      }
      const group = new Group();
      const each = lettersOf(letters, powerOf(tier)).map(({ outline, strokes }) => {
        const solid = new Mesh(solidOf(outline), [...style.letters]), page = Object.assign(document.createElement("canvas"), { width: 288, height: 288 });
        const map = new CanvasTexture(page);
        map.colorSpace = SRGBColorSpace;
        const sheet = new Mesh(new PlaneGeometry(1 + ROOM * 2, 1 + ROOM * 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
        solid.visible = sheet.visible = false;
        group.add(sheet, solid);
        return { solid, sheet, write: writer(page, outline, strokes, "#ffc766", true) };
      });
      scene.add(group);
      const mine = word = { group, letters: each, since: now(), heat, small: false, gap };
      // The flash and shake come as each letter lands, the last one hardest.
      each.forEach((_, index) => setTimeout(() => {
        if (word?.group !== mine.group) return;
        const last = index === each.length - 1 ? 1 : 0.6;
        kick = (1 + heat) * (0.7 + tier * 0.14) * last;
        flash = heat * (tier >= 6 ? 0.6 : tier >= 2 ? 0.4 : 0.12) * (last === 1 ? 1 : 0.3);
        waveAt = now();
        waveSize = (0.6 + heat) * last;
      }, hitAt(index, gap) * 1000));
    },
    shrink() {
      if (word) word = { ...word, small: true };
    },
    tap(strength) {
      kick = Math.max(kick, strength);
      waveAt = now();
      waveSize = strength * 0.6;
    },
    end() {
      endedAt = now();
    },
    close() {
      closed = true;
      renderer.setAnimationLoop(null);
      watcher.disconnect();
      for (const root of [scene, studio]) {
        root.traverse((part) => {
          if (!(part instanceof Mesh || part instanceof Points || part instanceof Sprite)) return;
          // Every sprite shares one shape, which belongs to three.js.
          if (!(part instanceof Sprite)) part.geometry.dispose();
          for (const material of [part.material].flat() as Material[]) {
            for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
            material.dispose();
          }
        });
      }
      for (const material of style.letters) {
        for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
        material.dispose();
      }
      face.dispose();
      room?.dispose();
      maker.dispose();
      bloom.dispose();
      impact.dispose();
      composer.dispose();
      target.dispose();
      renderer.dispose();
    },
  };
}
