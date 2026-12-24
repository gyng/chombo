import { allTiles, best, dragonSets, flavorOf, isClosed, isDragonPair, isKong, isNineGates, isTriplet, isWindPair, tally, waysOf, windSets } from "./shared";
import type { Line, Way, Win } from "./shared";

/** How it was won, which even the limit hands are paid for. */
function luck(win: Win, closed: boolean): readonly Line[] {
  const { lines, add } = tally();
  if (win.afterKong) add(true, 2, "Win on a replacement tile", "Drew the tile that replaced a kong or flower. Includes the self-pick.");
  else add(win.selfDrawn, 1, "Self-pick", "Drew the winning tile yourself.");
  add(closed, 1, "Concealed hand", "Nothing called.");
  add(win.robbedKong, 1, "Robbing the kong", "Won on a tile being added to a pong.");
  add(win.lastTile, 1, "Last catch", "Won on the last tile of the wall, or the last discard.");
  return lines;
}

/** Own flowers, or a whole set of four instead. */
function flowerLines({ flowers, seatWind }: Win): readonly Line[] {
  const { lines, add } = tally();
  add(flowers.length === 0, 1, "No flowers", "Not one flower or season.");
  for (const [from, name] of [[0, "flower"], [4, "season"]] as const) {
    const own = flowers.filter((flower) => flower >= from && flower < from + 4);
    if (own.length === 4) add(true, 2, `All ${name}s`, `The whole set of ${name}s. Includes your own.`);
    else add(own.includes(from + seatWind), 1, `Own ${name}`, `The ${name} of your own wind.`);
  }
  return lines;
}

function linesFor(win: Win, { shape, sets, pair }: Way): readonly Line[] {
  const { hand, seatWind, roundWind } = win;
  const flavor = flavorOf(allTiles(hand));
  const triplets = sets.filter(isTriplet), winds = windSets(sets), dragons = dragonSets(sets);
  const closed = isClosed(hand);
  const pongs = shape === "standard" && triplets.length === 4;

  // Only the best limit hand counts, with nothing for winds, dragons or flowers.
  // An ordinary reading of the same tiles can still be worth more.
  const alone = pongs && triplets.every(({ open }) => !open);
  const limits = tally();
  limits.add(shape === "thirteenOrphans", 13, "Thirteen orphans", "One of every one, nine and honor, plus a pair.");
  limits.add(winds.length === 4, 13, "Great winds", "Pongs of all four winds.");
  limits.add(triplets.filter(isKong).length === 4, 13, "All kongs", "Four kongs.");
  limits.add(alone, 10, "All concealed pongs", "Four pongs made without another player's tile.");
  limits.add(isNineGates(hand), 10, "Nine gates", "1112345678999 in one suit, plus any tile of it.");
  limits.add(flavor.allHonors, 10, "All honors", "Only winds and dragons.");
  limits.add(flavor.allTerminals, 10, "All terminals", "Only ones and nines.");
  const limit = limits.lines[0];
  const alwaysClosed = shape !== "standard" || alone || isNineGates(hand);
  const asLimit = limit ? [limit, ...luck(win, closed && !alwaysClosed)] : [];

  const { lines, add } = tally();
  add(shape === "sevenPairs", 4, "Seven pairs", "Seven pairs.");
  add(shape === "standard" && triplets.length === 0, 1, "Common hand", "Four chows and a pair.");
  add(pongs, 3, "All in triplets", "Four pongs or kongs.");
  add(flavor.oneSuit, 7, "All one suit", "One suit and nothing else.");
  const smallWinds = winds.length === 3 && isWindPair(pair);
  add(smallWinds, 6, "Small winds", "Three wind pongs and a pair of the fourth. Includes mixed one suit.");
  add(flavor.halfSuit && !smallWinds, 3, "Mixed one suit", "One suit plus honors.");
  add(flavor.terminalsAndHonors, 1, "Mixed orphans", "Only ones, nines and honors.");
  if (dragons.length === 3) add(true, 8, "Big three dragons", "Pongs of all three dragons.");
  else if (dragons.length === 2 && isDragonPair(pair)) add(true, 5, "Small dragons", "Two dragon pongs and a pair of the third.");
  else add(dragons.length, 1, "Dragon pong", "A pong of dragons.");
  add(winds.some(({ kind }) => kind === 27 + seatWind), 1, "Seat wind", "A pong of your own wind.");
  add(winds.some(({ kind }) => kind === 27 + roundWind), 1, "Prevailing wind", "A pong of the round's wind.");
  return best([asLimit, [...lines, ...flowerLines(win), ...luck(win, closed && shape === "standard")]]);
}

export function scoreHongKong(win: Win): readonly Line[] | null {
  const ways = waysOf(win.hand, win.selfDrawn);
  if (ways.length === 0) return null;
  if (win.firstTurn) {
    return [win.selfDrawn
      ? { name: "Heavenly hand", why: "The dealer's starting hand was already complete.", value: 13 }
      : { name: "Earthly hand", why: "Won on the dealer's first discard.", value: 13 }];
  }
  return best(ways.map((way) => linesFor(win, way)));
}

/** What a hand is worth from a discard. Half spicy doubles only every second faan after four. */
export function hongKongPoints(faan: number, fullSpicy: boolean): number {
  if (fullSpicy || faan <= 4) return 2 ** faan;
  const doubles = Math.floor(faan / 2) + 2;
  return faan % 2 === 0 ? 2 ** doubles : 1.5 * 2 ** doubles;
}

