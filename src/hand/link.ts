import { parseTiles, tileName } from "../score/tiles";
import type { Tile, Wind } from "../score/tiles";
import { REGIONAL, RULESETS, savedSettings } from "../rulesets";
import type { RulesetId, Settings } from "../rulesets";
import type { MeldType } from "../score/types";
import { canAdd, EMPTY, handSize, insertTile, possible, possibleIn, toHand, underRules } from "./draft";
import type { Draft } from "./draft";

/*
 * A hand as an address, short enough to send and plain enough to write by hand:
 *   ?hand=234567m345p8s8s&call=p777z&dora=1m&by=tsumo&seat=s&riichi=1&with=ippatsu
 * The last tile of `hand` is the winning one. docs/links.md lists the rest.
 * A link can come from anybody, so whatever makes no sense is refused or left out.
 */
const CALLS: readonly (readonly [MeldType, string])[] = [["chi", "c"], ["pon", "p"], ["openKan", "k"], ["closedKan", "a"]];
const WINDS = "eswn";
const WITH = ["ippatsu", "lastTile", "afterKan", "robbedKan", "firstTurn", "lastOfKind", "dealerDiscarded"] as const;
const COUNTS = ["honba", "riichiSticks", "repeats"] as const;

const written = (tiles: readonly Tile[]) => tiles.map(tileName).join("").replace(/(\d)([mpsz])(?=\d\2)/g, "$1");

export interface Shared {
  readonly rules: RulesetId;
  readonly draft: Draft;
  /** How those rules were set where the hand was scored, so that it is worth the same here. */
  readonly settings: Settings;
}

/** What goes after the ? to open this hand. Null if it isn't a whole one. American hands are typed as points, so they have none. */
export function linkTo({ rules, draft, settings }: Shared): string | null {
  if (rules === "american" || !toHand(draft)) return null;
  const parts: [string, string][] = [["hand", written(draft.concealed)]];
  const add = (key: string, value: string | number) => { if (value) parts.push([key, String(value)]); };
  if (rules !== "riichi") add("rules", rules);
  add("call", draft.melds.map(({ type, tiles }) => CALLS.find(([id]) => id === type)![1] + written(tiles)).join("."));
  const can = rules === "riichi" ? possible(draft) : possibleIn(rules, draft);
  if (rules === "riichi") {
    add("dora", written(draft.dora));
    if ("ura" in can && can.ura) add("ura", written(draft.ura));
    if ("riichi" in can && can.riichi) add("riichi", ["none", "single", "double"].indexOf(draft.riichi));
  } else {
    add("flowers", draft.flowers.join("."));
    if (REGIONAL[rules].animals) add("animals", draft.animals.join("."));
    for (const { key } of REGIONAL[rules].settings) if (settings[key] !== undefined) parts.push([`set.${key}`, String(settings[key])]);
  }
  if (draft.win === "tsumo") add("by", "tsumo");
  add("seat", draft.seatWind && WINDS[draft.seatWind]!);
  add("round", draft.roundWind && WINDS[draft.roundWind]!);
  // Only what counts now. An answer can be left over from before the hand changed.
  add("with", WITH.filter((key) => draft[key] && (!(key in can) || (can as Record<string, unknown>)[key])).join("."));
  for (const key of COUNTS) add(key, draft[key]);
  return parts.map(([key, value]) => `${key}=${value}`).join("&");
}

/** The hand in an address. Null if there is none, or it could not be a hand. */
export function handIn(search: string): Shared | null {
  const read = new URLSearchParams(search);
  const text = read.get("hand");
  if (text === null) return null;
  const list = (key: string) => (read.get(key) ?? "").split(".").filter(Boolean);
  const whole = (key: string, most: number) => {
    const value = Number(read.get(key) ?? 0);
    return Number.isInteger(value) && value >= 0 && value <= most ? value : 0;
  };
  const wind = (key: string) => Math.max(0, WINDS.indexOf((read.get(key) ?? "e").charAt(0) || "e")) as Wind;
  const rules = RULESETS.find(([id]) => id === (read.get("rules") ?? "riichi"))?.[0];
  if (rules === undefined || rules === "american") return null;
  try {
    let draft = underRules(EMPTY, rules);
    for (const call of list("call")) {
      const type = CALLS.find(([, letter]) => letter === call[0])?.[0], tiles = parseTiles(call.slice(1));
      if (!type || !isSet(type, tiles) || draft.melds.length === draft.sets) return null;
      draft = { ...draft, melds: [...draft.melds, { type, tiles }] };
    }
    const concealed = parseTiles(text);
    if (concealed.length !== handSize(draft)) return null;
    for (const tile of concealed) draft = insertTile(draft, tile);
    draft = { ...draft, winning: concealed.length - 1 };
    if (rules === "riichi") {
      for (const key of ["dora", "ura"] as const) for (const tile of parseTiles(read.get(key) ?? "")) {
        if (!canAdd(draft, tile, key)) return null;
        draft = { ...draft, [key]: [...draft[key], tile] };
      }
    }
    if (!fits(draft, rules === "riichi")) return null;
    const some = (key: string, last: number) => [...new Set(list(key).map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= last);
    const extras = list("with");
    draft = {
      ...draft, win: read.get("by") === "tsumo" ? "tsumo" : "ron", seatWind: wind("seat"), roundWind: wind("round"),
      ...Object.fromEntries(WITH.map((key) => [key, extras.includes(key)])),
      ...Object.fromEntries(COUNTS.map((key) => [key, whole(key, 99)])),
      ...(rules === "riichi" ? { riichi: (["none", "single", "double"] as const)[whole("riichi", 2)]! }
        : { flowers: some("flowers", 7), animals: REGIONAL[rules].animals ? some("animals", 3) : [] }),
    };
    if (rules === "riichi") return { rules, draft, settings: {} };
    const settings = { ...savedSettings(rules) };
    for (const { key, from, to } of REGIONAL[rules].settings) {
      const value = read.get(`set.${key}`);
      if (value !== null && Number.isInteger(Number(value)) && Number(value) >= from && Number(value) <= to) settings[key] = Number(value);
    }
    return { rules, draft, settings };
  } catch { return null; }
}

function isSet(type: MeldType, tiles: readonly Tile[]): boolean {
  const kinds = tiles.map(({ kind }) => kind).sort((a, b) => a - b), [first] = kinds;
  if (first === undefined || kinds.length !== (type === "openKan" || type === "closedKan" ? 4 : 3)) return false;
  return type === "chi" ? first < 27 && first % 9 <= 6 && kinds.every((kind, i) => kind === first + i) : kinds.every((kind) => kind === first);
}
/** No more of any tile than there are in a set. */
function fits(draft: Draft, reds: boolean): boolean {
  const all = [...draft.concealed, ...draft.melds.flatMap(({ tiles }) => tiles), ...draft.dora, ...draft.ura];
  const count = new Map<string, number>();
  for (const { kind, red } of all) {
    if (red && !reds) return false;
    for (const key of red ? [`${kind}`, `${kind} red`] : [`${kind}`]) count.set(key, (count.get(key) ?? 0) + 1);
  }
  return [...count].every(([key, n]) => n <= (key.endsWith("red") ? 1 : 4));
}
