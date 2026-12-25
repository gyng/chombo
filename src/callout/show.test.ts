import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { YAKU } from "../look/words";
import { scoreHand } from "../score/score";
import { parseTile, parseTiles } from "../score/tiles";
import { MANNERS, SAMPLE_HANDS, sampleShow, SIZES, tierOf } from "./show";
import { VOICES } from "../sound/sound";

test("4,000 is respectable, 8,000 is big, and it builds from there", () => {
  expect([1000, 2000, 3900, 5200, 7700, 8000, 12000, 16000, 24000, 32000].map((points) => tierOf(points, false)))
    .toEqual([0, 0, 1, 1, 2, 2, 3, 4, 5, 5]);
  expect(tierOf(32000, true)).toBe(6);
});

test("every voice has every line, and every word has its letters", () => {
  const yaku = Object.keys(YAKU).map((id) => (id === "tsumo" ? "menzenTsumo" : id));
  const lines = [...yaku, "ron", "tsumo", "dora", "ura", "red5", "mangan", "haneman", "baiman", "sanbaiman", "yakuman", "doubleRon", "tripleRon", "ryuukyoku", "tenpai", "noten"];
  for (const [voice] of VOICES) {
    if (voice !== "off") expect(lines.filter((line) => !existsSync(`public/sounds/${voice}/${line}.mp3`))).toEqual([]);
  }
  const effects = Object.values(MANNERS).flatMap(({ opening, closing }) => [...(opening ? [opening] : []), ...closing.map(([effect]) => effect)]);
  for (const effect of [...effects, "sparkle", "roar"]) expect(existsSync(`public/sounds/${effect}.mp3`)).toBe(true);
  const fonts = Object.entries(import.meta.glob<{ letters: Record<string, string> }>("./letters/*.json", { eager: true }));
  expect(fonts.length).toBeGreaterThan(10);
  for (const [, { letters }] of fonts) expect([..."ロンツモ満貫跳倍三役胡自摸ダブトリ流局"].filter((letter) => !letters[letter])).toEqual([]);
});

test("the sample hands are worth what they say", () => {
  for (const [size] of SIZES) {
    const concealed = parseTiles(SAMPLE_HANDS[size]), show = sampleShow("neon", size);
    const dora = { small: [], big: ["7s"], huge: ["7s", "7s", "2p"], yakuman: [] }[size].map(parseTile);
    const score = scoreHand({ concealed, melds: [], winningTile: concealed.at(-1)! }, {
      win: "ron", seatWind: 1, roundWind: 0, riichi: "single", ippatsu: false, lastTile: false, afterKan: false, robbedKan: false, firstTurn: false,
      doraIndicators: dora.slice(0, 1), uraIndicators: dora.slice(1), honba: 0, riichiSticks: 0,
    });
    expect(score.ok && score.score.yakuman.length > 0).toBe(size === "yakuman");
    if (size === "yakuman" || size === "small") expect(score.ok && score.score.total).toBe(show.points);
  }
});

test("a yakuman of all three dragons sends three dragons", () => {
  expect(sampleShow("inferno", "yakuman")).toMatchObject({ tier: 6, dragons: [expect.any(Number), expect.any(Number), expect.any(Number)] });
  expect(sampleShow("bowling", "big")).toMatchObject({ tier: 2, cheer: "Strike!", dragons: undefined });
  expect(sampleShow("random", "big").style).not.toBe("random");
  expect(SIZES.map(([size]) => sampleShow("neon", size).tier)).toEqual([0, 2, 4, 6]);
});
