import { allTiles, best, dragonSets, flavorOf, isClosed, isDragonPair, isTriplet, isWindPair, tally, waitsOf, waysOf, windSets } from "./shared";
import type { Line, Way, Win } from "./shared";

// The usual sixteen-tile table. Where tables differ, a big hand includes the smaller ones inside it.

function linesFor(win: Win, { sets, pair, wait }: Way, onlyWait: boolean): readonly Line[] {
  const { hand, selfDrawn, seatWind, roundWind, flowers } = win;
  const { lines, add } = tally();
  const flavor = flavorOf(allTiles(hand));
  const triplets = sets.filter(isTriplet), winds = windSets(sets), dragons = dragonSets(sets);
  const allCalled = hand.melds.length === 5 && hand.melds.every(({ type }) => type !== "closedKan");

  if (win.firstTurn) {
    const [name, why] = !selfDrawn ? ["Human hand", "Won on a discard in the first round, before any calls."]
      : seatWind === 0 ? ["Heavenly hand", "The dealer's starting hand was already complete."]
      : ["Earthly hand", "Won on your first draw, before any calls."];
    add(true, 16, name!, why!);
  } else {
    const closed = isClosed(hand);
    if (closed && selfDrawn) add(true, 3, "Concealed self-draw", "Nothing called, and you drew the winning tile.");
    else {
      add(closed, 1, "Concealed hand", "Nothing called.");
      add(selfDrawn, 1, "Self-draw", "Drew the winning tile yourself.");
    }
  }
  if (allCalled) {
    if (selfDrawn) add(true, 1, "Half begged", "Every set called, and you drew the pair.");
    else add(true, 2, "All begged", "Every set called, and the pair won from a discard.");
  } else {
    add(onlyWait && wait !== "shanpon", 1, "Single wait", "Only one tile would have won.");
  }
  add(win.robbedKong, 1, "Robbing the kong", "Won on a tile being added to a pong.");
  add(win.afterKong, 1, "Replacement tile", "Won on the tile that replaced a kong or flower.");
  add(win.lastTile, 1, selfDrawn ? "Last draw" : "Last discard", "Won on the last tile of the hand.");

  const pinghu = triplets.length === 0 && !flavor.honors && flowers.length === 0 && !selfDrawn && wait === "ryanmen" && !onlyWait;
  add(pinghu, 2, "Ping hu", "All chows from a discard, open at both ends, with no honors or flowers.");
  const alone = triplets.filter(({ open }) => !open).length;
  if (alone === 5) add(true, 8, "Five concealed pongs", "Five pongs made without another player's tile.");
  else if (alone === 4) add(true, 5, "Four concealed pongs", "Four pongs made without another player's tile.");
  else add(alone === 3, 2, "Three concealed pongs", "Three pongs made without another player's tile.");
  add(triplets.length === 5 && !flavor.allHonors, 4, "All pongs", "Five pongs or kongs.");
  add(flavor.halfSuit, 4, "Mixed one suit", "One suit plus honors.");
  add(flavor.oneSuit, 8, "Pure one suit", "One suit and nothing else.");
  add(flavor.allHonors, 8, "All honors", "Only winds and dragons.");

  if (dragons.length === 3) add(true, 8, "Big three dragons", "Pongs of all three dragons.");
  else if (dragons.length === 2 && isDragonPair(pair)) add(true, 4, "Small three dragons", "Two dragon pongs and a pair of the third.");
  else add(dragons.length, 1, "Dragon pong", "A pong of dragons.");
  if (winds.length === 4) add(true, 16, "Big four winds", "Pongs of all four winds.");
  else if (winds.length === 3 && isWindPair(pair)) add(true, 8, "Small four winds", "Three wind pongs and a pair of the fourth.");
  else {
    add(winds.some(({ kind }) => kind === 27 + seatWind), 1, "Seat wind", "A pong of your own wind.");
    add(winds.some(({ kind }) => kind === 27 + roundWind), 1, "Round wind", "A pong of the round's wind.");
  }

  if (flowers.length === 8) add(true, 8, "Eight flowers", "Every flower and season.");
  else {
    for (const [from, name] of [[0, "flower"], [4, "season"]] as const) {
      const own = flowers.filter((flower) => flower >= from && flower < from + 4);
      if (own.length === 4) add(true, 2, `Full set of ${name}s`, `All four ${name}s. Includes your own.`);
      else add(own.includes(from + seatWind), 1, `Own ${name}`, `The ${name} of your own wind.`);
    }
  }
  return lines;
}

export function scoreTaiwan(win: Win): readonly Line[] | null {
  const ways = waysOf(win.hand, win.selfDrawn);
  if (ways.length === 0) return null;
  const onlyWait = waitsOf(win.hand).length === 1;
  return best(ways.map((way) => linesFor(win, way, onlyWait)));
}
