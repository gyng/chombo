import { countKinds, isHonor, rankOf } from "../score/tiles";
import type { Tile, Wind } from "../score/tiles";
import type { RegionalId, RegionalWin, RulesetId } from "../rulesets";
import { firstTurnName, REGIONAL, RULESETS } from "../rulesets";
import type { Hand, Meld, MeldType, Situation } from "../score/types";

/** What the next tile tapped in the picker becomes. */
export type Target = "hand" | MeldType | "dora" | "ura";

/** A hand still being entered. */
export interface Draft {
  /** Sets in a full hand, besides the pair. */
  readonly sets: 4 | 5;
  readonly concealed: readonly Tile[];
  /** The winning tile is always last in `concealed`. Its position once chosen, so that tiles added later go before it, or null for whichever is added last. */
  readonly winning: number | null;
  readonly melds: readonly Meld[];
  readonly dora: readonly Tile[];
  readonly ura: readonly Tile[];
  readonly win: "tsumo" | "ron";
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  readonly riichi: "none" | "single" | "double";
  readonly ippatsu: boolean;
  readonly lastTile: boolean;
  readonly afterKan: boolean;
  readonly robbedKan: boolean;
  readonly firstTurn: boolean;
  readonly honba: number;
  readonly riichiSticks: number;
  // The rest is for other rulesets. See rulesets/shared.ts.
  readonly flowers: readonly number[];
  readonly animals: readonly number[];
  readonly lastOfKind: boolean;
  readonly repeats: number;
  readonly dealerDiscarded: boolean;
  /** What an American card says the hand is worth. */
  readonly cardValue: number;
  readonly jokerless: boolean;
}

export const EMPTY: Draft = {
  sets: 4,
  concealed: [], winning: null, melds: [], dora: [], ura: [],
  win: "ron", seatWind: 0, roundWind: 0, riichi: "none",
  ippatsu: false, lastTile: false, afterKan: false, robbedKan: false, firstTurn: false,
  honba: 0, riichiSticks: 0,
  flowers: [], animals: [], lastOfKind: false, repeats: 0, dealerDiscarded: false, cardValue: 25, jokerless: false,
};

/** Clear the hand but keep what carries over to the next one. */
export const nextHand = ({ sets, seatWind, roundWind }: Draft): Draft => ({
  ...EMPTY, sets, seatWind, roundWind,
});

/** Carry on under other rules, keeping the tiles if they can still be a hand. */
export function underRules(draft: Draft, id: RulesetId): Draft {
  const sets = id === "riichi" || id === "american" ? 4 : REGIONAL[id].sets;
  if (id === "riichi" || sets !== draft.sets) return { ...nextHand(draft), sets, ...(sets === draft.sets && keep(draft)) };
  const plain = (tiles: readonly Tile[]) => tiles.map((tile) => (tile.red ? { kind: tile.kind, red: false } : tile));
  const { concealed, melds, winning } = keep(draft);
  return {
    ...nextHand(draft), winning, flowers: draft.flowers, win: draft.win,
    concealed: plain(concealed), melds: melds.map((meld) => ({ ...meld, tiles: plain(meld.tiles) })),
  };
}
const keep = ({ concealed, melds, winning }: Draft) => ({ concealed, melds, winning });

export const handSize = (draft: Draft): number => draft.sets * 3 + 2 - draft.melds.length * 3;
export const winningIndex = (draft: Draft): number => draft.winning ?? draft.concealed.length - 1;

/** Put a tile somewhere else in the hand. In a full hand, whatever ends up last is the winning tile. */
export function moveTile(draft: Draft, from: number, to: number): Draft {
  const concealed = draft.concealed.filter((_, i) => i !== from);
  concealed.splice(to, 0, draft.concealed[from]!);
  const chosen = draft.winning !== null || concealed.length === handSize(draft);
  return { ...draft, concealed, winning: chosen ? concealed.length - 1 : null };
}
/** Say which tile won, which puts it last. */
export const chooseWinning = (draft: Draft, index: number): Draft =>
  ({ ...moveTile(draft, index, draft.concealed.length - 1), winning: draft.concealed.length - 1 });
/** Add this very tile to the hand: last, or before a winning tile that was already chosen. */
export function insertTile(draft: Draft, tile: Tile): Draft {
  if (draft.winning === null) return { ...draft, concealed: [...draft.concealed, tile] };
  const concealed = [...draft.concealed];
  concealed.splice(draft.winning, 0, tile);
  return { ...draft, concealed, winning: draft.winning + 1 };
}

/** The tiles that tapping `tile` would add for this target. Each is its own object, so one can be corrected alone. */
const tilesFor = (tile: Tile, target: Target): Tile[] => sameTiles(tile, target).map((one) => ({ ...one }));
function sameTiles(tile: Tile, target: Target): Tile[] {
  const plain = { kind: tile.kind, red: false };
  if (target === "chi") {
    return [tile, { kind: tile.kind + 1, red: false }, { kind: tile.kind + 2, red: false }];
  }
  if (target === "pon") return [tile, plain, plain];
  if (target === "openKan" || target === "closedKan") return [tile, plain, plain, plain];
  return [tile];
}

const isMeldType = (target: Target): target is MeldType =>
  target !== "hand" && target !== "dora" && target !== "ura";

export function canAdd(draft: Draft, tile: Tile, target: Target): boolean {
  if (target === "hand" && draft.concealed.length >= handSize(draft)) return false;
  if (isMeldType(target) && (draft.melds.length === draft.sets || draft.concealed.length > handSize(draft) - 3)) {
    return false;
  }
  if ((target === "dora" || target === "ura") && draft[target].length === 5) return false;
  if (target === "chi" && (isHonor(tile.kind) || rankOf(tile.kind) > 7)) return false;
  const used = [
    ...draft.concealed, ...draft.melds.flatMap((m) => m.tiles), ...draft.dora, ...draft.ura,
  ];
  const adding = tilesFor(tile, target);
  if (tile.red && used.some((other) => other.red && other.kind === tile.kind)) return false;
  return countKinds([...used, ...adding]).every((count) => count <= 4);
}

export function addTile(draft: Draft, tile: Tile, target: Target): Draft {
  if (!canAdd(draft, tile, target)) return draft;
  if (target === "hand") return insertTile(draft, { ...tile });
  if (isMeldType(target)) {
    return { ...draft, melds: [...draft.melds, { type: target, tiles: tilesFor(tile, target) }] };
  }
  return { ...draft, [target]: [...draft[target], { ...tile }] };
}

export function removeConcealed(draft: Draft, index: number): Draft {
  // Taking a wrong tile out of a full hand doesn't change which one won.
  const winning = draft.winning ?? (draft.concealed.length >= handSize(draft) ? draft.concealed.length - 1 : null);
  return {
    ...draft,
    concealed: draft.concealed.filter((_, i) => i !== index),
    winning: winning === null || winning === index ? null : winning > index ? winning - 1 : winning,
  };
}

/** What a called set turns into when it was never called: tiles of the hand. A kan cannot, as it would be a tile too many. */
export function takeBack(draft: Draft, meld: Meld): Draft {
  if (meld.tiles.length !== 3) return draft;
  // In a full hand whichever is last has won, and still has.
  const full = draft.concealed.length >= handSize(draft), winning = full ? winningIndex(draft) : draft.winning;
  return meld.tiles.reduce(insertTile, { ...draft, winning, melds: draft.melds.filter((other) => other !== meld) });
}

/** The called sets that this tile of the hand can be part of. The winning tile stays where it is. */
export function setsWith(draft: Draft, tile: Tile): readonly Meld[] {
  const full = draft.concealed.length >= handSize(draft), won = full ? draft.concealed[winningIndex(draft)] : undefined;
  if (tile === won || draft.melds.length === draft.sets) return [];
  const others = draft.concealed.filter((other) => other !== tile && other !== won);
  const same = [tile, ...others.filter(({ kind }) => kind === tile.kind)];
  const runs = [0, 1, 2].flatMap((place): Meld[] => {
    const lowest = tile.kind - place;
    if (isHonor(tile.kind) || rankOf(tile.kind) - place < 1 || rankOf(tile.kind) - place > 7) return [];
    const tiles = [0, 1, 2].map((i) => (i === place ? tile : others.find(({ kind }) => kind === lowest + i)));
    return tiles.every((one) => one !== undefined) ? [{ type: "chi", tiles }] : [];
  });
  return [
    ...runs,
    ...(same.length >= 3 ? [{ type: "pon", tiles: same.slice(0, 3) } as const] : []),
    ...(same.length === 4 ? [{ type: "openKan", tiles: same } as const, { type: "closedKan", tiles: same } as const] : []),
  ];
}

/** Take a set out of the hand and lay it down as called. */
export function layDown(draft: Draft, meld: Meld): Draft {
  const full = draft.concealed.length >= handSize(draft), won = full || draft.winning !== null ? draft.concealed[winningIndex(draft)] : undefined;
  const concealed = draft.concealed.filter((tile) => !meld.tiles.includes(tile));
  return { ...draft, concealed, melds: [...draft.melds, meld], winning: won && concealed.includes(won) ? concealed.indexOf(won) : null };
}

/** Discard a tile. The next one added is the draw, so it becomes the winning tile. */
export const throwTile = (draft: Draft, index: number): Draft => ({ ...removeConcealed(draft, index), winning: null });

/** Which circumstances are possible, so the form never offers a contradiction. */
export function possible(draft: Draft) {
  const { win } = draft;
  const closed = draft.melds.every((meld) => meld.type === "closedKan");
  const hasKan = draft.melds.some(({ type }) => type === "openKan" || type === "closedKan");
  const riichi = closed && draft.riichi !== "none";
  const afterKan = win === "tsumo" && hasKan;
  const usesAfterKan = afterKan && draft.afterKan;
  const robbedKan = win === "ron";
  return {
    riichi: closed,
    ura: riichi,
    ippatsu: riichi && !usesAfterKan,
    afterKan,
    robbedKan,
    lastTile: !usesAfterKan && !(robbedKan && draft.robbedKan),
    firstTurn: win === "tsumo" && draft.melds.length === 0 && !riichi && !draft.lastTile,
  };
}

export function toHand(draft: Draft): Hand | null {
  const winningTile = draft.concealed[winningIndex(draft)];
  if (winningTile === undefined || draft.concealed.length !== handSize(draft)) return null;
  return { concealed: draft.concealed, melds: draft.melds, winningTile };
}

/** Answers that are no longer possible are ignored, and return if they become possible again. */
export function toSituation(draft: Draft): Situation {
  const can = possible(draft);
  return {
    win: draft.win,
    seatWind: draft.seatWind,
    roundWind: draft.roundWind,
    ...(can.riichi && draft.riichi !== "none" && { riichi: draft.riichi }),
    ippatsu: can.ippatsu && draft.ippatsu,
    lastTile: can.lastTile && draft.lastTile,
    afterKan: can.afterKan && draft.afterKan,
    robbedKan: can.robbedKan && draft.robbedKan,
    firstTurn: can.firstTurn && draft.firstTurn,
    doraIndicators: draft.dora,
    uraIndicators: can.ura ? draft.ura : [],
    honba: draft.honba,
    riichiSticks: draft.riichiSticks,
  };
}

/** Like `possible`, for the other rulesets. */
export function possibleIn(id: RegionalId, draft: Draft) {
  const selfDrawn = draft.win === "tsumo";
  const kong = draft.melds.some(({ type }) => type === "openKan" || type === "closedKan");
  // Flowers and animals are replaced like kongs, but only a kong counts under Chinese rules.
  const replaced = kong || (id !== "china" && draft.flowers.length + draft.animals.length > 0);
  const robbedKan = !selfDrawn;
  return {
    lastTile: !(robbedKan && draft.robbedKan),
    afterKan: selfDrawn && replaced,
    robbedKan,
    lastOfKind: id === "china",
    firstTurn: draft.melds.length === 0 && !draft.lastTile && firstTurnName(id, selfDrawn, draft.seatWind) !== null,
  };
}

export function toWin(id: RegionalId, draft: Draft): RegionalWin | null {
  const hand = toHand(draft);
  if (!hand) return null;
  const can = possibleIn(id, draft);
  return {
    hand, selfDrawn: draft.win === "tsumo", seatWind: draft.seatWind, roundWind: draft.roundWind,
    lastTile: can.lastTile && draft.lastTile, afterKong: can.afterKan && draft.afterKan,
    robbedKong: can.robbedKan && draft.robbedKan, firstTurn: can.firstTurn && draft.firstTurn,
    lastOfKind: can.lastOfKind && draft.lastOfKind,
    flowers: draft.flowers, animals: REGIONAL[id].animals ? draft.animals : [],
    repeats: draft.repeats, dealerDiscarded: draft.dealerDiscarded,
  };
}

const KEY = "chombo.hand";

/** Keep the hand for when the page reloads, which phones do on a whim. Null forgets it. */
export function saveDraft(id: RulesetId, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(KEY, JSON.stringify({ id, draft }));
    else sessionStorage.removeItem(KEY);
  } catch { /* Private windows may refuse. The app works without it. */ }
}

/** The rules of the kept hand, which may have come from a link instead of being chosen. */
export function savedDraftRules(): RulesetId | null {
  try {
    const { id } = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { id: RulesetId };
    return RULESETS.some(([known]) => known === id) ? id : null;
  } catch { return null; }
}

export function savedDraft(id: RulesetId): Draft | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { id: RulesetId; draft: Draft } | null;
    // An older version may have saved something else.
    if (saved?.id !== id || Object.keys(EMPTY).some((key) => !(key in saved.draft))) return null;
    // It may also have had the winning tile somewhere else.
    return saved.draft.winning === null ? saved.draft : chooseWinning(saved.draft, saved.draft.winning);
  } catch { return null; }
}
