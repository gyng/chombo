import { expect, it } from "vitest";

/** What each folder may use. The rules of play know nothing of screens, and nothing below the app knows of the app. */
const MAY_USE: Record<string, readonly string[]> = {
  score: [],
  rulesets: ["score"],
  game: ["score"],
  replay: ["score"],
  hand: ["score", "rulesets"],
  scan: ["score", "replay", "hand"],
  ui: [],
  sound: ["score", "ui"],
  look: ["score", "rulesets", "sound", "ui"],
  dragon: ["look"],
  callout: ["score", "rulesets", "game", "ui", "sound", "look", "dragon"],
  app: ["score", "rulesets", "game", "replay", "hand", "scan", "ui", "sound", "look", "dragon", "callout"],
};

const sources = import.meta.glob<string>(["./*/**/*.{ts,tsx,js}", "!./**/*.test.ts"], { query: "?raw", import: "default", eager: true });

it("keeps each folder to the ones below it", () => {
  const wrong: string[] = [];
  for (const [path, text] of Object.entries(sources)) {
    const from = path.split("/")[1]!;
    if (!(from in MAY_USE)) wrong.push(`${from} is not in the list`);
    for (const [, up, to] of text.matchAll(/(?:from |import\()"((?:\.\.\/)+)([\w-]+)/g)) {
      const outside = up!.length / 3 === path.split("/").length - 2;
      if (outside && to !== from && !MAY_USE[from]?.includes(to!)) wrong.push(`${path} uses ${to}`);
    }
  }
  expect(wrong).toEqual([]);
});
