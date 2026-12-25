import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { hasNames, lineName, plainName, yakuName, amount } from "./names";
import { YAKU } from "./words";

test("everything the other rulesets score for has a native name", () => {
  for (const rules of ["hongkong", "singapore", "taiwan", "china"] as const) {
    const code = readFileSync(`src/rulesets/${rules}.ts`, "utf8");
    // Names are written as add(when, value, "Name", …), as fans, or as { name: "Name" }.
    const names = rules === "china"
      ? [...code.matchAll(/^ {2}\w+: \["([^"]+)", \d+,/gm)].map((match) => match[1]!)
      : [...code.matchAll(/(?:, \d+, |name: |\? |: )"([A-Z][^"]+)"(?=, "| ?:|, why)/g)].map((match) => match[1]!);
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((name) => !hasNames(rules, name))).toEqual([]);
  }
});

test("the trimmed fonts have every character", () => {
  const have = readFileSync("src/ui/fonts/characters.txt", "utf8");
  const files = globSync("src/**/*.{ts,tsx,txt,json}").filter((file) => !/fonts|\.test\./.test(file));
  const used = new Set(files.flatMap((file) => [...readFileSync(file, "utf8")]).filter((letter) => letter > "\u017f"));
  // If this fails, run: python tools/make_fonts.py
  expect([...used].filter((letter) => !have.includes(letter))).toEqual([]);
});

test("both languages by default, and counts stay with the name", () => {
  expect(Object.keys(YAKU).filter((id) => !yakuName(id as keyof typeof YAKU).native)).toEqual([]);
  expect(plainName(yakuName("tanyao"))).toBe("断幺九 All simples");
  expect(plainName(lineName("hongkong", "Dragon pong ×2"))).toBe("三元牌 Dragon pong ×2");
  expect(plainName(lineName("american", "Jokerless"))).toBe("Jokerless");
  expect([amount(1, "points", "american"), amount(2, "han")]).toEqual(["1 point", "2 han"]);
});
