import { allTiles, best, dragonSets, flavorOf, isDragonPair, isTriplet, isWindPair, tally, waitsOf, waysOf, windSets } from "./shared";
import type { Line, Way, Win } from "./shared";

// Follows the list at singaporemahjong.com. Tables differ, so the limit and minimum can be changed.

function bonusLines({ flowers, animals, seatWind }: Win): readonly Line[] {
  const { lines, add } = tally();
  if (flowers.length === 8) add(true, 12, "Eight flowers", "Every flower and season.");
  else {
    for (const [from, name] of [[0, "flower"], [4, "season"]] as const) {
      add(flowers.includes(from + seatWind), 1, `Own ${name}`, `The ${name} of your own wind.`);
      add(flowers.filter((flower) => flower >= from && flower < from + 4).length === 4, 1, `Full set of ${name}s`, `One extra for all four ${name}s.`);
    }
  }
  add(animals.length, 1, "Animals", "One for each animal.");
  add(animals.length === 4, 1, "Full set of animals", "One extra for all four.");
  return lines;
}

function linesFor(win: Win, { shape, sets, pair }: Way, open: boolean): readonly Line[] {
  const { hand, seatWind, roundWind, flowers, animals } = win;
  const { lines, add } = tally();
  const flavor = flavorOf(allTiles(hand));
  const triplets = sets.filter(isTriplet), winds = windSets(sets), dragons = dragonSets(sets);
  add(shape === "thirteenOrphans", 8, "Thirteen wonders", "One of every one, nine and honor, plus a pair.");
  if (shape === "standard") {
    const plainPair = !isDragonPair(pair) && pair !== 27 + seatWind && pair !== 27 + roundWind;
    if (triplets.length === 0 && plainPair && open) {
      if (flowers.length + animals.length === 0) add(true, 4, "Ping hu", "All chows and a pair of no value, with no flowers or animals.");
      else add(true, 1, "All chows", "Ping hu, but holding a flower or an animal.");
    }
    add(triplets.length === 4 && !flavor.allTerminals, 2, "All pongs", "Four pongs or kongs.");
    add(flavor.allTerminals, 9, "All terminals", "Only ones and nines.");
    add(flavor.terminalsAndHonors && !flavor.allTerminals && !flavor.allHonors, 2, "Half terminals", "Only ones, nines and honors.");
    add(flavor.halfSuit, 2, "Half color", "One suit plus honors.");
    add(flavor.oneSuit || flavor.allHonors, 4, "Full color", "One suit and nothing else, or only honors.");
    if (dragons.length === 3) add(true, 7, "Big three dragons", "Pongs of all three dragons.");
    else {
      add(dragons.length, 1, "Dragon pong", "A pong of dragons.");
      add(dragons.length === 2 && isDragonPair(pair), 1, "Small three dragons", "One extra for a pair of the third dragon.");
    }
    if (winds.length === 4) add(true, 12, "Big four winds", "Pongs of all four winds.");
    else if (winds.length === 3 && isWindPair(pair)) add(true, 4, "Small four winds", "Three wind pongs and a pair of the fourth.");
    else {
      add(winds.some(({ kind }) => kind === 27 + seatWind), 1, "Seat wind", "A pong of your own wind.");
      add(winds.some(({ kind }) => kind === 27 + roundWind), 1, "Prevailing wind", "A pong of the round's wind.");
    }
  }
  add(win.afterKong, 1, "Replacement tile", "Won on the tile that replaced a kong, flower or animal.");
  add(win.lastTile, 1, "Last tile", "Won on the last tile of the game.");
  add(win.robbedKong, 1, "Robbing the kong", "Won on a tile being added to a pong.");
  return [...lines, ...bonusLines(win)];
}

export function scoreSingapore(win: Win): readonly Line[] | null {
  // Seven pairs is not a hand here.
  const complete = (hand: Win["hand"]) => waysOf(hand, true).some(({ shape }) => shape !== "sevenPairs");
  if (!complete(win.hand)) return null;
  const ways = waysOf(win.hand, win.selfDrawn).filter(({ shape }) => shape !== "sevenPairs");
  // From a discard, ping hu needs more than one tile that would have won.
  const open = win.selfDrawn || waitsOf(win.hand, complete).length > 1;
  return best(ways.map((way) => linesFor(win, way, open)));
}
