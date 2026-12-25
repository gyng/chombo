import { expect, it } from "vitest";
import { fill, t } from "./i18n";
import type { Catalog } from "./i18n";

it("shows English when there is nothing better", () => {
  expect(t("Score a hand")).toBe("Score a hand");
  expect(t("{count} games", { count: 3, one: "{count} game" })).toBe("3 games");
  expect(t("{count} games", { count: 1, one: "{count} game" })).toBe("1 game");
});

it("picks the plural the language needs", () => {
  const games = { one: "{count} gra", few: "{count} gry", many: "{count} gier", other: "{count} gry" };
  expect([1, 3, 5].map((count) => fill(games, { count }, "pl"))).toEqual(["1 gra", "3 gry", "5 gier"]);
  expect(fill("{who}さん、{who}", { who: "A" }, "ja")).toBe("Aさん、A");
});

const holes = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
it("keeps every value in every translation", () => {
  const wrong = Object.entries(import.meta.glob<Catalog>("./*.json", { import: "default", eager: true })).flatMap(([file, texts]) =>
    Object.entries(texts).flatMap(([english, message]) => (typeof message === "string" ? [message] : Object.values(message))
      .filter((text) => text !== "" && holes(text).join() !== holes(english).join()).map((text) => `${file}: ${text}`)));
  expect(wrong).toEqual([]);
});
