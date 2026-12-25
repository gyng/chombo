// What the dragon does all day: flies, looks at you, plays with tiles, gets bored and falls asleep.
import { mount } from "./engine.js";
import { drawInstruments } from "./instruments.js";

const between = (a, b) => a + Math.random() * (b - a);
const clamp = (x, most) => Math.max(-most, Math.min(most, x));

/** jade: the dark tiles. glow: the fire inside. moon, rimA and rimB: light from behind. deep: the night. */
const COLORS = {
  jade: { moon: "#ffe2b0", jade: "#0c7a48", glow: "#ff8a24", rimA: "#22d3ff", rimB: "#ff3d8f", deep: "#17387c" },
  crimson: { moon: "#ff9a78", jade: "#a80f22", glow: "#ff5a1c", rimA: "#ff9a4a", rimB: "#ff2a5a", deep: "#4a1626" },
  gold: { moon: "#fff0c0", jade: "#b9780c", glow: "#ffb52e", rimA: "#ffe0a0", rimB: "#ff7a30", deep: "#3d2a14" },
  neon: { moon: "#8ff0ff", jade: "#8a12a8", glow: "#ff35c8", rimA: "#1cf0ff", rimB: "#ff3df0", deep: "#2a1560" },
  ocean: { moon: "#c8f2ff", jade: "#0b57a6", glow: "#2fd0ff", rimA: "#7af5ff", rimB: "#5a7bff", deep: "#0e3358" },
};
/** How fast it flies, and seconds between ideas of its own. */
const ENERGY = { still: [0, Infinity], calm: [0.6, 16], lively: [1, 8], wild: [1.45, 3.6] };
/** Sharpness, shadows, and whether to save work. It steps down when frames come late and never back up, or it would flicker between two. */
const QUALITY = [[2, true, false], [1.6, true, true], [1.3, true, true], [1.1, false, true], [0.85, false, true]];

/** `tell` passes on what happens, for sound and touch. */
export function live({ front, back, glass }, faces, night, tell) {
  const dragon = mount(front, back, faces, night), pen = glass.getContext("2d");
  const wants = { look: "", colors: "", energy: "lively", seed: 0, w: 0, h: 0, dpr: 1, paused: true, tame: false };
  const pose = { phase: 0, x: 0, y: 0, sleep: 0, lunge: 0, loop: 0, pet: 0, charge: 0, wx: 0, wy: 0 };
  const want = { x: 0, y: 0 }, at = { x: 0, y: 0 };
  let now = 0, last = 0, born = 0, show = 0, ready = false, drawn = false;
  let roar = 0, breath = 0, flash = 0, glitch = 0, spin = 0, petting = 0, charging = 0, looping = 0, idle = 0;
  let watched = -9e9, nextMove = 6, nextBite = 2.5, nextFlash = 5, nextTear = 3, finger = null;
  let quality = 0, late = 0, count = 0, since = 0, warming = 0;

  const fit = () => {
    const [sharp, shadows, thrift] = QUALITY[quality];
    dragon.size(wants.w, wants.h, Math.min(wants.dpr, sharp), shadows, thrift, !wants.tame && wants.h <= 500 && wants.w > wants.h ? 0.16 : 0, !wants.tame && wants.h > 500 ? 0.085 : 0);
  };
  const wake = () => {
    if (pose.sleep > 0.5) {
      dragon.poke(0.05, now, 5);
      tell("startle");
    }
    idle = 0;
  };
  const bellow = (force) => {
    wake();
    breath = now + 0.55 + force * 0.9;
    dragon.breathe(now + 0.1);
    tell("roar", force);
  };
  const gulp = () => tell("gulp");
  const strike = (force) => {
    flash = force;
    dragon.strike();
  };
  const MOVES = {
    fire: () => bellow(0.9),
    snack(quiet) {
      wake();
      dragon.feed(dragon.spot(Math.random() < 0.5 ? 0.06 : 0.94, between(0.2, 0.5), 2.5).clone(), null, quiet ? null : gulp);
    },
    scatter(quiet) {
      wake();
      dragon.poke(0.05, now, 0.4);
      if (!quiet) tell("rattle", 9);
    },
    loop() {
      wake();
      if (!looping) looping = 0.001;
    },
    whirl() {
      wake();
      spin += 5;
    },
    nap() { idle = 99; },
    pulse: () => dragon.pulse(now),
    strike: () => strike(1),
    grow() {
      wants.seed = Math.floor(Math.random() * 1e9);
      dragon.grow(wants.seed);
      born = now;
      tell("grown", wants.seed);
    },
  };

  /** Start again after a change of look. The last picture stays up until the new one can be drawn. */
  const rewarm = async () => {
    const mine = ++warming;
    ready = false;
    await dragon.warm();
    if (mine !== warming) return;
    show = wants.energy === "still" ? 1 : 0;
    if (!drawn) born = now;
    ready = true;
    drawn = false;
    // Compiling took a while, and that says nothing about how fast it draws.
    late = count = since = 0;
  };

  const touch = {
    point([x, y]) {
      want.x = (x - 0.5) * 2;
      want.y = (y - 0.5) * 2;
      watched = last;
    },
    tilt([x, y]) {
      want.x = clamp(x / 16, 1);
      want.y = clamp(y / 16, 1);
      watched = last;
    },
    down([x, y, stamp]) { finger = { x, y, t: now, stamp, was: stamp, lastX: x, lastY: y, far: 0, on: dragon.pick(x, y) }; },
    drag([x, y, stamp]) {
      if (!finger) return;
      const dt = Math.max(8, stamp - finger.was) / 1000, dx = x - finger.lastX, dy = y - finger.lastY, moved = Math.hypot(dx, dy);
      finger.far += moved;
      Object.assign(finger, { lastX: x, lastY: y, was: stamp });
      if (finger.far <= 0.05) return;
      charging = 0;
      if (finger.on.what === "tile" && wants.energy !== "still") {
        if (!finger.carrying) {
          finger.carrying = true;
          wake();
          tell("held");
        }
        return dragon.hold(finger.on.i, x, y);
      }
      if (finger.on.what === "fed") return;
      if (dragon.pick(x, y).what === "head") {
        petting = Math.min(1.4, petting + moved * 2.2);
        if (Math.random() < 0.15) tell("purr");
        return;
      }
      pose.wx += clamp((dx / dt) * 0.5, 2.4) * 0.5;
      pose.wy -= clamp((dy / dt) * 0.5, 2.4) * 0.35;
      spin += clamp(dx * 1.6, 0.5);
    },
    up([stamp]) {
      if (!finger) return;
      const { far, on, x, y, stamp: from } = finger, held = (stamp - from) / 1000;
      finger = null;
      charging = 0;
      dragon.hold(-1);
      if (far > 0.05 || on.what === "fed") return;
      if (held > 0.32 && on.what !== "tile") return bellow(Math.min(1, held / 1.5));
      if (on.what === "head") return bellow(0.4);
      wake();
      if (on.what === "body") {
        dragon.poke(on.k, now, 8);
        dragon.spark(x, y, now);
        tell("rattle", 5);
        return;
      }
      tell("tile");
      if (on.what === "tile") {
        dragon.spark(x, y, now);
        dragon.feed(null, on.i, gulp);
      } else dragon.feed(dragon.spot(x, y, 3).clone(), null, gulp);
    },
    cancel() {
      dragon.hold(-1);
      finger = null;
      charging = 0;
    },
  };

  const picture = (t, options) => {
    const { seen, lit } = dragon.frame(t, at, options);
    if (lit) tell("burn", lit);
    const { rimA, glow } = COLORS[wants.colors];
    drawInstruments(glass, pen, { ...wants, t, at, glitch: options.glitch ?? 0, roar: options.roar ?? 0, seen, dim: rimA, bright: glow });
  };

  const step = (dt) => {
    const still = wants.energy === "still";
    const [speed, wait] = ENERGY[wants.energy];
    now += dt;
    idle += dt;
    show = Math.min(1.01, show + dt / 0.9);
    if (last - watched > 2500) {
      want.x = Math.sin(now * 0.55) * 0.6;
      want.y = Math.cos(now * 0.41) * 0.35;
    }
    if (now > nextFlash) {
      nextFlash = now + between(4, 9) / (still ? 0.5 : speed);
      strike(between(0.5, 1));
    }
    if (finger && finger.on.what !== "tile" && finger.far <= 0.05 && now - finger.t > 0.18) {
      charging = Math.min(1, (now - finger.t) / 1.5);
      wake();
    }
    // It doesn't wait to be handed one.
    if (finger?.carrying && finger.on.what === "tile" && dragon.fromMouth(finger.lastX, finger.lastY) < 0.13 && dragon.feed(null, finger.on.i, gulp, 0.3)) {
      dragon.hold(-1);
      finger.on = { what: "fed" };
    }
    if (petting > 0.05) idle = 0;
    const near = (key, to, rate) => { pose[key] += (to - pose[key]) * Math.min(1, dt * rate); };
    const sleepy = idle > 26 && !wants.tame;
    near("charge", charging, 10);
    near("pet", Math.min(1, petting), 6);
    near("sleep", sleepy ? 1 : 0, sleepy ? 1.1 : 7);
    near("x", at.x * (1 - pose.sleep), 6);
    near("y", at.y * (1 - pose.sleep), 6);
    near("lunge", charging ? -1 : 0, 8);
    petting = Math.max(0, petting - dt * 0.55);
    spin *= Math.exp(-dt * 1.6);
    pose.phase += (spin + (speed - 1) * 0.62) * dt;
    pose.wx *= Math.exp(-dt * 2.2);
    pose.wy *= Math.exp(-dt * 2.2);
    if (looping) {
      looping += dt / 2.4;
      if (looping >= 2.2) looping = 0;
      pose.loop = looping;
    }
    if (now > nextMove) {
      nextMove = now + wait * between(0.7, 1.4);
      if (idle > 4 && !sleepy && !finger && !wants.tame) {
        MOVES[["snack", "loop", "scatter", "snack", "whirl"][Math.floor(Math.random() * 5)]](true);
        idle = 5;
      }
    }
    // Anything that drifts past its mouth is food, unless it is asleep or busy.
    if (now > nextBite && !finger && !still && !wants.tame && pose.sleep < 0.3 && now > breath && !charging && !looping) {
      if (dragon.snap(() => tell("bite"))) nextBite = now + wait * between(0.1, 0.25);
    }
    at.x += (want.x - at.x) * Math.min(1, dt * 4.5);
    at.y += (want.y - at.y) * Math.min(1, dt * 4.5);
    const breathing = now < breath;
    roar += ((breathing ? 1 : 0) - roar) * Math.min(1, dt * (breathing ? 9 : 3));
    glitch *= Math.exp(-dt * 4.5);
    flash *= Math.exp(-dt * 5) * (Math.random() < 0.08 ? 0.5 : 1);
    // A real flaw of old screens, so only on those.
    if (now > nextTear && wants.look !== "real" && wants.look !== "sprite") {
      nextTear = now + between(3, 8);
      glitch = between(0.08, 0.2);
    }
    picture(now, { move: pose, roar, glitch: glitch < 0.01 ? 0 : glitch, flash, show, enter: Math.min(1, (now - born) / 1.7 + 0.12) });
  };

  const loop = (time) => {
    if (closed) return;
    requestAnimationFrame(loop);
    if (!ready || wants.paused || !wants.w) {
      last = time;
      since = 0;
      return;
    }
    if (wants.energy === "still") {
      if (!drawn) picture(3, { enter: 1 });
    } else {
      const sprite = wants.look === "sprite", gap = time - last;
      // Pixel art moves in steps, and nothing needs more than about 60 a second.
      if (gap < (sprite ? 38 : 14)) return;
      step(Math.min(0.05, gap / 1000));
      last = time;
      count++;
      if (gap > (sprite ? 60 : 26) && now - born > 2.5) late++;
      if (!since) since = time;
      if (time - since > 1000) {
        if (late > count * 0.35 && quality < QUALITY.length - 1) {
          quality++;
          fit();
        }
        tell("pace", Math.round((count * 1000) / (time - since)), quality);
        late = count = 0;
        since = time;
      }
    }
    if (!drawn) {
      drawn = true;
      tell("shown");
    }
  };
  let closed = false;
  requestAnimationFrame(loop);

  return {
    set(next) {
      const was = { ...wants };
      Object.assign(wants, next);
      if (wants.seed !== was.seed) dragon.grow(wants.seed);
      const looks = wants.look !== was.look, colors = wants.colors !== was.colors, size = wants.w !== was.w || wants.h !== was.h || wants.dpr !== was.dpr;
      if (looks) dragon.look(wants.look);
      // Colors depend on the look, and the look on the colors, so both again.
      if (looks || colors) dragon.dye(COLORS[wants.colors]);
      if ((looks || size) && wants.w) fit();
      if (looks) void rewarm().catch((error) => tell("broken", String(error)));
      else if (colors || wants.energy !== was.energy || size || wants.seed !== was.seed) drawn = drawn && wants.energy !== "still";
    },
    /** Put other faces on its tiles. */
    dress(faces, clay) {
      dragon.dress(faces, clay);
      drawn = drawn && wants.energy !== "still";
    },
    touch: (kind, values) => touch[kind](values),
    move: (name, force) => (name === "roar" ? bellow(force) : MOVES[name]()),
    close() {
      closed = true;
      dragon.close();
    },
  };
}
