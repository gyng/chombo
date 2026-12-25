import { expect, it } from "vitest";

/** What each folder may use. The rules of play know nothing of screens, and nothing below the app knows of the app. */
const MAY_USE: Record<string, readonly string[]> = {
  i18n: [],
  score: [],
  rulesets: ["score"],
  game: ["score"],
  table: ["score", "game"],
  replay: ["score"],
  hand: ["score", "rulesets"],
  scan: ["i18n", "score", "replay", "hand"],
  ui: ["i18n"],
  sound: ["i18n", "score", "ui"],
  look: ["i18n", "score", "rulesets", "sound", "ui"],
  dragon: ["i18n", "look"],
  callout: ["i18n", "score", "rulesets", "game", "ui", "sound", "look", "dragon"],
  board: ["score", "game", "table", "look"],
  app: ["i18n", "score", "rulesets", "game", "table", "replay", "hand", "scan", "ui", "sound", "look", "dragon", "callout", "board"],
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
