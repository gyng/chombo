import { t } from "../i18n/i18n";
import { Picker } from "./Picker";
import { flushSync } from "react-dom";
import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { rankDiscards } from "../score/discard";
import { scoreHand } from "../score/score";
import { parseTiles, rankOf, tileName } from "../score/tiles";
import type { Tile, Wind } from "../score/tiles";
import type { Hand, MeldType, Score } from "../score/types";
import type { FoundTile } from "../scan/recognize";
import { Button, Choice, IconAction, Menu, MenuAt, Muted, OutLink, Pick, Row, Sheet, Stepper, Switch, Title } from "../ui";
import { REGIONAL, savedRuleset, savedSettings, saveRuleset, saveSettings, scoreAmerican, scoreRegional } from "../rulesets";
import type { Outcome, RulesetId, Settings } from "../rulesets";
import { planOutcome, planShow } from "../callout/show";
import { say, sound, unlockSound } from "../sound/sound";
import {
  addTile, canAdd, EMPTY, handSize, nextHand, possible, removeConcealed, saveDraft, savedDraft, savedDraftRules, throwTile, toHand,
  chooseWinning, insertTile, layDown, moveTile, setsWith, takeBack, toSituation, toWin, underRules, winningIndex,
} from "../hand/draft";
import type { Draft, Target } from "../hand/draft";
import { handIn, linkTo } from "../hand/link";
import type { ReferenceTab } from "./Reference";
import type { ScanTarget } from "../scan/scan";
import type { Deal } from "../scan/guide";
import type { Shot } from "./Camera";
import { ReplayView } from "./ReplayView";
import type { Replay } from "../replay/replay";
import { allTiles, correct, doubtsIn, overused } from "./checks";
import { PhotoButton, PhotoView, placesIn } from "./Photo";
import { leveller } from "../scan/arrange";
import { Examples, hideExamples, wantsExamples } from "./Examples";
import { Crop, Swap } from "./Swap";
import type { Source } from "./Swap";
import type { Photo } from "./Photo";
import { newGame, PLAYERS, recordAbort, recordDraw, recordWin, recordWins, drawPayments, turnsAfter, seatWind } from "../game/game";
import type { Game, Player } from "../game/game";
import { Scoreboard } from "./Scoreboard";
import type { Asking } from "./Scoreboard";
import { Worth } from "./Worth";
import type { Counted } from "./Worth";
import { scoreCounted } from "../score/points";
import { namesNow, usePast } from "./players";
import { useGame } from "./useGame";
import { BUSY_KEY, usePlace } from "./usePlace";
import { shownOf, useEndings } from "./useEndings";
import { Endings, loadCallout } from "./Endings";
import { AmericanForm, RegionalForm } from "./Regional";
import { Answer, Breakdown, OutcomeAnswer, OutcomeBreakdown } from "./Result";
import type { Mode } from "./Result";
import s from "./app.module.css";
import board from "./board.module.css";
import { keyOf, LooseTile, spokenName } from "../look/TileFace";
import { chime, clack, dealt, lifted, pickedUp, stamped, swept, thrown, turned } from "../look/feel";
import { warm, warmIfKept } from "../scan/reader";
import { askToInstall, NOTES, openedFor, putOff, sharedPhoto, updateNow, useAwake, useInstall } from "./install";
import { RULESET_NAMES, meldName, plainName, useLook, windName, yakuName } from "../look/names";
import type { Look } from "../look/names";
import { Wordmark } from "../ui/Wordmark";
import { savedDragon, saveDragon } from "../dragon/dragon";
import type { DragonStyle } from "../dragon/dragon";
import { Home } from "./Home";
import type { HomeStart, HomeTab } from "./Home";
import { Discards } from "./Discards";
import { LanguagePick } from "./LanguagePick";
import { isPlaying } from "./playing";
import { Opening } from "./Opening";
import { Mute } from "../sound/Mute";
import { TenpaiHandsSheet } from "./TenpaiHands";
import type { TenpaiHands } from "./TenpaiHands";
import { Entry } from "./Entry";
import { HandRow } from "./HandRow";
import { WINDS } from "../look/words";

const PICKER = ["1234056789m", "1234056789p", "1234056789s", "1234567z"].map(parseTiles);


const HomeIcon = () => (
  <svg viewBox="0 0 12 12" width="18" height="18" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true"><path d="M5 1h2v1h1v1h1v1h1v1h1v1h-1v5H7V8H5v3H2V6H1V5h1V4h1V3h1V2h1z" /></svg>
);

/** Browsers only allow this on a secure page. Without it, the phone's own camera is used. */
const canShowCamera = () => navigator.mediaDevices?.getUserMedia !== undefined;

type Photos = Partial<Record<ScanTarget, Photo>>;

const FLAGS = ["ippatsu", "lastTile", "afterKan", "robbedKan", "firstTurn"] as const;

// Names depend on a setting. Taking it here, though unused, is how React Compiler knows to look them up again.
const windsIn = (_: Look) => [0, 1, 2, 3].map((wind) => [String(wind), windName(wind)] as const);
const setName = (type: MeldType, rules: RulesetId, _: Look) => plainName(meldName(type, rules));
const flagName = (flag: (typeof FLAGS)[number], { win, seatWind }: Draft, _: Look): string => plainName(yakuName(({
  ippatsu: "ippatsu",
  lastTile: win === "tsumo" ? "haitei" : "houtei",
  afterKan: "rinshan",
  robbedKan: "chankan",
  firstTurn: seatWind === 0 ? "tenhou" : "chiihou",
} as const)[flag]));

interface Earlier {
  readonly winner: Player;
  readonly from: Player;
  /** Whether the score has honba and riichi sticks in it. */
  readonly bonus: boolean;
  readonly score: Omit<Score, "fuItems" | "reading">;
  /** Null if only its han and fu were given. */
  readonly hand: Hand | null;
  readonly undo: () => void;
  readonly photos: Photos;
}

const MODE_KEY = "chombo.mode";
const BY_KEY = "chombo.by";
const NO_BONUS = { flowers: [], animals: [] } as Pick<Draft, "flowers" | "animals">;

const Play = lazy(() => import("./Play").then((module) => ({ default: module.Play })));
const Camera = lazy(() => import("./Camera").then((module) => ({ default: module.Camera })));
const Reference = lazy(() => import("./Reference").then((module) => ({ default: module.Reference })));
const ResultsSheet = lazy(() => import("./Results").then((module) => ({ default: module.Results })));
const SettingsSheet = lazy(() => import("./Settings").then((module) => ({ default: module.Settings })));
const ThemesSheet = lazy(() => import("./Themes").then((module) => ({ default: module.Themes })));
const loadScan = () => import("../scan/scan");
const GallerySheet = lazy(() => import("./Gallery").then((module) => ({ default: module.Gallery })));

export function App() {
  const look = useLook();
  const { atHome, atPlay, toTable, toPlay, goHome } = usePlace();
  const [dragon, setDragon] = useState(savedDragon);
  /** Its options are open on the home screen. */
  const [taming, setTaming] = useState(false);
  const changeDragon = (next: DragonStyle) => {
    saveDragon(next);
    setDragon(next);
  };
  const windOptions = windsIn(look);
  const [chosen, setChosen] = useState(() => savedDraftRules() ?? savedRuleset());
  const [entered, setDraft] = useState(() => savedDraft(chosen) ?? underRules(EMPTY, chosen));
  const { game, hands, canUndo, start, play, undo, end } = useGame();
  useAwake(game !== null);
  /** The past games are open, perhaps to save this one first. */
  const [results, setResults] = useState<{ saving: { id: string; points: readonly number[] } | null } | null>(null);
  const showPast = () => setResults({ saving: null });
  const saveGame = () => { if (game) setResults({ saving: { id: game.id ?? Date.now().toString(36), points: game.points } }); };
  const past = usePast();
  const isSaved = game !== null && past.some(({ id }) => id === game.id);
  // The scoreboard only knows riichi.
  const rules = game ? "riichi" : chosen;
  const regional = rules === "riichi" || rules === "american" ? null : rules;
  const deal = useMemo((): Deal => ({
    sets: regional ? REGIONAL[regional].sets : 4, dora: rules === "riichi",
    sevenPairs: rules === "china" ? "any" : rules === "singapore" ? "never" : "distinct", knitted: rules === "china",
    ...(regional ? { bonus: REGIONAL[regional].animals ? "flowers and animals" : "flowers" } : {}),
  }), [regional, rules]);
  const [settings, setSettings] = useState<Settings>(() => (regional ? savedSettings(regional) : {}));
  const [winner, setWinner] = useState<Player | null>(null);
  const [discarder, setDiscarder] = useState<Player | null>(null);
  /** How the hand is ending, once somebody says it has. */
  const [ending, setEnding] = useState<"win" | "draw" | null>(null);
  const [ready, setReady] = useState<readonly Player[]>([]);
  /** The hands they show after a draw, and whether those are being entered. */
  const [tenpaiHands, setTenpaiHands] = useState<TenpaiHands>({});
  /** Those of them that were hard to read. */
  const [tenpaiUnsure, setTenpaiUnsure] = useState<ReadonlySet<Tile>>(new Set());
  const [showing, setShowing] = useState(false);
  /** A win can be given as han and fu instead of its tiles. */
  const [byWorth, setByWorth] = useState(() => localStorage.getItem(BY_KEY) === "worth");
  const [counted, setCounted] = useState<Counted | null>(null);
  /** Others who won on the same discard, already scored. */
  const [earlier, setEarlier] = useState<readonly Earlier[]>([]);
  const nearest = winner === null || earlier.every((other) => turnsAfter(other.from, winner) < turnsAfter(other.from, other.winner));
  const declared = game !== null && winner !== null && game.riichi[winner];
  // In a game, the scoreboard already knows all of this.
  const withGame = (own: Draft): Draft => game === null ? own : {
    ...own,
    seatWind: winner === null ? own.seatWind : seatWind(game, winner),
    roundWind: game.roundWind,
    // Only whoever sits soonest after the discarder is paid these.
    honba: nearest ? game.honba : 0,
    riichiSticks: nearest ? game.sticks : 0,
    ...(earlier.length > 0 && { win: "ron" as const }),
    riichi: !declared ? "none" : own.riichi === "double" ? "double" : "single",
  };
  const draft = withGame(entered);
  const [target, setTarget] = useState<Target>("hand");
  const [mode, setMode] = useState<Mode>(() =>
    localStorage.getItem(MODE_KEY) === "scholar" ? "scholar" : "assistant",
  );

  const [photos, setPhotos] = useState<Photos>({});
  // What the photos offered for each tile. Typed tiles are not in it.
  const [reads, setReads] = useState<ReadonlyMap<Tile, FoundTile>>(new Map());
  /** Tiles from a photo that somebody has looked at. */
  const [checked, setChecked] = useState<ReadonlySet<Tile>>(new Set());
  /** The photo did not show which tile won, so ask rather than guess. */
  const [askWinner, setAskWinner] = useState(false);
  const [unsureBonus, setUnsureBonus] = useState(NO_BONUS);
  /** The tile being swapped. */
  const [editing, setEditing] = useState<Tile | null>(null);
  /** The tile whose menu is open, and where it is on the screen. */
  const [held, setHeld] = useState<{ tile: Tile; at: DOMRect } | null>(null);
  /** A scan is not scored until somebody has looked it over. */
  const [unchecked, setReviewing] = useState(false);
  /** A hand from a link. The address stays until something changes, so that loading the page again shows the same. */
  const [linked, setLinked] = useState<{ draft: Draft; settings: Settings } | null>(null);
  /** Asked for again after scoring, when the photo makes way for how the hand was won. */
  const [photoOpen, setPhotoOpen] = useState(false);
  const latestScan = useRef(0);
  /** Addresses of every photo still in memory. */
  const pictures = useRef(new Set<string>());
  const [replayed, setReplayed] = useState<{ replay: Replay; seatWind: Wind } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const phoneCamera = useRef<HTMLInputElement>(null);
  const busy = Object.values(photos).some((photo) => photo.state === "reading");

  // A tall photo can push the hand off a small screen, and it is there to be compared.
  const scanned = photos.hand;
  useEffect(() => { if (unchecked) showUp("[data-hand]"); }, [unchecked, scanned]);

  /** Asked for from the menu, they show on the smallest phones too. */
  const [examples, setExamples] = useState<boolean | "asked">(wantsExamples);
  const tryExample = async (picture: Promise<Blob>) => {
    const id = ++latestScan.current;
    setPhotos({ hand: { url: "", state: "reading" } });
    warm(false);
    const read = async () => {
      const file = await picture;
      if (id === latestScan.current) await readPhoto(file, "hand");
    };
    await read().catch((error) => {
      console.error(error);
      if (id === latestScan.current) setPhotos({ hand: { url: "", state: "failed" } });
    });
  };
  /** Somebody's own photo. They have no more need of examples. */
  const takePhoto = (file: Blob, into: ScanTarget, shot?: Shot) => {
    hideExamples();
    setExamples(false);
    return readPhoto(file, into, shot);
  };
  const readPhoto = async (file: Blob, into: ScanTarget, shot?: Shot) => {
    const id = ++latestScan.current;
    const show = (photo: Photo) => setPhotos((current) => ({ ...current, [into]: photo }));
    const url = URL.createObjectURL(file);
    pictures.current.add(url);
    const table = shot?.layout === "table";
    setByWorth(false);
    // Only the latest photo is read, so nothing may go on waiting for an earlier one.
    setPhotos((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([, photo]) => photo.state !== "reading")), [into]: { url, state: "reading", table } }));
    const read = async () => {
      const { scan } = await loadScan();
      const { change, reads: more, replay: played = null, riichi = [], winnerClear, unsure, ...seen } = await scan(file, {
        target: into, deal, ...shot,
        ...(rules === "riichi" && { kept: { dora: draft.dora, ura: draft.riichi === "none" ? [] : draft.ura } }),
        onProgress: (progress) => {
          if (id !== latestScan.current) return;
          const read = progress.tiles.filter((tile) => tile.read).length;
          // A soft tick for each tile found, then a note that climbs as they are named.
          if (read === 0) for (let i = 0; i < Math.min(14, progress.tiles.length); i++) clack("tile", 0.12, i * 0.016);
          else chime([CLIMB[Math.min(CLIMB.length - 1, Math.floor((read / progress.tiles.length) * CLIMB.length))]!], 0.12);
          show({ url, state: "reading", table, seen: progress });
        },
      });
      if (id !== latestScan.current) return;
      lifted(placesIn(into, { ...seen, table }));
      setReads((current) => new Map([...current, ...more]));
      setDraft((current) => ({ ...current, ...change }));
      setTarget("hand");
      setEditing(null);
      if (more.size > 0) setReviewing(true);
      else if (into === "hand") setReviewing(false);
      if (into === "hand") {
        setAskWinner(winnerClear === false && (change.concealed?.length ?? 0) > 0);
        setUnsureBonus(unsure ?? NO_BONUS);
      }
      if (into === "hand") setReplayed(played && { replay: played, seatWind: shot!.seatWind });
      if (game && shot?.layout === "table") {
        const at = (seat: number) => PLAYERS.find((player) => seatWind(game, player) === (shot.seatWind + seat) % 4)!;
        setWinner(at(0));
        setDiscarder(played?.discarder ? at(played.discarder) : null);
        // An earlier answer was about something else, so ask who threw the tile.
        if (!played) setDraft((current) => ({ ...current, win: "ron" }));
        // Riichi costs points, so say so rather than change the score from a photo.
        const missing = riichi.map(at).filter((player) => !game.riichi[player]);
        if (missing.length > 0) {
          const who = missing.map((player) => WINDS[seatWind(game, player)]).join(t(" and "));
          seen.message = t("{who} declared riichi on the table. Tap Riichi under their points to count it.", { who });
        }
      }
      show({ url, state: "done", table, level: leveller(seen.found), ...seen });
    };
    await read().catch((error) => {
      console.error(error);
      if (id === latestScan.current) show({ url, state: "failed", table });
    });
  };

  /** What Clear wiped, until something new is entered. */
  const [cleared, setCleared] = useState<{ undo: () => void; photos: Photos } | null>(null);
  // Photos are large, so let go of any that can no longer be shown. An evening has many hands.
  useEffect(() => {
    const kept = new Set([...Object.values(photos), ...Object.values(cleared?.photos ?? {}), ...earlier.flatMap((other) => Object.values(other.photos))].map(({ url }) => url));
    for (const url of pictures.current) {
      if (kept.has(url)) continue;
      URL.revokeObjectURL(url);
      pictures.current.delete(url);
    }
  }, [photos, cleared, earlier]);
  const clear = () => {
    // Also makes a scan still running count for nothing.
    latestScan.current++;
    if (linked) history.replaceState(history.state, "", location.pathname);
    setLinked(null);
    setCleared(null);
    setPhotos({});
    setReplayed(null);
    setReads(new Map());
    setChecked(new Set());
    setAskWinner(false);
    setUnsureBonus(NO_BONUS);
    setEditing(null);
    setReviewing(false);
    setDraft((current) => ({ ...nextHand(current), ...(game && { riichi: "none" }) }));
    setTarget("hand");
    setWinner(null);
    setDiscarder(null);
    setCounted(null);
    setReady([]);
    setTenpaiHands({});
    setTenpaiUnsure(new Set());
  };

  /** What is entered now, and how to get it back. */
  const remember = () => {
    const shown: Photos = Object.fromEntries(Object.entries(photos).filter(([, photo]) => photo.state === "done"));
    const undo = () => {
      dealt();
      setPhotos(shown);
      setReplayed(replayed);
      setReads(reads);
      setChecked(checked);
      setAskWinner(askWinner);
      setUnsureBonus(unsureBonus);
      setReviewing(unchecked);
      setDraft(entered);
      setWinner(winner);
      setDiscarder(discarder);
      setCounted(counted);
      setCleared(null);
    };
    return { undo, photos: shown };
  };
  const clearByHand = () => {
    const kept = remember();
    swept(document.querySelectorAll("[data-loose] [data-tile]"));
    clear();
    if (game) setEnding("win");
    setCleared(kept);
  };

  const changeRules = (id: RulesetId) => {
    saveRuleset(id);
    setChosen(id);
    if (id !== "riichi" && id !== "american") setSettings(savedSettings(id));
    // Photos were read for the old rules, and a scan may still be running.
    clear();
    const kept = underRules(entered, id);
    setDraft(kept);
    // A tile that was hard to read still is, even if red fives have just become plain ones.
    const tilesOf = ({ concealed, melds }: Draft) => [...concealed, ...melds.flatMap((meld) => meld.tiles)];
    const before = tilesOf(entered);
    setChecked(new Set(tilesOf(kept).filter((_, i) => checked.has(before[i]!))));
    setAskWinner(askWinner && kept.concealed.length > 0);
    setReviewing(unchecked && kept.concealed.length > 0);
    setReads(new Map(tilesOf(kept).flatMap((tile, i) => {
      const read = reads.get(before[i]!);
      return read ? [[tile, read] as const] : [];
    })));
  };

  /** Save how the hand ended and get ready for the next one. */
  const handOver = (next: Game) => {
    play(next);
    clear();
    setEarlier([]);
    setEnding(null);
    window.scrollTo({ top: 0 });
  };

  const set = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));
  const can = possible(draft);
  const left = handSize(draft) - draft.concealed.length;
  // Ura dora only exist after riichi, so fall back if riichi is switched off.
  const adding: Target = target === "ura" && !can.ura ? "hand" : target;
  const hand = toHand(draft);
  const result = rules === "riichi" && hand ? scoreHand(hand, toSituation(draft)) : null;
  // Fourteen tiles that can't win yet: what to throw?
  const throwing = result && !result.ok && (result.problem === "notWinningShape" || result.problem === "noYaku");
  const discards = throwing ? rankDiscards(draft.concealed, draft.melds, draft.dora, draft) : null;
  const win = regional && toWin(regional, draft);
  const outcome: Outcome | null =
    rules === "american" ? scoreAmerican(draft.cardValue, { selfDrawn: draft.win === "tsumo", jokerless: draft.jokerless })
    : regional && win ? scoreRegional(regional, win, settings)
    : null;
  /** Whether a full hand is complete. One that is not full yet has nothing wrong with it. */
  const wins = (own: Draft): boolean => {
    const full = toHand(own);
    if (!full || rules === "american") return true;
    if (!regional) {
      const scored = scoreHand(full, toSituation(own));
      return scored.ok || scored.problem === "noYaku" || scored.problem === "badSituation";
    }
    const scored = scoreRegional(regional, toWin(regional, own)!, settings);
    return scored.ok || scored.complete === true;
  };
  const doubtsOf = (own: Draft, read = reads, seen = checked) => doubtsIn(own, read, seen, possible(own).ura, wins);
  const doubts = doubtsOf(draft);
  const unsure = (tile: Tile) => doubts.some((doubt) => doubt.tile === tile);
  // Also when riichi brings up ura dora that nobody has looked at yet, or for those from the winner before.
  const reviewing = unchecked || doubts.length > 0;
  // A tile still in doubt would come back looking certain, because the photo is gone.
  const settled = !reviewing && doubts.length === 0 && !askWinner && unsureBonus.flowers.length + unsureBonus.animals.length === 0;
  useEffect(() => {
    // Nor is it known then that they still need a look, so those are not kept for later.
    const ura = can.ura ? entered.ura : entered.ura.filter((tile) => !reads.has(tile) || checked.has(tile));
    saveDraft(rules, settled ? { ...entered, ura } : null);
  }, [rules, settled, entered, can.ura, reads, checked]);
  const crowded = overused(allTiles(draft, can.ura));

  const placed = new Map(allTiles(entered, true).flatMap((tile) => {
    const read = reads.get(tile);
    return read ? [[read.quad, tile] as const] : [];
  }));
  const sourceOf = (tile: Tile): Source | null => {
    const found = reads.get(tile);
    if (!found) return null;
    for (const photo of Object.values(photos)) {
      if (photo.state === "done" && photo.found.some(({ quad }) => quad === found.quad)) return { ...photo, found };
    }
    return null;
  };
  const tilePicker = PICKER.map((tiles) => tiles.filter((tile) => deal.dora || !tile.red));

  /** Say what the tapped tile really is. */
  const settle = (to: Tile) => {
    turned();
    const next = correct(entered, editing!, { ...to });
    const read = new Map(reads), seen = new Set(checked);
    for (const [old, now] of next.swapped) {
      const found = reads.get(old);
      if (found) read.set(now, found);
      seen.add(now);
    }
    setDraft(next.draft);
    setReads(read);
    setChecked(seen);
    setEditing(null);
  };
  /** Everything has been looked at, marked or not. */
  const score = () => {
    const top = () => document.querySelector("[data-hand]")?.getBoundingClientRect().top ?? 0;
    const from = top();
    flushSync(() => {
      // Ura dora only show after riichi, so until then nobody has looked at them.
      setChecked(new Set([...checked, ...allTiles(entered, can.ura)]));
      setUnsureBonus(NO_BONUS);
      setEditing(null);
      setReviewing(false);
      setPhotoOpen(false);
      setTarget("hand");
    });
    // The hand slides up from where it was, as the photo folds away above it.
    if (photos.hand) {
      const toTop = () => window.scrollTo({ top: 0, behavior: "instant" });
      toTop();
      // A smooth scroll that was still going can get one more step in.
      requestAnimationFrame(() => requestAnimationFrame(toTop));
    }
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.querySelector("[data-entry]")?.animate(
        [{ transform: `translateY(${from - top()}px)` }, { transform: "none" }],
        { duration: 420, easing: "cubic-bezier(0.2, 1.15, 0.4, 1)" },
      );
    }
    stamped();
  };
  const chooseWinner = (index: number) => {
    setDraft((own) => chooseWinning(own, index));
    setAskWinner(false);
    setEditing(null);
  };
  const dropped = (from: number, to: number) => {
    setDraft((own) => moveTile(own, from, to));
    // Another tile is last now, which answers the question.
    if (Math.max(from, to) === entered.concealed.length - 1) setAskWinner(false);
    setEditing(null);
  };
  const throwAway = (index: number) => thrown([...document.querySelectorAll("[data-hand] [data-loose] [data-tile]")].slice(index, index + 1));
  /** What else can be done with the tapped tile. */
  const actionsFor = (tile: Tile) => {
    const act = (label: string, change: (own: Draft) => Draft) =>
      ({ label, onSelect: () => { setDraft(change); setEditing(null); } });
    const index = entered.concealed.indexOf(tile);
    if (index >= 0) {
      const isWinner = !askWinner && left === 0 && index === winningIndex(draft);
      return [
        ...(isWinner ? [] : [{ label: t("Winning tile"), primary: askWinner, onSelect: () => chooseWinner(index) }]),
        { label: t("Remove"), onSelect: () => { throwAway(index); setDraft((own) => removeConcealed(own, index)); setEditing(null); } },
      ];
    }
    const type = (["dora", "ura"] as const).find((name) => entered[name].includes(tile));
    if (type) return [act(t("Remove"), (own) => ({ ...own, [type]: own[type].filter((other) => other !== tile) }))];
    const set = entered.melds.find(({ tiles }) => tiles.includes(tile));
    if (!set) return [];
    const drop = act(t("Remove {look}", { look: setName(set.type, rules, look) }), (own) => ({ ...own, melds: own.melds.filter((meld) => meld !== set) }));
    if (set.tiles.length === 3) return [act(t("Make this set concealed"), (own) => takeBack(own, set)), drop];
    const open = set.type === "openKan";
    return [act(open ? t("Make it concealed") : t("Make it open"), (own) => ({
      ...own, melds: own.melds.map((meld) => (meld === set ? { ...meld, type: open ? "closedKan" as const : "openKan" as const } : meld)),
    })), drop];
  };
  /** The same and more, for a tile that is held: swap it, or lay it down with others as a called set. */
  const menuFor = (tile: Tile) => [
    { label: t("Swap"), onSelect: () => setEditing(tile) },
    ...actionsFor(tile),
    ...(entered.concealed.includes(tile) ? setsWith(entered, tile) : []).map((set) => ({
      label: t("Called: {set}", { set: `${setName(set.type, rules, look)}${set.type === "chi" ? ` ${set.tiles.map(({ kind }) => rankOf(kind)).join("-")}` : ""}` }),
      onSelect: () => { setDraft((own) => layDown(own, set)); setEditing(null); },
    })),
  ];
  const hold = (key: number, on: HTMLElement) => {
    const tile = allTiles(entered, true).find((one) => keyOf(one) === key);
    if (tile) setHeld({ tile, at: on.getBoundingClientRect() });
  };
  /** Scored: just the hand, how it was won and what it is worth. */
  // Not a win? Then a tile may have been misread, so the photo stays for comparing.
  const canFold = (photos.hand?.state === "done" || linked !== null) && !reviewing && left === 0 && crowded === null && wins(draft);
  const folded = canFold && !photoOpen;
  const photoView = (type: ScanTarget) => photos[type] && (
    <PhotoView
      type={type}
      pointed={editing ? reads.get(editing)?.quad ?? null : null}
      photo={photos[type]}
      room={type === "hand" && left > 0}
      outcomeOf={(found) => {
        const tile = placed.get(found.quad);
        return !tile ? "unused" : unsure(tile) ? "unsure" : "used";
      }}
      onTap={(found) => {
        const tile = placed.get(found.quad);
        if (tile) setEditing(tile);
        else if (type === "hand" && !found.bonus && left > 0) {
          const extra = { ...found.guesses[0]!.tile };
          // If it was in doubt, it still is.
          setReads(new Map(reads).set(extra, [...reads.values()].find(({ quad }) => quad === found.quad) ?? found));
          setDraft((own) => insertTile(own, extra));
        }
      }}
    />
  );
  const noteFor = (tile: Tile, isWinner = false) => {
    const notes = [...(isWinner ? [t("winning tile")] : []), ...(unsure(tile) ? [t("check this")] : [])];
    return notes.length > 0 ? notes.join(", ") : undefined;
  };
  const toggle = (tile: Tile) => setEditing(editing === tile ? null : tile);
  const tileButton = (tile: Tile, isWinner = false) => (
    <LooseTile
      key={keyOf(tile)} data-loose data-key={keyOf(tile)} tile={tile} aria-expanded={editing === tile} note={noteFor(tile, isWinner)}
      data-wins={isWinner} data-note={t("Winning")} data-unsure={unsure(tile)} onClick={() => toggle(tile)}
    />
  );
  /** The same tiles as they are in the photo, in the same places. Typed ones leave a gap. */
  const cropsOf = (tiles: readonly Tile[]) => tiles.map((tile, key) => {
    const source = sourceOf(tile);
    return source
      ? <span key={key} className={s.cropped} data-open={editing === tile} data-unsure={unsure(tile)} onClick={() => toggle(tile)}><Crop {...source} /></span>
      : <span key={key} />;
  });
  const inPhoto = (tiles: readonly Tile[]) => tiles.some((tile) => sourceOf(tile) !== null);
  const calledTiles = draft.melds.flatMap((meld) => meld.tiles);
  /** Opens right under the row with the tapped tile in it. */
  const swapFor = (tiles: readonly Tile[]) => editing && tiles.includes(editing) && (
    <Swap
      tile={editing}
      guesses={(reads.get(editing)?.guesses ?? []).map((guess) => guess.tile).filter((tile) => deal.dora || !tile.red)}
      doubt={doubts.find(({ tile }) => tile === editing) ?? null}
      picker={tilePicker}
      onPick={settle}
      actions={actionsFor(editing)}
    />
  );
  const blank = draft.concealed.length + draft.melds.length + draft.dora.length + draft.ura.length + draft.flowers.length + draft.animals.length === 0
    && !(rules === "american" && (draft.jokerless || draft.cardValue !== EMPTY.cardValue))
    && Object.keys(photos).length === 0;
  // Never leave some of the keys behind the bottom bar.
  useEffect(() => {
    if (adding !== "hand") document.querySelector("[data-keys]")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [adding, draft.melds.length]);
  useEffect(() => sessionStorage.setItem(BUSY_KEY, settled && !blank ? "yes" : ""), [settled, blank]);
  const from = earlier[0]?.from ?? (draft.win === "ron" && discarder !== winner ? discarder : null);
  const entering = game !== null && !game.over && ending !== "draw" && (ending === "win" || !blank);
  const unasked = winner === null || (draft.win === "ron" && from === null);
  /** Who won is known, or tiles are already here, so there is something to enter below the scores. */
  const below = entering && (!unasked || (!blank && earlier.length === 0));
  const byCount = below && byWorth;
  const asks = !entering || !unasked || (!blank && left > 0 && !byWorth) ? null
    : winner === null ? (earlier.length > 0 ? t("Who else won?") : t("Who won?")) : t("Choose who threw the winning tile");
  // A hand from the middle of a game has no winning tile to ask for.
  const needsWinner = askWinner && left === 0 && wins(draft);
  // Nor is the score final while a photo that may change it is being read.
  const hidden = busy || reviewing || needsWinner;
  const worth = byCount ? counted && scoreCounted(counted.han, counted.fu, toSituation(draft)) : result?.ok && left === 0 && !hidden ? result.score : null;
  const canShow = Boolean(worth) || (outcome?.ok === true && !hidden);
  useEffect(() => {
    if (!canShow) return;
    const later = setTimeout(() => void loadCallout().catch(() => { /* No signal. Asked for again when it is shown. */ }), 700);
    return () => clearTimeout(later);
  }, [canShow]);
  const canRecord = game !== null && winner !== null && below && !unasked && worth !== null;
  const thisWin = (): Earlier => ({ winner: winner!, from: from!, bonus: nearest, score: worth!, hand: byCount ? null : hand, ...remember() });
  const addWinner = () => {
    setEarlier([...earlier, thisWin()]);
    clear();
    // They won on the same tile, under the same dora, which may still need a look.
    const same = new Set([...entered.dora, ...entered.ura]);
    setReads(new Map([...reads].filter(([tile]) => same.has(tile))));
    setChecked(new Set([...checked].filter((tile) => same.has(tile))));
    setDraft((own) => ({ ...own, dora: entered.dora, ura: entered.ura, lastTile: entered.lastTile, robbedKan: entered.robbedKan }));
    window.scrollTo({ top: 0 });
  };
  /** Go back to the winner before this one. */
  const dropWinner = () => {
    earlier.at(-1)!.undo();
    setEarlier(earlier.slice(0, -1));
  };
  const asking: Asking =
    ending === "draw" ? { for: "tenpai", ready, onChange: setReady }
    : entering ? {
      for: "win", winner, source: earlier.length > 0 ? from : winner === null ? null : draft.win === "tsumo" ? winner : from,
      earlier: earlier.map((other) => other.winner),
      ...(from !== null && earlier.length < 2 && { onMore: canRecord ? addWinner : null }),
      onWinner: (player) => { setWinner(player); setDiscarder(null); set({ win: "ron" }); },
      onSource: (player) => { set({ win: player === winner ? "tsumo" : "ron" }); setDiscarder(player === winner ? null : player); },
      onChange: () => { setWinner(null); setDiscarder(null); set({ win: "ron" }); },
    }
    : { for: "riichi" };

  const { voice, style, won, moment, tileArt, celebrate, show, preview, previewEnding, changeStyle, changeVoice, close } = useEndings();
  /** Call from a tap, or the phone will not allow the sound. */
  const announce = () => {
    if (!worth && !outcome?.ok) return;
    celebrate(
      worth ? planShow(worth, draft.win, draft.honba, draft.riichiSticks, style)
        : planOutcome(rules, outcome as Extract<Outcome, { ok: true }>, draft.win === "tsumo", style),
      byCount ? null : hand,
    );
  };
  const record = () => {
    if (!game || !worth || winner === null) return;
    if (earlier.length === 0) {
      announce();
      return handOver(recordWin(game, { winner, discarder: from, payment: worth.payment }));
    }
    const all = [...earlier, thisWin()].toSorted((a, b) => turnsAfter(a.from, a.winner) - turnsAfter(b.from, b.winner))
      .map((one, i) => (i > 0 && one.bonus ? { ...one, bonus: false, score: withoutBonus(one.score, game) } : one));
    const tile = all.find((one) => one.hand)?.hand?.winningTile;
    // A surprise is the same surprise for everyone.
    const shows = all.map(({ score, bonus }) => planShow(score, "ron", bonus ? game.honba : 0, bonus ? game.sticks : 0, style));
    const people = namesNow();
    show({
      for: "wins", from: people[from!]!, tileUrl: tile ? tileArt(tileName(tile)) : null,
      winners: all.map((one, i) => ({ name: people[one.winner]!, show: shows[i]!, hand: one.hand })),
    });
    handOver(recordWins(game, all.map((one) => ({ winner: one.winner, discarder: one.from, payment: one.score.payment }))));
  };
  const recordNobody = () => {
    if (!game) return;
    const tenpai = PLAYERS.filter((player) => game.riichi[player] || ready.includes(player));
    const next = recordDraw(game, tenpai), people = namesNow(), paid = drawPayments(tenpai);
    const shownBy = (player: Player) => tenpai.includes(player) ? shownOf((tenpaiHands[player] ?? []).some((tile) => tenpaiUnsure.has(tile)) ? [] : tenpaiHands[player] ?? []) : undefined;
    show({ for: "draw", tileUrl: tileArt("1z"), players: PLAYERS.map((player) => ({ player, name: people[player]!, ready: tenpai.includes(player), change: paid[player], shown: shownBy(player) })) });
    handOver(next);
  };
  const install = useInstall();
  const [stepsOpen, setStepsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState<ReferenceTab | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const add = (tile: Tile, from: Element) => {
    pickedUp(from);
    setDraft((current) => addTile(current, tile, adding));
    // One tile makes a whole called set, so go straight back to the hand.
    if (folded || (adding !== "dora" && adding !== "ura")) setTarget("hand");
  };

  const changeMode = (next: Mode) => {
    localStorage.setItem(MODE_KEY, next);
    setMode(next);
  };

  const modeChoice = (
    <Choice label={t("Mode")} value={mode} onChange={changeMode} options={[["assistant", t("Assistant")], ["scholar", t("Scholar")]]} />
  );
  const missing = left < 0 ? t("Remove {count} tiles", { count: -left, one: "Remove 1 tile" }) : t("Add {count} more tiles", { count: left, one: "Add 1 more tile" });

  const [note, setNote] = useState<string | null>(null);
  const openLinked = () => {
    const shared = handIn(location.search);
    if (game || !shared) {
      history.replaceState(history.state, "", location.pathname);
      return setNote(game ? t("Finish your game first, then open the link again.") : t("That link doesn’t have a whole hand in it."));
    }
    clear();
    setChosen(shared.rules);
    setSettings(shared.settings);
    setDraft(shared.draft);
    setLinked({ draft: shared.draft, settings: shared.settings });
  };
  const moved = linked !== null && (entered !== linked.draft || settings !== linked.settings || game !== null || atHome || atPlay);
  useEffect(() => {
    if (moved) history.replaceState(history.state, "", location.pathname);
  }, [moved]);
  useEffect(() => {
    if (note === null) return;
    const gone = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(gone);
  }, [note]);
  const link = !byCount && !hidden && (outcome?.ok || (result?.ok && left === 0)) ? linkTo({ rules, draft, settings }) : null;
  const share = async () => {
    const url = `${location.origin}${location.pathname}?${link}`;
    // On a computer, a copied link is quicker than the system's own list of apps.
    if ("share" in navigator && matchMedia("(pointer: coarse)").matches) {
      try { return await navigator.share({ title: t("A mahjong hand"), url }); }
      catch (error) { if ((error as Error).name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); setNote(t("Link copied")); }
    catch { setNote(t("The link could not be copied.")); }
  };

  const opened = useEffectEvent(() => {
    const wanted = openedFor();
    if (wanted === "scan" && canShowCamera() && rules !== "american") setCameraOpen(true);
    if (wanted === "guide") setGuideOpen("yaku");
    if (wanted === "hands" || wanted === "points" || wanted === "fu") setGuideOpen(wanted);
    if (wanted === "wins") setGalleryOpen(true);
    if (wanted === "themes") setThemesOpen(true);
    if (wanted === "settings") setSettingsOpen(true);
    if (wanted === "score" && !game) start(newGame(1));
    if (/[?&]hand=/.test(location.search)) openLinked();
    if (wanted === "shared" && rules !== "american") void sharedPhoto().then((photo) => { if (photo) void takePhoto(photo, "hand"); });
  });
  useEffect(() => opened(), []);

  const newGames = [
    { label: t("East and South"), onSelect: () => { start(newGame(1)); toTable(); } },
    { label: t("East only"), onSelect: () => { start(newGame(0)); toTable(); } },
    { label: t("Past games"), onSelect: showPast },
  ];
  /** Load the reader while a photo is being lined up or chosen. */
  const getReady = () => {
    warm(deal.bonus !== undefined);
    void loadScan();
  };
  // Even sooner if it is on this phone already. Not at once, as the page itself comes first.
  const atTable = !atHome && !atPlay, withFlowers = deal.bonus !== undefined;
  useEffect(() => {
    if (!atTable) return;
    const later = setTimeout(() => { void loadScan(); void warmIfKept(withFlowers); }, 900);
    return () => clearTimeout(later);
  }, [atTable, withFlowers]);
  const openCamera = () => {
    if (canShowCamera()) {
      getReady();
      setCameraOpen(true);
      return;
    }
    // The phone only opens its camera from a tap, so the table has to be there before this one is over.
    flushSync(toTable);
    phoneCamera.current?.click();
  };
  const riichiOnly = rules === "riichi";
  const main: HomeStart = rules === "american" ? { label: t("Score a win"), onSelect: toTable, onPlay: toPlay, playing: atHome && isPlaying() }
    : { label: game ? t("Back to the game") : t("Score a hand"), onSelect: toTable, onCamera: game ? undefined : openCamera, onPlay: toPlay, playing: atHome && isPlaying() };
  const tabs: HomeTab[] = [
    ...(riichiOnly && !game ? [{ label: t("Keep score"), icon: "score", choices: newGames } as const] : []),
    ...(riichiOnly ? [{ label: t("Reference"), icon: "book", onSelect: () => setGuideOpen("yaku") } as const] : []),
    { label: t("Wins"), icon: "star", onSelect: () => setGalleryOpen(true) },
    { label: t("Dragon"), icon: "dragon", onSelect: () => setTaming(true) },
    { label: t("Settings"), icon: "settings", onSelect: () => setSettingsOpen(true) },
  ];

  return (
    <>
    {atHome ? (
      <Home
        start={main} tabs={tabs}
        dragon={dragon} onDragon={changeDragon} voice={voice} taming={taming} onTaming={setTaming}
        covered={cameraOpen || guideOpen !== null || galleryOpen || won !== null || results !== null}
      />
    ) : atPlay ? (
      <Suspense fallback={<main aria-busy="true"><Opening part={0.05} /></main>}>
        <Play style={style} voice={voice} covered={won !== null || moment !== null} celebrate={celebrate} show={show} tileArt={tileArt} onHome={goHome} />
      </Suspense>
    ) : (
    <div className={s.page} data-playing={game !== null && (!below || byCount)}>
      <header className={s.header}>
        <span className={s.brand}>
          <button type="button" className={s.toHome} aria-label={t("Home")} onClick={goHome}><HomeIcon /></button>
          <Wordmark shape={look.title} />
        </span>
        <span className={s.actions}>
        {!game && <Pick prominent label={t("Rules")} value={rules} options={RULESET_NAMES} onChange={changeRules} />}
        <Mute />
        <LanguagePick />
        <Menu
          items={[
            ...(game || rules !== "riichi" ? [] : [
              { label: t("Keep score"), items: newGames },
            ]),
            ...(rules === "riichi" ? [{ label: t("Reference"), onSelect: () => setGuideOpen("yaku") }] : []),
            // Taiwan's hands are longer, and American ones come from a card.
            ...(game === null && rules !== "taiwan" && rules !== "american"
              ? [{ label: t("Example hands"), onSelect: () => { if (!blank) clearByHand(); setExamples("asked"); window.scrollTo({ top: 0 }); } }] : []),
            ...(link ? [{ label: t("Share hand"), onSelect: () => void share() }] : []),
            { label: t("Themes"), onSelect: () => setThemesOpen(true) },
            { label: t("Settings"), onSelect: () => setSettingsOpen(true) },
          ]}
        >
          <IconAction icon="more" aria-label={t("Menu")} />
        </Menu>
        </span>
      </header>

      <main className={s.whole}>
      {game && (
        <Scoreboard
          game={game} hands={hands} big={!below} asking={asking} covered={won !== null || moment !== null}
          canUndo={canUndo}
          onPlay={play}
          onRiichi={() => { unlockSound(); void sound(voice, "slam"); void say(voice, "riichi"); }}
          onAbort={() => { show({ for: "abort", tileUrl: tileArt("1z") }); handOver(recordAbort(game)); }}
          onUndo={() => { undo(); setEnding(null); setReady([]); setEarlier([]); }}
          onEnd={() => { end(); clear(); setEarlier([]); setEnding(null); }}
          onSave={saveGame} onPast={showPast}
        />
      )}

      {below && !unasked && (
        <div className={board.by}><Choice
          label={t("Score by")} fill value={byWorth ? "worth" : "tiles"}
          onChange={(by) => { localStorage.setItem(BY_KEY, by); setByWorth(by === "worth"); }}
          options={[["tiles", t("Tiles")], ["worth", t("Han and fu")]]}
        /></div>
      )}
      {byCount && <Worth counted={counted} win={draft.win} onChange={setCounted} />}

      {(game === null || (below && !byWorth)) && <Entry onHold={hold}>
        {rules !== "american" && <section aria-label={t("Hand")} className={s.entry} data-folded={folded}>
          {!folded && <div className={s.photoButtons}>
            <PhotoButton
              primary
              camera
              inputRef={phoneCamera}
              onStart={getReady}
              onOpen={canShowCamera() ? openCamera : undefined}
              disabled={busy}
              onPhoto={(file) => takePhoto(file, "hand")}
            >
              {t("Scan hand")}
            </PhotoButton>
            <PhotoButton disabled={busy} onStart={getReady} onPhoto={(file) => takePhoto(file, "hand")}>{t("Choose photo")}</PhotoButton>
          </div>}
          {/* Stays while a hand is typed, or the tiles would jump from under the finger. */}
          {examples && !folded && !photos.hand && game === null && rules !== "taiwan" && <Examples asked={examples === "asked"} onPick={(picture) => void tryExample(picture)} />}
          {!folded && photoView("hand")}
          {canFold && photoOpen && <Button className={s.hidePhoto} onClick={() => { setPhotoOpen(false); setTarget("hand"); }}>{t("Hide photo")}</Button>}
          {!folded && inPhoto([...draft.concealed, ...calledTiles]) && (
            // Hidden from screen readers, which get the same from the tiles below.
            <div className={s.crops} aria-hidden="true">
              <Muted>{t("In your photo")}</Muted>
              {/* All together, so they fit in the places kept for them. */}
              <div className={s.hand}>{cropsOf([...draft.concealed, ...calledTiles])}</div>
              <Muted>{t("Read as")}</Muted>
            </div>
          )}
          {photos.hand?.state === "reading" && draft.concealed.length === 0 && (
            // Keeps the place of the pictures still being cut out.
            <div className={s.crops} aria-hidden="true">
              <Muted>{t("In your photo")}</Muted>
              <div className={s.hand}>{Array.from({ length: handSize(draft) }, (_, index) => <span key={index} className={s.waiting} />)}</div>
              <Muted>{t("Read as")}</Muted>
            </div>
          )}
          <HandRow onMove={dropped}>
            {draft.concealed.map((tile, index) => tileButton(tile, !askWinner && left === 0 && index === winningIndex(draft)))}
            {Array.from({ length: Math.max(0, left) }, (_, index) => (
              <span key={`gap ${draft.concealed.length + index}`} className={s.gap} />
            ))}
          </HandRow>

          {swapFor(draft.concealed)}
          {draft.melds.length > 0 && <div className={s.melds}>
            {draft.melds.map((meld, index) => (
              <span key={index} className={s.group} role="group" aria-label={setName(meld.type, rules, look)}>
                {meld.tiles.map((tile) => tileButton(tile))}
                {meld.type === "closedKan" && <Muted>{t("Closed")}</Muted>}
                <IconAction
                  icon="close" className={s.dropSet} aria-label={t("Remove {look}", { look: setName(meld.type, rules, look) })}
                  onClick={() => set({ melds: draft.melds.filter((_, i) => i !== index) })}
                />
              </span>
            ))}
          </div>}
          {draft.melds.map((meld, index) => <div key={index}>{swapFor(meld.tiles)}</div>)}

          {folded && photos.hand && <Button className={s.showPhoto} onClick={() => { setPhotoOpen(true); setTarget("hand"); }}>{t("Show photo")}</Button>}
          {!folded && <div className={s.targets}>
            <Choice
              label={t("Add to")}
              fill
              value={adding}
              onChange={setTarget}
              options={[
                ["hand", t("Hand")],
                ["chi", regional ? t("Chow") : t("Chi")],
                ["pon", regional ? t("Pong") : t("Pon")],
                ["openKan", regional ? t("Kong") : t("Kan")],
                ["closedKan", t("Closed")],
                ...(regional ? [] : [["dora", t("Dora")] as const]),
                ...(can.ura ? [["ura", t("Ura")] as const] : []),
              ]}
            />
          </div>}
          {/* The bottom bar says it until there is a score to show there. */}
          {!folded && adding !== "hand" && left === 0 && <Muted className={s.hint}>{regional ? HINTS[adding].replaceAll("kan", "kong") : HINTS[adding]}</Muted>}

          {/* A full hand only takes indicators, so make way for how it was won. */}
          {!folded && !editing && (left > 0 || adding === "dora" || adding === "ura") && <Picker
            rows={tilePicker} onPick={add}
            full={PICKER.flat().filter((tile) => !canAdd(draft, tile, adding)).map(tileName).join(" ")}
          />}
        </section>}

        <div>
          {regional && (
            <RegionalForm
              id={regional} draft={draft} set={set} settings={settings}
              unsure={unsureBonus} onChecked={() => setUnsureBonus(NO_BONUS)}
              onSettings={(next) => { saveSettings(regional, next); setSettings(next); }}
            />
          )}
          {rules === "american" && <AmericanForm draft={draft} set={set} />}
          {discards && !reviewing && crowded === null && (
            <Discards ranked={discards} scholar={mode === "scholar"} side={modeChoice} onThrow={(index) => { throwAway(index); setDraft(throwTile(entered, index)); setAskWinner(false); }} />
          )}
          {rules === "riichi" && <section aria-label={t("Win")} data-rows>
            <Title>{t("How it was won")}</Title>
            {(["dora", "ura"] as const).filter((type) => type === "dora" || can.ura).map((type) => {
              const name = type === "dora" ? t("Dora indicators") : t("Ura indicators");
              return (
                <div key={type}>
                  <Row label={name}>
                    <span className={s.group}>
                      {inPhoto(draft[type]) && <span className={s.besideCrops} aria-hidden="true">{cropsOf(draft[type])}</span>}
                      {draft[type].map((tile) => tileButton(tile))}
                      <PhotoButton
                        camera
                        label={type === "dora" ? t("Scan dora indicators") : t("Scan ura indicators")}
                        disabled={busy}
                        onStart={getReady}
                        onPhoto={(file) => takePhoto(file, type)}
                      >
                        {t("Scan")}
                      </PhotoButton>
                      {folded && <IconAction
                        icon={adding === type ? "close" : "plus"} aria-expanded={adding === type}
                        aria-label={type === "dora" ? t("Add dora indicator") : t("Add ura indicator")}
                        onClick={() => { setEditing(null); setTarget(adding === type ? "hand" : type); }}
                      />}
                    </span>
                  </Row>
                  {folded && adding === type && !editing && <div className={s.beside}>
                    <Muted>{HINTS[type]}</Muted>
                    <Picker
                      rows={tilePicker} onPick={add}
                      full={PICKER.flat().filter((tile) => !canAdd(draft, tile, type)).map(tileName).join(" ")}
                    />
                  </div>}
                  {swapFor(draft[type])}
                  {photoView(type)}
                </div>
              );
            })}
            {game === null && (
              <>
            <Row label={t("Won by")}>
              <Choice
                label={t("Won by")}
                value={draft.win}
                onChange={(win) => set({ win })}
                options={[["ron", t("Ron")], ["tsumo", t("Tsumo")]]}
              />
            </Row>
                <Row label={t("Seat")}>
                  <Choice
                    label={t("Seat wind")}
                    value={String(draft.seatWind)}
                    onChange={(wind) => set({ seatWind: Number(wind) as Wind })}
                    options={windOptions}
                  />
                </Row>
                <Row label={t("Round")}>
                  <Choice
                    label={t("Round wind")}
                    value={String(draft.roundWind)}
                    onChange={(wind) => set({ roundWind: Number(wind) as Wind })}
                    options={windOptions}
                  />
                </Row>
              </>
            )}
            {can.riichi && (game === null || declared) && (
              <Row label={t("Riichi")}>
                <Choice
                  label={t("Riichi")}
                  value={draft.riichi}
                  onChange={(riichi) => set({ riichi })}
                  options={[...(game ? [] : [["none", t("No")] as const]), ["single", t("Yes")], ["double", t("Double")]]}
                />
              </Row>
            )}
            {FLAGS.filter((flag) => can[flag]).map((flag) => (
              <Row key={flag} label={flagName(flag, draft, look)}>
                <Switch label={flagName(flag, draft, look)} checked={draft[flag]} onChange={(on) => set({ [flag]: on })} />
              </Row>
            ))}
            {game === null && (
              <>
                <Row label={t("Honba")}>
                  <Stepper label={t("honba")} value={draft.honba} onChange={(honba) => set({ honba })} />
                </Row>
                <Row label={t("Riichi sticks")}>
                  <Stepper
                    label={t("riichi sticks")}
                    value={draft.riichiSticks}
                    onChange={(riichiSticks) => set({ riichiSticks })}
                  />
                </Row>
              </>
            )}
          </section>}
          {outcome?.ok && !hidden && <OutcomeBreakdown outcome={outcome} rules={rules} mode={mode} side={modeChoice} />}
          {result?.ok && !asks && !hidden && (
            <Breakdown
              score={result.score}
              situation={toSituation(draft)}
              mode={mode}
              side={modeChoice}
            />
          )}
          {link && <div><Button onClick={() => void share()}>{t("Share hand")}</Button></div>}
          {replayed && <ReplayView key={photos.hand?.url} {...replayed} />}
        </div>
      </Entry>}
      {held && <MenuAt at={held.at} label={spokenName(held.tile)} items={menuFor(held.tile)} onClose={() => setHeld(null)} />}
      </main>

      {showing && game && (
        <TenpaiHandsSheet
          players={PLAYERS.filter((player) => game.riichi[player] || ready.includes(player)).map((player) => ({ player, name: namesNow()[player]! }))}
          hands={tenpaiHands} rows={PICKER} unsure={tenpaiUnsure}
          onChecked={(tiles) => setTenpaiUnsure((all) => new Set([...all].filter((tile) => !tiles.includes(tile))))}
          onChange={(player, tiles, unsure) => {
            setTenpaiHands((all) => ({ ...all, [player]: tiles }));
            if (unsure) setTenpaiUnsure((all) => new Set([...all, ...unsure]));
          }} onClose={() => setShowing(false)}
          read={async (file) => {
            const { change, reads } = await (await loadScan()).scan(file, { target: "hand", deal, tenpai: true });
            return change.concealed?.length ? change.concealed.map((tile) => ({ tile, sureness: reads.get(tile)?.guesses[0]?.confidence ?? 1 })) : null;
          }}
        />
      )}

      {game && !below ? (
        <footer className={s.dock}>
          <div aria-live="polite" className={s.answer}>
            {ending === "draw" && PLAYERS.some((player) => game.riichi[player] || ready.includes(player))
              ? <Button onClick={() => setShowing(true)}>{PLAYERS.some((player) => (game.riichi[player] || ready.includes(player)) && tenpaiHands[player]?.some((tile) => tenpaiUnsure.has(tile))) ? t("Check tiles") : Object.values(tenpaiHands).some((tiles) => tiles.length > 0) ? t("Edit tiles") : t("Add tiles")}</Button>
              : <p>{game.over ? t("Game over") : ending === "draw" ? t("Who was tenpai?") : winner !== null && asks ? t("Did they draw it, or who threw it?") : asks ?? t("How did the hand end?")}</p>}
          </div>
          <span className={s.actions}>
            {game.over ? <>
                <Button look={isSaved ? "primary" : "plain"} onClick={() => start(newGame(game.lastRound))}>{t("New game")}</Button>
                {!isSaved && <Button look="primary" onClick={saveGame}>{t("Save result")}</Button>}
              </>
              : ending === "draw" ? <>
                <Button onClick={() => { setEnding(null); setReady([]); setTenpaiHands({}); setTenpaiUnsure(new Set()); }}>{t("Cancel")}</Button>
                <Button look="primary" onClick={recordNobody}>{t("Record draw")}</Button>
              </>
              : ending === "win" ? <>
                {cleared && <Button onClick={cleared.undo}>{t("Undo clear")}</Button>}
                <Button onClick={() => { if (earlier.length > 0) return dropWinner(); setEnding(null); setWinner(null); setDiscarder(null); setCounted(null); setCleared(null); }}>{t("Cancel")}</Button>
              </>
              : <>
                <Button onClick={() => setEnding("draw")}>{t("Draw")}</Button>
                <Button look="primary" onClick={() => setEnding("win")}>{t("Win")}</Button>
              </>}
          </span>
        </footer>
      ) : <footer className={s.dock}>
        <div aria-live="polite" className={s.answer}>
          {byCount ? (
            asks ? <p>{asks}</p> : <Answer result={worth && { ok: true, score: worth }} missing={counted ? t("Choose the fu") : t("Choose the han")} />
          ) : busy ? (
            <p>{t("Reading your photo…")}</p>
          ) : crowded !== null ? (
            <p>{t("More than four {tile}", { tile: spokenName({ kind: crowded, red: false }) })}</p>
          ) : needsWinner ? (
            <p>{t("Which tile won? Tap it, then “Winning tile”.")}</p>
          ) : left === 0 && reviewing ? (
            <>
              <p>{t("Does it match the photo?")}</p>
              <p className={s.mute}>
                {doubts.length > 0 ? t("Not sure of {count} tiles, marked ?", { count: doubts.length, one: "Not sure of 1 tile, marked ?" })
                  : unsureBonus.flowers.length + unsureBonus.animals.length > 0 ? t("Check the outlined flowers too")
                  : t("Tap a tile to swap it")}
              </p>
            </>
          ) : discards ? (
            <>
              <p>{result?.ok === false && result.problem === "noYaku" ? t("Complete, but no yaku") : t("Not a winning hand")}</p>
              <p className={s.mute}>{t("Best discard: {tile}", { tile: spokenName(discards[0]!.tile) })}</p>
            </>
          ) : adding !== "hand" && left > 0 ? (
            <p>{regional ? HINTS[adding].replaceAll("kan", "kong") : HINTS[adding]}</p>
          ) : asks ? (
            <p>{asks}</p>
          ) : rules === "riichi" ? (
            <Answer result={result} missing={missing} />
          ) : (
            <OutcomeAnswer outcome={outcome} rules={rules} missing={missing} />
          )}
        </div>
        <span className={s.actions}>
          {asks && !byCount && !hidden && crowded === null && !discards && <Button look="primary" onClick={() => showUp("[data-players]")}>{t("Choose")}</Button>}
          {byCount ? null : blank && cleared ? <Button onClick={cleared.undo}>{t("Undo clear")}</Button> : <Button disabled={blank} onClick={clearByHand}>{t("Clear")}</Button>}
          {!byCount && !busy && left === 0 && reviewing && !needsWinner && crowded === null && <Button look="primary" onClick={score}>{t("Score")}</Button>}
          {game === null && !hidden && (outcome?.ok || (result?.ok && left === 0)) && <Button look="primary" onClick={announce}>{t("Show win")}</Button>}
          {canRecord && (
            <Button
              look="primary"
              onClick={record}
            >
              {t("Record")}
            </Button>
          )}
        </span>
      </footer>}
    </div>
    )}

      {cameraOpen && (
        <Suspense>
        <Camera
          deal={deal}
          onClose={() => setCameraOpen(false)}
          seatWind={draft.seatWind}
          onPhoto={(photo, shot) => { setCameraOpen(false); toTable(); void takePhoto(photo, "hand", shot); }}
          onFallBack={() => { flushSync(() => { setCameraOpen(false); toTable(); }); phoneCamera.current?.click(); }}
        />
        </Suspense>
      )}

      {guideOpen && <Suspense><Reference first={guideOpen} onClose={() => setGuideOpen(null)} /></Suspense>}

      {stepsOpen && (
        <Sheet title={t("Install Chombo")} onClose={() => setStepsOpen(false)}>
          <ol className={s.steps}>
            <li>{t("Tap the Share button in your browser.")}</li>
            <li>{t("Choose “Add to Home Screen”.")}</li>
            <li>{t("Tap Add.")}</li>
          </ol>
          <Muted>{t("It then opens full screen and works without a signal. Keep it open for a minute the first time, while it fetches what it needs to read photos.")}</Muted>
        </Sheet>
      )}

      {note !== null && <div className={s.notice} role="status">{note}</div>}
      {note === null && install.update && (
        <div className={s.notice} role="status">
          <span>
            <span>{t("A new version is ready")}</span>
            <span className={s.outside}><OutLink href={NOTES}>{t("What’s new")}</OutLink></span>
          </span>
          <span className={s.actions}>
            <Button onClick={putOff}>{t("Later")}</Button>
            <Button look="primary" onClick={updateNow}>{t("Update")}</Button>
          </span>
        </div>
      )}

      {results && <Suspense><ResultsSheet saving={results.saving} onClose={() => setResults(null)} /></Suspense>}
      {settingsOpen && (
        <Suspense>
        <SettingsSheet
          rules={game ? null : rules} onRules={changeRules} onTame={() => { setSettingsOpen(false); if (!atHome) goHome(); setTaming(true); }}
          onInstall={install.how ? () => { if (install.how === "ask") askToInstall(); else { setSettingsOpen(false); setStepsOpen(true); } } : null}
          style={style} onStyle={changeStyle} voice={voice} onVoice={changeVoice}
          onPreview={(size) => { setSettingsOpen(false); preview(style, size); }}
          onThemes={() => { setSettingsOpen(false); setThemesOpen(true); }}
          onGallery={() => { setSettingsOpen(false); setGalleryOpen(true); }}
          onClose={() => setSettingsOpen(false)}
        />
        </Suspense>
      )}

      {themesOpen && <Suspense><ThemesSheet onClose={() => setThemesOpen(false)} /></Suspense>}
      {galleryOpen && (
        <Suspense>
          <GallerySheet style={style} onStyle={changeStyle} onPlay={preview} onEnding={previewEnding} onClose={() => setGalleryOpen(false)} />
        </Suspense>
      )}
      <Endings won={won} moment={moment} voice={voice} close={close} />
    </>
  );
}

/** What a win is worth to someone who does not get the honba and riichi sticks after all. */
const withoutBonus = (score: Earlier["score"], { honba, sticks }: Game): Earlier["score"] => ({
  ...score, total: score.total - honba * 300 - sticks * 1000,
  payment: score.payment.type === "ron" ? { type: "ron", discarder: score.payment.discarder - honba * 300 } : score.payment,
});

/** The notes of a photo being read, in Hz. */
const CLIMB = [523, 587, 659, 784, 880, 1047, 1175, 1319];

/** Scroll as little as it takes to see something. */
const showUp = (selector: string) => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelector(selector)?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
};

const HINTS: Record<Exclude<Target, "hand">, string> = {
  chi: t("Tap the lowest tile of the run."),
  pon: t("Tap the tile that was called."),
  openKan: t("Tap the tile. For your own four, use Closed."),
  closedKan: t("Tap the tile you hold four of."),
  dora: t("Tap the indicator, not the dora it points to."),
  ura: t("Tap the indicator under the dora indicator."),
};
