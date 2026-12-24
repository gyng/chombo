// Score random hands with hk-mahjong, an unrelated implementation, to test ours against.
//   npm pack hk-mahjong && tar xf hk-mahjong-*.tgz && node tools/make_hongkong_fixtures.cjs package > src/rulesets/hongkong-hands.json
const { Tile, Meld, WinningHand, Hand, FaanCalculator } = require(require("node:path").resolve(process.argv[2]));

let seed = 8;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(random() * list.length)];
const WINDS = ["east", "south", "west", "north"];
const EXTRA = ["plum", "lily", "chrysanthemum", "bamboo", "spring", "summer", "autumn", "winter"];
// Theirs run red, green, white.
const tileOf = (kind) => new Tile(kind >= 31 ? { suit: "honor", value: [7, 6, 5][kind - 31] }
  : kind >= 27 ? { suit: "honor", value: kind - 26 } : { suit: ["character", "dot", "bamboo"][Math.floor(kind / 9)], value: (kind % 9) + 1 });
const tilesOf = ([type, kind]) => type === "chi" ? [kind, kind + 1, kind + 2] : Array(type === "pon" ? 3 : 4).fill(kind);

const cases = [];
while (cases.length < 3000) {
  const suits = pick([[0, 1, 2], [0, 1], [Math.floor(random() * 3)]]), honors = pick([0, 0.3, 0.8]), runs = pick([1, 0.6, 0.1]);
  const ends = random() < 0.15;
  const single = () => random() < honors ? 27 + Math.floor(random() * 7) : pick(suits) * 9 + (ends ? pick([0, 8]) : Math.floor(random() * 9));
  const sets = Array.from({ length: 4 }, () => random() < runs ? ["chi", pick(suits) * 9 + Math.floor(random() * 7)] : [pick(["pon", "pon", "pon", "openKan", "closedKan"]), single()]);
  const pair = single(), share = pick([0, 0.4, 1]);
  const melds = [], loose = [pair, pair];
  for (const set of sets) if (set[0].endsWith("Kan") || random() < share) melds.push(set); else loose.push(...tilesOf(set));
  const counts = Array(34).fill(0);
  for (const kind of [...loose, ...melds.flatMap(tilesOf)]) counts[kind]++;
  if (Math.max(...counts) > 4) continue;
  const drawn = random() < 0.4, kong = drawn && random() < 0.15, last = !kong && random() < 0.1, robbed = !drawn && !last && random() < 0.1;
  const seat = Math.floor(random() * 4), round = Math.floor(random() * 4);
  const flowers = EXTRA.map((_, i) => i).filter(() => random() < pick([0, 0.3, 0.7]));
  // Seven flowers or more win by themselves there, which is a different rule.
  if (flowers.length > 6) continue;
  const config = {
    selfPick: drawn, winByKong: kong, winByLastCatch: last, robbingKong: robbed, seatWind: WINDS[seat], roundWind: WINDS[round],
    fullyConcealedHand: melds.every(([type]) => type === "closedKan"), enableBonusFaanDueToZeroExtraTile: true,
    extraTiles: Object.fromEntries(EXTRA.map((name, i) => [name, flowers.includes(i)])),
  };
  const called = melds.map((set) => new Meld(tilesOf(set).map(tileOf)));
  const ways = called.length === 4 ? [new WinningHand([...called, new Meld(loose.map(tileOf))])]
    : new Hand({ tiles: loose.map(tileOf), melds: called }).findAllWinningPermutations();
  const values = ways.map((way) => FaanCalculator.calculate(way, config)).map(({ value, details }) => value === "∞" ? details[0].name : value);
  const limit = values.find((value) => typeof value === "string");
  cases.push({ melds, tiles: loose.sort((a, b) => a - b), winning: pick(loose), drawn, kong, last, robbed, seat, round, flowers, expected: limit ?? Math.max(...values) });
}
console.log(JSON.stringify(cases));
