import { Quaternion, Vector3 } from "three";
import { expect, it } from "vitest";
import { dropped, knock, lying, move, slammed, thrown } from "./motion";
import { SLAMS, slamTime } from "./slams";
import type { Hit } from "./motion";

const rest = (x: number, y: number, z: number) => ({ at: new Vector3(x, y, z), turn: new Quaternion() });

it("throws a tile so that it stops exactly where it belongs, at any frame rate", () => {
  for (const gap of [8, 16, 33, 70]) for (const hard of [false, true]) {
    const body = thrown(0, rest(2, 1, 9), rest(-1, 0.36, 4), 0, hard), hits: Hit[] = [];
    let now = 0, lowest = 9;
    while (move(body, now, gap / 1000, (hit) => hits.push(hit)) && now < 3000) { lowest = Math.min(lowest, body.at.y); now += gap; }
    expect(body.at.distanceTo(new Vector3(-1, 0.36, 4))).toBe(0);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.hard).toBe(hard);
    // Never through the table, and over before the next player moves.
    expect(lowest).toBeGreaterThan(0.35);
    expect(now).toBeLessThan(1200);
  }
});

it("knocks neighbours, who come back to where they were", () => {
  const near = lying(0, rest(1, 0.36, 0)), away = lying(0, rest(4, 0.36, 0)), one = lying(0, rest(0, 0.36, 0));
  knock([one, near, away], { at: one.at, force: 0.6, hard: false }, one);
  move(near, 16, 0.016, () => {});
  expect(near.at.x).toBeGreaterThan(1);
  expect(move(away, 16, 0.016, () => {})).toBe(false);
  let now = 16;
  while (move(near, now, 0.016, () => {}) && now < 3000) now += 16;
  expect(near.at.x).toBe(1);
  expect(now).toBeLessThan(1200);
});

it("drops a stick that soon lies still", () => {
  expect(dropped(0, 5).high).toBe(5);
  expect(dropped(1.2, 5)).toEqual({ high: 0, still: true });
});

it("slams a called set into the corner: together first, then down where it belongs, heard once", () => {
  for (const [name, how] of Object.entries(SLAMS)) for (const gap of [8, 16, 33, 70]) for (const leads of [true, false]) {
    const to = rest(8, 0.36, 9), body = slammed(0, rest(-1, 0.36, 4), rest(2, 3.4, 6), to, 0, how, leads), hits: number[] = [];
    let now = 0, lowest = 9, largest = 0;
    while (move(body, now, gap / 1000, () => hits.push(now)) && now < 3000) { lowest = Math.min(lowest, body.at.y); largest = Math.max(largest, body.size); now += gap; }
    expect([name, body.at.distanceTo(to.at), body.size, hits.length]).toEqual([name, 0, 1, 1]);
    expect(hits[0]! - slamTime(how) * 1000).toBeLessThan(gap + 1);
    expect(lowest).toBeGreaterThan(0.35);
    expect(largest).toBeGreaterThan(1.3);
    // Over before the next player moves.
    expect(now).toBeLessThan(1000);
  }
});
