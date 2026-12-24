import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { YAKU } from "../app/words";
import letters from "./letters.json";
import { MANNERS, sampleShow, tierOf } from "./show";
import { VOICES } from "./sound";

test("4,000 is respectable, 8,000 is big, and it builds from there", () => {
  expect([1000, 2000, 3900, 5200, 7700, 8000, 12000, 16000, 24000, 32000].map((points) => tierOf(points, false)))
    .toEqual([0, 0, 1, 1, 2, 2, 3, 4, 5, 5]);
  expect(tierOf(32000, true)).toBe(6);
});

test("every voice has every line, and every word has its letters", () => {
  const yaku = Object.keys(YAKU).map((id) => (id === "tsumo" ? "menzenTsumo" : id));
  const lines = [...yaku, "ron", "tsumo", "dora", "ura", "red5", "mangan", "haneman", "baiman", "sanbaiman", "yakuman"];
  for (const [voice] of VOICES) {
    if (voice !== "off") expect(lines.filter((line) => !existsSync(`public/sounds/${voice}/${line}.mp3`))).toEqual([]);
  }
  const effects = Object.values(MANNERS).flatMap(({ opening, closing }) => [...(opening ? [opening] : []), ...closing.map(([effect]) => effect)]);
  for (const effect of [...effects, "sparkle", "roar"]) expect(existsSync(`public/sounds/${effect}.mp3`)).toBe(true);
  expect([..."ロンツモ満貫跳倍三役"].filter((letter) => !(letter in letters.letters))).toEqual([]);
});

test("a yakuman of all three dragons sends three dragons", () => {
  expect(sampleShow("inferno", true)).toMatchObject({ tier: 6, dragons: [expect.any(Number), expect.any(Number), expect.any(Number)] });
  expect(sampleShow("bowling", false)).toMatchObject({ tier: 2, cheer: "Strike!", dragons: undefined });
  expect(sampleShow("random", false).style).not.toBe("random");
});
