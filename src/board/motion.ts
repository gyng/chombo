import { Quaternion, Vector3 } from "three";
import { TILE } from "./places";
import { slamTime } from "./slams";
import type { Slam } from "./slams";

/*
 * How tiles move. A thrown tile flies, lands on one edge, slides until friction stops it, and rocks flat, knocking its neighbours as it lands.
 * The throw is worked out backwards from where the tile has to end up, so the discards always stay in neat rows.
 * Lengths are in tiles, which are about 2 cm wide, and time is slowed down a little to be worth watching.
 */
const GRAVITY = 95, FRICTION = 26;
const UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0);

export interface Rest { readonly at: Vector3; readonly turn: Quaternion }
export interface Hit { readonly at: Vector3; /** 0 to 1. */ readonly force: number; readonly hard: boolean }

/** One tile. `at` and `turn` are where it is drawn. */
export interface Body {
  face: number;
  readonly to: Rest;
  readonly at: Vector3;
  readonly turn: Quaternion;
  /** Where it is on its way, before any knocks. Null once it lies still. */
  path: Path | null;
  /** How far neighbours have knocked it, and how fast it is going. */
  readonly off: Vector3;
  readonly speed: Vector3;
  spin: number;
  spinning: number;
  /** Drawn this much larger, while it is held up to be seen. */
  size: number;
}
interface Path {
  readonly start: number;
  readonly end: number;
  /** When it hits the cloth, and how hard. */
  readonly lands: number;
  readonly force: number;
  hit: boolean;
  readonly step: (seconds: number, at: Vector3, turn: Quaternion) => void;
}

export const lying = (face: number, to: Rest): Body => ({
  face, to, at: to.at.clone(), turn: to.turn.clone(), path: null, off: new Vector3(), speed: new Vector3(), spin: 0, spinning: 0, size: 1,
});

/** Thrown from a hand onto the cloth. A hard one is slammed down. */
export function thrown(face: number, from: Rest, to: Rest, now: number, hard: boolean): Body {
  const body = lying(face, to), way = to.at.clone().sub(from.at).setY(0), far = way.length();
  way.normalize();
  const slide = Math.min(far * 0.3, hard ? 0.5 : 1.15), pace = Math.sqrt(2 * FRICTION * slide), sliding = pace / FRICTION;
  // It loses a third of its speed when it touches down.
  const flying = Math.min(0.42, Math.max(0.16, (far - slide) / (pace * 1.5))) * (hard ? 1.25 : 1);
  const lift = (to.at.y - from.at.y) / flying + (GRAVITY * flying) / 2, down = Math.abs(lift - GRAVITY * flying);
  const twist = (Math.random() - 0.5) * (hard ? 0.7 : 0.45), tip = hard ? 0.5 : 0.3, tilted = new Quaternion(), yaw = new Quaternion();
  const land = to.at.clone().addScaledVector(way, -slide), over = new Vector3().crossVectors(UP, way), landing = to.turn.clone().premultiply(yaw.setFromAxisAngle(UP, twist)).premultiply(tilted.setFromAxisAngle(over, -tip));
  body.at.copy(from.at);
  body.turn.copy(from.turn);
  body.path = {
    start: now, end: now + (flying + Math.max(sliding, 0.42)) * 1000, lands: now + flying * 1000, force: Math.min(1, down / 26) * (hard ? 1 : 0.62), hit: false,
    step(seconds, at, turn) {
      if (seconds < flying) {
        const part = seconds / flying;
        at.lerpVectors(from.at, land, part);
        at.y = from.at.y + lift * seconds - (GRAVITY * seconds * seconds) / 2;
        turn.slerpQuaternions(from.turn, landing, part);
        return;
      }
      const since = seconds - flying, left = Math.max(0, 1 - since / sliding), rocking = tip * Math.exp(-since * 13) * Math.abs(Math.cos(since * 24));
      at.copy(to.at).addScaledVector(way, -slide * left * left);
      at.y = to.at.y + (Math.sin(rocking) * TILE.tall) / 2;
      turn.copy(to.turn).premultiply(yaw.setFromAxisAngle(UP, twist * left * left)).premultiply(tilted.setFromAxisAngle(over, -rocking));
    },
  };
  return body;
}

/** Pushed along by a hand: called sets, tiles being dealt, and hands laid open. */
export function pushed(face: number, from: Rest, to: Rest, now: number, seconds: number, high: number, force: number): Body {
  const body = lying(face, to), length = seconds * 1000;
  body.at.copy(from.at);
  body.turn.copy(from.turn);
  body.path = {
    start: now, end: now + length, lands: now + length * 0.86, force, hit: false,
    step(at, spot, turn) {
      const part = Math.min(1, at / seconds), along = 1 - (1 - part) ** 3;
      spot.lerpVectors(from.at, to.at, along);
      spot.y += high * 4 * along * (1 - along);
      turn.slerpQuaternions(from.turn, to.turn, Math.min(1, along * 1.1));
    },
  };
  return body;
}

/** How much larger a set looks while it is held up. */
export const LIFTED = 1.6;

/** One tile of a called set. `meet` is where the set comes together; only the tile that leads is heard. */
export function slammed(face: number, from: Rest, meet: Rest, to: Rest, now: number, how: Slam, leads: boolean): Body {
  const body = lying(face, to), { gather, hang, dash } = how, lands = slamTime(how), settle = 0.24;
  const way = to.at.clone().sub(meet.at).setY(0).normalize(), over = new Vector3().crossVectors(UP, way), tilted = new Quaternion();
  body.at.copy(from.at);
  body.turn.copy(from.turn);
  body.path = {
    start: now, end: now + (lands + settle) * 1000, lands: now + lands * 1000, force: leads ? how.force : 0, hit: false,
    step(seconds, at, turn) {
      if (seconds < gather) {
        // Quickly at first, and a little too far, so that they clap together.
        const part = seconds / gather - 1, along = 1 + 2.4 * part ** 3 + 1.4 * part ** 2;
        at.lerpVectors(from.at, meet.at, along);
        at.y = Math.max(at.y, to.at.y);
        turn.slerpQuaternions(from.turn, meet.turn, Math.min(1, along));
        body.size = 1 + (LIFTED - 1) * Math.min(1, along);
      } else if (seconds < gather + hang) {
        // Drawn back and up, like an arm about to come down.
        const back = Math.sin(((seconds - gather) / hang) * (Math.PI / 2));
        at.copy(meet.at).addScaledVector(way, -0.9 * back);
        at.y += 0.8 * back;
        turn.copy(meet.turn).premultiply(tilted.setFromAxisAngle(over, -0.35 * back));
      } else if (seconds < lands) {
        const part = ((seconds - gather - hang) / dash) ** 1.8;
        at.copy(meet.at).addScaledVector(way, -0.9);
        at.y += 0.8;
        at.lerp(to.at, part);
        turn.slerpQuaternions(meet.turn, to.turn, part);
        body.size = LIFTED + (1 - LIFTED) * part;
      } else {
        // It hits the edge of the table and comes back.
        body.size = 1;
        const since = seconds - lands, bump = Math.exp(-since * 16) * Math.sin(since * 34) * how.force;
        at.copy(to.at).addScaledVector(way, bump * 0.32);
        at.y += Math.abs(bump) * 0.22;
        turn.copy(to.turn).premultiply(tilted.setFromAxisAngle(over, -Math.abs(bump) * 0.1));
      }
    },
  };
  return body;
}

/** Whatever lies near a hit is pushed away and jumps, less the further off it is. */
export function knock(bodies: Iterable<Body>, { at, force, hard }: Hit, except: Body) {
  const reach = hard ? 7 : 2.3, away = new Vector3();
  for (const body of bodies) {
    if (body === except || body.path) continue;
    away.copy(body.to.at).sub(at).setY(0);
    const far = away.length();
    if (far > reach || far < 0.01) continue;
    const share = (1 - far / reach) ** 2 * force;
    body.speed.addScaledVector(away.divideScalar(far), share * (hard ? 5 : 3.4));
    body.speed.y += share * (hard ? 15 : 3);
    body.spinning += (Math.random() - 0.5) * share * 9;
  }
}

const knockedTurn = new Quaternion();
/** Moves one tile on. True while it has not come to rest. */
export function move(body: Body, now: number, seconds: number, onHit: (hit: Hit) => void): boolean {
  const { path, to, off, speed } = body;
  if (path) {
    path.step(Math.max(0, now - path.start) / 1000, body.at, body.turn);
    if (!path.hit && now >= path.lands) { path.hit = true; onHit({ at: to.at, force: path.force, hard: path.force > 0.8 }); }
    if (now >= path.end) { body.path = null; body.size = 1; body.at.copy(to.at); body.turn.copy(to.turn); }
    return true;
  }
  if (off.lengthSq() + speed.lengthSq() + body.spin ** 2 + body.spinning ** 2 < 1e-5) {
    if (off.x !== 0 || off.z !== 0 || body.spin !== 0) { off.setScalar(0); speed.setScalar(0); body.spin = body.spinning = 0; body.at.copy(to.at); body.turn.copy(to.turn); return true; }
    return false;
  }
  // Small steps, so that a slow phone gets the same result.
  for (let left = Math.min(seconds, 0.05); left > 0; left -= 0.004) {
    const step = Math.min(left, 0.004);
    speed.x += (-off.x * 420 - speed.x * 26) * step;
    speed.z += (-off.z * 420 - speed.z * 26) * step;
    speed.y -= GRAVITY * step;
    off.addScaledVector(speed, step);
    // Tiles are heavy and hardly bounce.
    if (off.y < 0) { off.y = 0; speed.y = speed.y < -1.5 ? speed.y * -0.28 : 0; }
    body.spinning += (-body.spin * 420 - body.spinning * 26) * step;
    body.spin += body.spinning * step;
  }
  body.at.copy(to.at).add(off);
  body.turn.copy(to.turn).premultiply(knockedTurn.setFromAxisAngle(UP, body.spin)).multiply(knockedTurn.setFromAxisAngle(RIGHT, off.y * 0.35));
  return true;
}

/** Something dropped from a height, with what little bounce it has. */
export function dropped(seconds: number, from: number): { readonly high: number; readonly still: boolean } {
  let speed = 0, high = from, left = seconds, bounces = 0;
  while (left > 0) {
    // Time until it lands from here.
    const lands = (speed + Math.sqrt(speed * speed + 2 * GRAVITY * high)) / GRAVITY;
    if (left < lands) return { high: high + speed * left - (GRAVITY * left * left) / 2, still: false };
    left -= lands;
    speed = (GRAVITY * lands - speed) * 0.32;
    high = 0;
    if (++bounces > 3) return { high: 0, still: true };
  }
  return { high, still: false };
}
