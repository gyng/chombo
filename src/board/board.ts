import {
  AmbientLight, BoxGeometry, CanvasTexture, DirectionalLight, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Quaternion, RingGeometry, Scene,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clack } from "../look/feel";
import { artOf, TILE_COLORS } from "../look/tile-styles";
import type { TileStyle } from "../look/tile-styles";
import { tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import type { View } from "../table/table";
import { bounceOf, clayOf, clothOf, newPaint } from "./light";
import type { Level } from "./light";
import { HAND, MIDDLE, placesOf, TILE } from "./places";
import { sparksOf } from "./sparks";
import { blazeOf } from "./blaze";
import type { Blazing } from "./blaze";
import { TABLE_COLORS } from "../look/table-styles";
import type { CallStyle, TableStyle } from "../look/table-styles";
import type { MeldType } from "../score/types";
import { dropped, knock, lying, move, pushed, slammed, LIFTED, thrown } from "./motion";
import { SLAMS } from "./slams";
import type { Body, Rest } from "./motion";
import type { Place, Pose } from "./places";

/*
 * The table in 3D. It only draws while something moves, so a phone rests between turns.
 * Every tile is one draw call: which face it has is looked up in a single picture.
 */

/** Words for the display in the middle, from whoever is looking: right, across, left. */
export interface Words {
  readonly middle: readonly string[];
  /** Hardly any tiles are left. */
  readonly few: boolean;
  readonly seats: readonly { readonly wind: string; readonly points: string; readonly dealer: boolean; readonly riichi: boolean }[];
  /** Whose turn it is, or null. */
  readonly turn: number | null;
}
export interface Board {
  readonly show: (view: View, words: Words) => void;
  readonly dress: (style: TileStyle) => Promise<void>;
  /** Something was called out: light runs across the table from there. */
  /** Somebody called. A sample is only for show, and nothing hits the table. */
  readonly called: (what: Blazing, seat: number, sample: boolean) => void;
  readonly lay: (table: TableStyle, calls: CallStyle) => void;
  readonly resize: () => void;
  /** Once the tiles are painted. */
  readonly ready: Promise<void>;
  readonly close: () => void;
}
interface Options {
  readonly calm: boolean;
  readonly style: TileStyle;
  readonly level: Level;
  /** Nothing is dealt out again, because this only takes over from another one. */
  readonly settled: boolean;
  /** The part of the canvas to put the table in, in its own pixels. */
  readonly within: () => { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
  /** The graphics chip gave up. */
  readonly onBroken: () => void;
  /** How much is ready to be shown, from 0 to 1. */
  readonly onProgress: (part: number) => void;
  /** It can't keep up with this much. */
  readonly onSlow: () => void;
}

const MOST = 160, COLUMNS = 8, ROWS = 5, CELL = [128, 171] as const;
const NAMES = ["m", "p", "s"].flatMap((suit) => Array.from({ length: 9 }, (_, i) => `${i + 1}${suit}`)).concat(Array.from({ length: 7 }, (_, i) => `${i + 1}z`), "0m", "0p", "0s");
const faceOf = (tile: Tile) => NAMES.indexOf(tileName(tile));

const UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0), FRONT = new Vector3(0, 0, 1);
const turnOf = (seat: number) => new Quaternion().setFromAxisAngle(UP, (seat * Math.PI) / 2);
const LEAN: Record<Pose, number> = { up: -Math.PI / 2, down: Math.PI / 2, standing: -0.12 };
const HEIGHT: Record<Pose, number> = { up: TILE.thick / 2, down: TILE.thick / 2, standing: TILE.tall / 2 };

const restOf = ({ seat, x, z, pose, sideways = false }: Pick<Place, "seat" | "x" | "z" | "pose"> & { readonly sideways?: boolean }): Rest => {
  const turn = turnOf(seat);
  return {
    at: new Vector3(x, HEIGHT[pose], z).applyQuaternion(turn),
    turn: turn.multiply(new Quaternion().setFromAxisAngle(RIGHT, LEAN[pose])).multiply(new Quaternion().setFromAxisAngle(FRONT, sideways ? Math.PI / 2 : 0)),
  };
};

export function openBoard(canvas: HTMLCanvasElement, { calm, style, level, settled, within, onBroken, onSlow, onProgress }: Options): Board {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  const ratio = Math.min(devicePixelRatio, { low: 1.25, medium: 1.75, high: 2 }[level]), rich = level !== "low";
  renderer.toneMapping = NeutralToneMapping;
  renderer.setClearAlpha(0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(26, 1, 5, 120);
  const room = new PMREMGenerator(renderer), light = room.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = light.texture;
  scene.environmentIntensity = 0.5;
  room.dispose();
  scene.add(new AmbientLight(0xe8f1ff, rich ? 0.12 : 0.35));
  const key = new DirectionalLight(0xfff0d8, 2.1);
  key.position.set(-9, 17, -5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar({ low: 512, medium: 1024, high: 2048 }[level]);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 2, far: 42 });
  key.shadow.radius = { low: 1, medium: 3, high: 5 }[level];
  key.shadow.normalBias = 0.03;
  scene.add(key);
  const bounce = rich ? bounceOf(level === "high" ? 512 : 256) : null;
  /** Follows whose turn it is. */
  const lamp = new PointLight(0xffb040, 0, 5, 1.8);
  scene.add(lamp);

  const cloth = clothOf(rich, bounce);
  const floor = new Mesh(new PlaneGeometry(110, 110), cloth);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // The display in the middle.
  const picture = document.createElement("canvas");
  picture.width = picture.height = 768;
  const pen = picture.getContext("2d")!, screen = new CanvasTexture(picture);
  screen.colorSpace = SRGBColorSpace;
  screen.anisotropy = 4;
  const casing = new Mesh(new RoundedBoxGeometry(MIDDLE * 2, 0.5, MIDDLE * 2, 3, 0.14), new MeshStandardMaterial({ color: 0x14201c, roughness: 0.35, metalness: 0.6 }));
  casing.position.y = 0.1;
  casing.castShadow = casing.receiveShadow = true;
  const glass = new Mesh(new PlaneGeometry(MIDDLE * 2 - 0.25, MIDDLE * 2 - 0.25), new MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screen, roughness: 0.16, metalness: 0 }));
  glass.rotation.x = -Math.PI / 2;
  glass.position.y = 0.356;
  scene.add(casing, glass);

  const sticks = [0, 1, 2, 3].map((seat) => {
    const stick = new Group(), body = new Mesh(new BoxGeometry(3.4, 0.13, 0.26), new MeshStandardMaterial({ color: 0xfaf6ea, roughness: 0.3 }));
    const dot = new Mesh(new BoxGeometry(0.17, 0.135, 0.17), new MeshStandardMaterial({ color: 0xd3202b, roughness: 0.4 }));
    dot.rotation.y = Math.PI / 4;
    body.castShadow = true;
    stick.add(body, dot);
    stick.quaternion.copy(turnOf(seat));
    stick.visible = false;
    scene.add(stick);
    return { stick, start: 0, landed: true };
  });
  const ring = new Mesh(new RingGeometry(0.86, 1, 64), new MeshBasicMaterial({ color: 0xffc860, transparent: true, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  const sparks = calm || !rich ? null : sparksOf(level === "high" ? 46 : 24);
  if (sparks) scene.add(sparks.points);
  const blaze = calm ? null : blazeOf(rich);
  if (blaze) scene.add(...blaze.things);
  let burns: CallStyle = "fire";

  // The tiles.
  const paint = newPaint(), clay = clayOf(level, paint, bounce);
  const shape = new RoundedBoxGeometry(TILE.wide, TILE.tall, TILE.thick, 3, 0.09);
  const faces = new InstancedBufferAttribute(new Float32Array(MOST).fill(-1), 1).setUsage(DynamicDrawUsage);
  shape.setAttribute("face", faces);
  const tiles = new InstancedMesh(shape, clay, MOST);
  tiles.instanceMatrix.setUsage(DynamicDrawUsage);
  tiles.castShadow = tiles.receiveShadow = true;
  tiles.frustumCulled = false;
  tiles.count = 0;
  scene.add(tiles);
  bounce?.add(tiles, paint, MIDDLE);

  let closed = false, asked = 0, last = 0, struck = -1e9, hardness = 0, strikeAt = new Vector3(), lampOn = 0, dressing = 0, painted = 0;
  const lampTo = new Vector3(), all = new Map<string, Body>(), base = new Vector3();
  const broken = () => { if (!closed) onBroken(); };
  canvas.addEventListener("webglcontextlost", broken);

  const wake = () => { if (!asked && !closed) { asked = requestAnimationFrame(frame); } };

  /** Counted over many frames, because one may be held up by something else. A phone saving power shows 30 a second, which is fine. */
  let slow = 0, counted = 0, told = false;
  const pace = (gap: number) => {
    if (gap > 400) return;
    slow += gap;
    if (++counted < 40) return;
    const usual = slow / counted;
    slow = counted = 0;
    if (usual < 42 || told || closed) return;
    told = true;
    onSlow();
  };

  /** The tiles that lead a set on its way to the corner. The table shakes when they land. */
  const slams = new Map<Body, MeldType>();
  function impact(what: Blazing, at: Vector3, force: number, now: number) {
    struck = now;
    hardness = force * 0.42;
    strikeAt = at.clone();
    blaze?.landed(what, burns, at, now, camera);
    if (force > 0.9) sparks?.burst(at, now, blaze?.move(now)?.color);
    if (force > 0.8) clack("table", force);
  }
  const matrix = new Matrix4(), one = new Vector3(1, 1, 1), leaning = new Quaternion();
  function frame(now: number) {
    asked = 0;
    if (last && now - last < 1000) pace(now - last);
    const gap = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    let busy = false, i = 0;
    for (const body of all.values()) {
      if (move(body, now, gap, (hit) => {
        if (hit.force > 0) clack("tile", hit.force);
        if (hit.force > 0.3) knock(all.values(), hit, body);
        const what = slams.get(body);
        if (what) { slams.delete(body); impact(what, hit.at, hit.force, now); }
      })) busy = true;
      if (i < MOST) { tiles.setMatrixAt(i, matrix.compose(body.at, body.turn, one.setScalar(body.size))); faces.setX(i, body.face); }
      i++;
    }
    tiles.count = Math.min(i, MOST);
    tiles.instanceMatrix.needsUpdate = faces.needsUpdate = true;

    for (const [seat, stand] of sticks.entries()) if (stand.stick.visible) {
      const { high, still: lies } = dropped(Math.max(0, now - stand.start) / 1000, 5);
      if (!lies) busy = true;
      if (high < 0.3 && !stand.landed) { stand.landed = true; clack("table", 0.7); }
      stand.stick.position.set(0, 0.42 + high, MIDDLE - 0.3).applyQuaternion(turnOf(seat));
      stand.stick.quaternion.copy(turnOf(seat)).multiply(leaning.setFromAxisAngle(FRONT, high * 0.12));
    }
    const since = (now - struck) / 1000, shake = calm || since > 0.4 ? 0 : hardness * Math.exp(-since * 9) * Math.sin(since * 70);
    ring.visible = !calm && since < 0.7;
    if (ring.visible) {
      busy = true;
      ring.position.copy(strikeAt).setY(0.06);
      ring.scale.setScalar(1 + (1 - (1 - since / 0.7) ** 3) * (hardness > 0.1 ? 13 : 5));
      ring.material.opacity = (1 - since / 0.7) ** 2 * 0.9;
    }
    if (sparks?.move(now)) busy = true;
    camera.position.set(base.x + shake, base.y + shake * 0.6, base.z);
    // Fire lights the table around it.
    const burning = blaze?.move(now);
    if (burning) {
      busy = true;
      lamp.color.copy(burning.color);
      lamp.position.copy(burning.at).setY(2.4);
      lamp.distance = 13;
      lamp.intensity = burning.power * (60 + 14 * Math.sin(now * 0.05) * Math.sin(now * 0.031));
    } else if (lamp.distance !== 5) {
      busy = true;
      lamp.color.set(0xffb040);
      lamp.distance = 5;
      lamp.position.copy(lampTo);
      lamp.intensity = 0;
    } else if (lamp.position.distanceTo(lampTo) > 0.05 || Math.abs(lamp.intensity - lampOn) > 0.3) {
      busy = true;
      lamp.position.lerp(lampTo, calm ? 1 : 0.2);
      lamp.intensity += (lampOn - lamp.intensity) * (calm ? 1 : 0.2);
    }
    bounce?.render(renderer, tiles.count);
    renderer.render(scene, camera);
    last = busy ? now : 0;
    if (busy) wake();
  }

  /** Stand back until the whole table fits where it belongs, then slide the picture over it. */
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas, to = within();
    if (!width || !height || !to.width || closed) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.clearViewOffset();
    const tilt = width > height ? 0.62 : 0.5, reach = HAND + 0.75, corners: Vector3[] = [];
    for (const [x, z] of [[-reach, -6.6], [-reach, 7.8], [reach, -6.6], [reach, 7.8], [-6.6, -reach], [6.6, -reach], [-3, reach - 0.1], [3, reach - 0.1]]) corners.push(new Vector3(x, 0, z));
    corners.push(new Vector3(-6.6, TILE.tall, -reach), new Vector3(6.6, TILE.tall, -reach));
    const box = (far: number) => {
      camera.position.set(0, Math.cos(tilt) * far, Math.sin(tilt) * far);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      const seen = corners.map((corner) => corner.clone().project(camera));
      const xs = seen.map(({ x }) => ((x + 1) / 2) * width), ys = seen.map(({ y }) => ((1 - y) / 2) * height);
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    };
    let near = 15, far = 110;
    for (let i = 0; i < 18; i++) {
      const middle = (near + far) / 2, { left, right, top, bottom } = box(middle);
      if (right - left > to.width - 6 || bottom - top > to.height) near = middle; else far = middle;
    }
    const { left, right, top, bottom } = box(far);
    base.copy(camera.position);
    camera.setViewOffset(width, height, (left + right) / 2 - (to.left + to.width / 2), (top + bottom) / 2 - (to.top + to.height / 2), width, height);
    // Everything has to be seen again, but at once: a turned phone should not wait for the next frame.
    if (all.size) frame(performance.now());
  }

  function write({ middle, few, seats, turn }: Words) {
    const size = picture.width, half = size / 2, family = getComputedStyle(canvas).fontFamily;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = "#07130f";
    pen.fillRect(0, 0, size, size);
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    seats.forEach(({ wind, points, dealer }, seat) => {
      pen.setTransform(1, 0, 0, 1, half, half);
      pen.rotate((-seat * Math.PI) / 2);
      const on = turn === seat;
      pen.fillStyle = on ? "#ffc55c" : "#12271f";
      pen.beginPath();
      pen.roundRect(-half * 0.63, half * 0.6, half * 1.26, half * 0.31, 22);
      pen.fill();
      pen.font = `600 66px ${family}`;
      const gap = 20, a = pen.measureText(wind).width;
      pen.font = `700 78px ${family}`;
      const b = pen.measureText(points).width, scale = Math.min(1, (half * 1.18) / (a + b + gap)), y = half * 0.765;
      pen.scale(scale, scale);
      pen.fillStyle = on ? "#1d1400" : "#fff";
      pen.fillText(points, (a + gap) / 2, y / scale);
      pen.font = `600 66px ${family}`;
      pen.fillStyle = on ? (dealer ? "#a3170c" : "#5a3d00") : dealer ? "#ffad3a" : "#9fc4b2";
      pen.fillText(wind, -(b + gap) / 2, y / scale);
    });
    pen.setTransform(1, 0, 0, 1, half, half);
    middle.forEach((text, i) => {
      pen.font = `${i === 0 ? "700 92" : "500 56"}px ${family}`;
      pen.fillStyle = i === 0 ? "#fff" : i === 1 && few ? "#ffb23f" : "#a9cbbb";
      pen.fillText(text, 0, (i - (middle.length - 1) / 2) * 74 - 8, half * 1.02);
    });
    screen.needsUpdate = true;
  }

  async function dress(next: TileStyle) {
    const mine = ++dressing, { side, back, face } = TILE_COLORS[next];
    const sheet = document.createElement("canvas");
    sheet.width = COLUMNS * CELL[0];
    sheet.height = ROWS * CELL[1];
    const brush = sheet.getContext("2d")!;
    brush.fillStyle = face;
    brush.fillRect(0, 0, sheet.width, sheet.height);
    await Promise.all(NAMES.map(async (name, i) => {
      const art = new Image(CELL[0], CELL[1]);
      art.src = artOf(next, name);
      await art.decode();
      onProgress(0.15 + (0.6 * ++painted) / NAMES.length);
      brush.drawImage(art, (i % COLUMNS) * CELL[0] + 5, Math.floor(i / COLUMNS) * CELL[1] + 7, CELL[0] - 10, CELL[1] - 14);
    }));
    if (closed || mine !== dressing) return;
    paint.atlas.value?.dispose();
    const texture = new CanvasTexture(sheet);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    paint.atlas.value = texture;
    paint.side.value.set(side);
    paint.behind.value.set(back);
    paint.front.value.set(face);
    wake();
  }

  resize();
  return {
    // Everything is prepared before it is shown, off to the side where the phone allows it.
    ready: Promise.all([dress(style), renderer.compileAsync(scene, camera).then(() => onProgress(0.95))]).then(() => {
      // Some phones only finish preparing a thing when it is first drawn, which would hold up the first call.
      const rare = [ring, ...(sparks ? [sparks.points] : []), ...(blaze?.things ?? [])];
      for (const thing of rare) thing.visible = true;
      renderer.render(scene, camera);
      for (const thing of rare) thing.visible = false;
    }),
    show(view, words) {
      const now = performance.now(), first = all.size === 0, still = calm || (first && settled), there = new Set<string>(), places = placesOf(view);
      for (const { key } of places) there.add(key);
      // A called tile leaves from where it lay.
      const taken = [...all].find(([key]) => key.startsWith("pond") && !there.has(key))?.[1];
      let nth = 0;
      for (const place of places) {
        const to = restOf(place), old = all.get(place.key), face = place.tile ? faceOf(place.tile) : -1;
        if (old && old.to.at.distanceTo(to.at) < 0.01 && old.to.turn.angleTo(to.turn) < 0.01) { old.face = face; continue; }
        if (still) { all.set(place.key, lying(face, to)); continue; }
        const from = old ? { at: old.at.clone(), turn: old.turn.clone() } : restOf({ ...place.from, sideways: false });
        if (place.set && !old && !first) {
          const { n, x, z, type } = place.set, added = place.key.endsWith("added"), how = added ? SLAMS.openKan : SLAMS[type];
          // They come together in front of whoever called, in the order they will lie in.
          const meet = restOf({ seat: place.seat, x: 2.4 + (place.x - x) * LIFTED, z: HAND - 3.1 + (place.z - z) * LIFTED, pose: "up", sideways: place.sideways });
          meet.at.y = 3.4 + n * 0.01;
          const body = slammed(face, place.sideways && !added && taken ? { at: taken.at.clone(), turn: taken.turn.clone() } : from, meet, to, now, how, Boolean(place.leads));
          if (place.leads) slams.set(body, type);
          all.set(place.key, body);
          continue;
        }
        const [where, player, number] = place.key.split(" "), later = now + (first ? nth++ * 7 : 0);
        // One click for a whole set, and a rattle for the deal.
        all.set(place.key, !old && !first && where === "pond" ? thrown(face, from, to, now, place.sideways)
          : pushed(face, from, to, later, first ? 0.38 : 0.34, old && place.pose === "up" ? 0.9 : 0.8, first ? (nth % 5 === 0 ? 0.25 : 0) : Number(number) === 0 && player ? 0.4 : 0));
      }
      for (const key of all.keys()) if (!there.has(key)) all.delete(key);
      for (const [seat, one] of sticks.entries()) {
        const on = words.seats[seat]!.riichi;
        if (on && !one.stick.visible) { one.landed = still; one.start = still ? -1e9 : now + 260; }
        one.stick.visible = on;
      }
      lampOn = words.turn === null ? 0 : 7;
      if (words.turn !== null) lampTo.set(0, 0.7, MIDDLE + 0.15).applyQuaternion(turnOf(words.turn));
      write(words);
      wake();
    },
    dress,
    called(what, seat, sample) {
      const now = performance.now();
      blaze?.called(what, burns, seat, now, camera);
      if (what === "riichi" && !sample) impact(what, new Vector3(0, 0, HAND - 3).applyQuaternion(turnOf(seat)), 0.72, now);
      wake();
    },
    lay(table, calls) {
      const { cloth: color, sheen } = TABLE_COLORS[table];
      burns = calls;
      cloth.color.set(color);
      if ("sheenColor" in cloth) (cloth.sheenColor as typeof cloth.color).set(sheen);
      // The undersides of tiles pick up some of it.
      paint.cloth.value.set(color).multiplyScalar(2.2);
      wake();
    },
    resize,
    close() {
      closed = true;
      cancelAnimationFrame(asked);
      canvas.removeEventListener("webglcontextlost", broken);
      scene.traverse((thing) => { if (thing instanceof Mesh) { thing.geometry.dispose(); for (const material of [thing.material].flat()) material.dispose(); } });
      sparks?.close();
      blaze?.close();
      tiles.dispose();
      key.shadow.dispose();
      paint.atlas.value?.dispose();
      screen.dispose();
      light.dispose();
      bounce?.close();
      renderer.dispose();
    },
  };
}
