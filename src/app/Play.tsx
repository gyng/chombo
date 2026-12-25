import { lazy, Suspense, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { Words } from "../board/board";
import type { Show, StyleName } from "../callout/show";
import { planShow } from "../callout/show";
import type { Moment } from "../callout/moment";
import { PLAYERS, seatWind } from "../game/game";
import type { Player } from "../game/game";
import { t } from "../i18n/i18n";
import { chime, clack, dealt } from "../look/feel";
import { changeLook, useLook, windName } from "../look/names";
import { CALL_STYLES, TABLE_COLORS, TABLES } from "../look/table-styles";
import type { CallStyle, TableStyle } from "../look/table-styles";
import { TILE_STYLES } from "../look/tile-styles";
import type { Effect } from "../sound/sound";
import { keyOf, LooseTile, spokenName, TileFace } from "../look/TileFace";
import { rankDiscards } from "../score/discard";
import type { Tile } from "../score/tiles";
import type { Hand } from "../score/types";
import { Mute } from "../sound/Mute";
import { hush, prepare, say, sound, unlockSound } from "../sound/sound";
import type { Voice } from "../sound/sound";
import type { Act } from "../table/table";
import { Button, Dark, IconAction, Menu, Muted } from "../ui";
import { Opening } from "./Opening";
import { Called, landsAt, PACE, spelledAt } from "./Called";
import { still } from "./sticks";
import { cuesOf, FEW } from "./cues";
import type { Call } from "./cues";
import { HandResult } from "./HandResult";
import { changeGraphics, GRAPHICS, stepDown, useGraphics } from "./graphics";
import { shownOf } from "./useEndings";
import { usePlay } from "./usePlay";
import type { Watcher } from "./usePlay";
import s from "./play.module.css";

interface PlayProps {
  readonly style: StyleName;
  readonly voice: Voice;
  /** A win is being shown, so the table waits. */
  readonly covered: boolean;
  readonly celebrate: (show: Show, hand: Hand) => void;
  readonly show: (moment: Moment) => void;
  readonly tileArt: (tile: string) => string;
  readonly onHome: () => void;
}

const DeepTable = lazy(() => import("../board/DeepTable").then((module) => ({ default: module.DeepTable })));

const RIVALS = [t("Duck"), t("Cow"), t("Wolf")];
/** Round the table from this player: themselves, then right, across and left. */
const placeFrom = (me: Player, player: Player) => (player - me + 4) % 4;
const nameOf = (me: Player, player: Player) => [t("You"), ...RIVALS][placeFrom(me, player)]!;

/** What each call style sounds like, besides the slam. Lightning is only for kans, except in a storm. */
const FLARES: Record<CallStyle, readonly Effect[]> = { fire: ["fire", "lightning"], storm: ["lightning"], sakura: ["sparkle"], neon: ["synth"], ink: [] };
const clothVars = (table: TableStyle) => ({ "--near": TABLE_COLORS[table].near, "--far": TABLE_COLORS[table].far }) as CSSProperties;
/** A list to choose from inside a menu. */
const choices = <T extends string>(options: readonly (readonly [T, string])[], chosen: T, choose: (id: T) => void) =>
  options.map(([id, label]) => ({ label: id === chosen ? `✓ ${label}` : label, onSelect: () => choose(id) }));
const CALLED: Record<Call, string> = { chi: t("Chi"), pon: t("Pon"), kan: t("Kan"), riichi: t("Riichi") };
/** Rising for something good, falling for something bad. */
const NOTES = { win: [659, 880, 1109, 1319], call: [880, 1175], turn: [659], furiten: [392, 311], few: [587, 440] } as const;
const LOUD = { win: 0.5, call: 0.38, turn: 0.2, furiten: 0.3, few: 0.3 } as const;

export const Play = ({ style, voice, covered, celebrate, show, tileArt, onHome }: PlayProps) => {
  const look = useLook(), tileStyle = look.tiles, cloth = clothVars(look.table);
  const { chosen, auto } = useGraphics(), level = chosen === "auto" ? auto : chosen;
  // Which level is on the screen, or could not be drawn at all.
  const [drawn, setDrawn] = useState<string | null>(null);
  const [part, setPart] = useState(0.1), [patient, setPatient] = useState(true);
  const deep = level === "flat" || drawn === "broken" ? "off" : drawn === level ? "on" : "coming";
  const [lifted, setLifted] = useState<Tile | null>(null);
  const [declaring, setDeclaring] = useState(false);
  const [hinting, setHinting] = useState(false);
  const [said, setSaid] = useState<{ readonly by: Player; readonly call: Call; readonly key: number; readonly sample: boolean } | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 1500);
    return () => clearTimeout(timer);
  }, [said]);

  /** Lettering, voice and noise. A sample is only for show, so no tiles land. */
  const callOut = (what: Call, by: Player, calls: CallStyle, sample: boolean) => {
    setSaid({ by, call: what, key: Date.now(), sample });
    // The voice comes once every letter is down.
    const spelled = spelledAt(what);
    for (let at = 0.12; at <= spelled + 0.001; at += PACE) void sound(voice, "bang", { chi: 0.1, pon: 0.18, kan: 0.26, riichi: 0.3 }[what], at);
    void say(voice, what, spelled);
    // The noise is for when the tiles hit the table. In 3D the table clicks by itself.
    const lands = sample || still() ? 0 : landsAt(what);
    if (what !== "chi") void sound(voice, "slam", { pon: 0.28, kan: 0.45, riichi: 0.55 }[what], lands);
    for (const effect of FLARES[calls]) if (effect !== "lightning" || calls === "storm" || what === "kan") void sound(voice, effect, { chi: 0.12, pon: 0.2, kan: 0.32, riichi: 0.32 }[what], lands);
    if (deep !== "on" && !sample) clack(what === "chi" ? "tile" : "table", 1, lands);
  };
  const watch: Watcher = (before, after, by, did) => {
    const { call, dora, drew, ask } = cuesOf(before, after, by, did), flat = deep !== "on";
    // On the table in 3D, tiles click when they land. This player's own hand is never on it.
    if (did.do === "discard" && flat) clack("tile", 0.5);
    if (drew === "me") clack("tile", 0.3, 0.05); else if (drew === "other" && flat) clack("tile", 0.12, 0.05);
    if (ask) chime(NOTES[ask], LOUD[ask]);
    if (dora) { clack("tile", 0.7, 0.1); void sound(voice, "sparkle", 0.35); }
    if (call) {
      callOut(call.what, call.by, look.calls, false);
    }
    if (by === after.me || after.turn !== before.turn) { setLifted(null); setDeclaring(false); }
    if (!after.ending || before.ending) return;
    const { ending, shown } = after.ending, { game, me } = after;
    // The win screen does the talking from here.
    hush();
    if (ending.how === "win") {
      const shows = ending.wins.map(({ score }, i) => planShow(score, ending.from === null ? "tsumo" : "ron", i === 0 ? before.game.honba : 0, i === 0 ? before.game.sticks : 0, style));
      if (ending.wins.length === 1) return celebrate(shows[0]!, ending.wins[0]!.hand);
      return show({ for: "wins", from: nameOf(me, ending.from!), tileUrl: null, winners: ending.wins.map(({ winner, hand }, i) => ({ name: nameOf(me, winner), show: shows[i]!, hand })) });
    }
    if (ending.how === "abort") return show({ for: "abort", tileUrl: tileArt("1z") });
    show({
      for: "draw", tileUrl: tileArt("1z"),
      players: PLAYERS.map((player) => ({ player, name: nameOf(me, player), ready: ending.ready.includes(player), change: game.change?.[player] ?? 0, shown: shown[player] ? shownOf(shown[player]) : undefined })),
    });
  };
  // Only for the first time, and never so long that a slow line keeps anybody from playing on the flat table.
  const loading = deep === "coming" && drawn === null && patient;
  const { view, send, next, begin, leave } = usePlay(covered || loading, watch);
  const started = view !== null;
  useEffect(() => {
    if (!started) { void import("../board/DeepTable"); return; }
    const timer = setTimeout(() => setPatient(false), 9000);
    return () => clearTimeout(timer);
  }, [started]);
  const deals = (start: () => void) => { unlockSound(); prepare(voice, ["chi", "pon", "kan", "riichi"], ["slam", "bang", "sparkle", ...FLARES[look.calls]]); dealt(); setLifted(null); setDeclaring(false); start(); };

  const lengths = [
    { label: t("East only"), onSelect: () => deals(() => begin(0)) },
    { label: t("East and South"), onSelect: () => deals(() => begin(1)) },
  ];
  const top = (
    <header className={s.top}>
      <IconAction icon="left" aria-label={t("Home")} onClick={onHome} />
      {view && (
        <span className={s.dora} role="img" aria-label={t("Dora indicators") + ": " + view.dora.map(spokenName).join(", ")}>
          {view.dora.map((tile, i) => <span key={i}><TileFace tile={tile} /></span>)}
        </span>
      )}
      <span className={s.tools}>
        <Mute />
        {view && <Menu items={[
          { label: hinting ? t("Hide hints") : t("Show hints"), onSelect: () => setHinting(!hinting) },
          { label: t("Graphics"), items: choices(GRAPHICS, chosen, (id) => { setDrawn(null); changeGraphics(id); }) },
          { label: t("Tiles"), items: choices(TILE_STYLES, look.tiles, (tiles) => changeLook({ tiles })) },
          { label: t("Table"), items: choices(TABLES, look.table, (table) => changeLook({ table })) },
          // Shown at once, because the next real call may be a while.
          { label: t("Calls"), items: choices(CALL_STYLES, look.calls, (calls) => { unlockSound(); changeLook({ calls }); callOut("pon", view.me, calls, true); }) },
          { label: t("New game"), items: lengths },
          { label: t("Leave the game"), onSelect: () => { leave(); onHome(); } },
        ]}><IconAction icon="more" aria-label={t("Menu")} /></Menu>}
      </span>
    </header>
  );
  if (!view) {
    return (
      <Dark><main className={s.play} style={cloth} data-empty>
        {top}
        <section className={s.begin}>
          <h2>{t("Play mahjong")}</h2>
          <Muted>{t("Riichi against three computer players. They can’t see your tiles.")}</Muted>
          {lengths.map(({ label, onSelect }, i) => <Button key={label} big look={i === 0 ? "primary" : "plain"} onClick={onSelect}>{label}</Button>)}
        </section>
      </main></Dark>
    );
  }

  const { me, game, tiles, drew, may, players, offered, turn, ending } = view;
  const throwable = may.filter((one) => one.do === "discard");
  const canThrow = (tile: Tile) => throwable.some((one) => one.tile.kind === tile.kind && one.tile.red === tile.red && (!declaring || one.riichi));
  const others = may.filter((one) => one.do !== "discard");
  const canDeclare = throwable.some(({ riichi }) => riichi);
  const best = hinting && throwable.length > 1 ? rankDiscards(
    tiles, players[me].melds, view.dora, { seatWind: seatWind(game, me), roundWind: game.roundWind },
    players.flatMap(({ melds, pond }, player) => [...(player === me ? [] : melds.flatMap((meld) => meld.tiles)), ...pond.filter(({ calledBy }) => calledBy === null).map(({ tile }) => tile)]),
  ).find(({ tile }) => canThrow(tile)) : undefined;

  /** One tap lifts a tile and the next throws it, so a slip costs nothing. */
  const tap = (tile: Tile) => {
    if (!canThrow(tile)) return setLifted(null);
    if (lifted !== tile) { clack("tile", 0.2); return setLifted(tile); }
    unlockSound();
    send({ do: "discard", tile, ...(declaring && { riichi: true as const }) });
  };
  const answer = (one: Act) => { unlockSound(); send(one); };
  const labelOf = (one: Act): string => one.do === "tsumo" ? t("Tsumo") : one.do === "ron" ? t("Ron") : one.do === "pass" ? t("Skip")
    : one.do === "nineOrphans" ? t("Redeal") : one.do === "chi" ? t("Chi") : one.do === "pon" ? t("Pon") : t("Kan");

  const status = turn === me ? (declaring ? t("Choose a tile to declare with") : lifted ? t("Tap it again to throw it") : view.furiten ? t("Furiten: you can only win by tsumo") : t("Your turn"))
    : offered && others.length > 0 ? t("{who} threw {tile}", { who: nameOf(me, offered.from), tile: spokenName(offered.tile) })
    : turn !== null ? t("{who} is thinking…", { who: nameOf(me, turn) }) : "";

  const middle = [
    `${windName(game.roundWind)} ${game.dealer + 1}`, t("{count} left", { count: view.left }),
    ...(game.honba > 0 ? [t("{honba} honba", { honba: game.honba })] : []),
    ...(game.sticks > 0 ? [t("{count} sticks", { count: game.sticks, one: "{count} stick" })] : []),
  ];
  const few = view.left <= FEW, words: Words = {
    middle, few, turn: turn === null ? null : placeFrom(me, turn),
    seats: PLAYERS.toSorted((a, b) => placeFrom(me, a) - placeFrom(me, b)).map((player) => ({
      wind: windName(seatWind(game, player)), points: game.points[player].toLocaleString("en"), dealer: game.dealer === player, riichi: players[player].riichi,
    })),
  };

  return (
    <Dark><main className={s.play} style={cloth} data-deep={deep}>
      {level !== "flat" && deep !== "off" && (
        <Suspense>
          <DeepTable
            view={view} words={words} tiles={tileStyle} level={level} table={look.table} calls={look.calls} said={said && { ...said, seat: placeFrom(me, said.by) }} over="[data-board]" className={s.deep}
            onReady={() => setDrawn(level)} onBroken={() => setDrawn("broken")} onSlow={stepDown} onProgress={setPart}
          />
        </Suspense>
      )}
      {level !== "flat" && <Opening part={part} done={!loading} />}
      {top}
      <div className={s.board} data-board>
        <div className={s.middle}>
          <b>{middle[0]}</b>
          {middle.slice(1).map((text, i) => <span key={i} data-few={i === 0 && few}>{text}</span>)}
        </div>
        {PLAYERS.filter((player) => player !== me).map((player) => (
          <small key={player} className={s.name} data-place={placeFrom(me, player)} data-name aria-hidden="true">{nameOf(me, player)}</small>
        ))}
        {PLAYERS.map((player) => {
          const { held, melds, pond, riichi } = players[player], place = placeFrom(me, player), shown = ending?.shown[player];
          // The set just called. A kan may be a tile added to an older pon.
          const slams = !said || said.sample || said.by !== player || said.call === "riichi" ? -1 : said.call === "kan" ? melds.findLastIndex(({ tiles }) => tiles.length === 4) : melds.length - 1;
          return (
            <section
              key={player} className={s.seat} style={{ "--turn": `${place * -90}deg` } as CSSProperties} data-turn={turn === player}
              aria-label={`${nameOf(me, player)}, ${windName(seatWind(game, player))}, ${t("{count} points", { count: game.points[player], one: "{count} point" })}`}
            >
              <div className={s.who} aria-hidden="true">
                <span data-dealer={game.dealer === player}>{windName(seatWind(game, player))}</span>
                <b>{game.points[player].toLocaleString("en")}</b>
                {riichi && <i />}
              </div>
              <ol className={s.pond} aria-label={t("Discards")}>
                {pond.map(({ tile, riichi: declared, calledBy }, i) => (
                  <li
                    key={i} aria-label={spokenName(tile)} data-riichi={declared} data-taken={calledBy !== null}
                    data-new={offered?.from === player && i === pond.length - 1}
                    style={{ gridRow: Math.min(3, Math.floor(i / 6) + 1), gridColumn: i < 18 ? (i % 6) + 1 : i - 11 }}
                  ><TileFace tile={tile} /></li>
                ))}
              </ol>
              <div className={s.edge}>
                {place > 0 && (shown
                  ? <span className={s.set} data-hand-of>{shown.map((tile, i) => <span key={i}><TileFace tile={tile} /></span>)}</span>
                  : <span className={s.set} data-hand-of role="img" aria-label={t("{count} tiles", { count: held, one: "{count} tile" })}>{Array.from({ length: held }, (_, i) => <i key={i} />)}</span>)}
                {melds.map((meld, i) => (
                  <span key={i} className={s.set} data-meld={meld.type} data-slams={i === slams} style={{ order: -i }}>{meld.tiles.map((tile, at) =>
                    <span key={at} data-called={meld.called?.kind === tile.kind && at === 0}><TileFace tile={tile} /></span>)}</span>
                ))}
              </div>
            </section>
          );
        })}
        {said && <Called key={said.key} call={said.call} text={CALLED[said.call]} place={placeFrom(me, said.by)} style={look.calls} />}
        {!ending && !loading && (
          <strong key={`${game.roundWind} ${game.dealer} ${game.honba}`} className={s.round} aria-hidden="true">
            {middle[0]}<small>{game.dealer === me ? t("You deal") : t("{who} deals", { who: nameOf(me, game.dealer) })}</small>
          </strong>
        )}
      </div>

      {ending && !covered ? (
        <HandResult game={game} ending={ending.ending} me={me} nameOf={(player) => nameOf(me, player)} voice={voice}>
          {game.over
            ? <Menu items={lengths}><Button big look="primary">{t("Play again")}</Button></Menu>
            : <Button big look="primary" onClick={() => deals(next)}>{t("Next hand")}</Button>}
        </HandResult>
      ) : (
        <section className={s.mine} aria-label={t("Your hand")}>
          <div className={s.bar}>
            <p role="status" data-warn={view.furiten}>{best && !lifted && !declaring ? t("Hint: throw {tile}", { tile: spokenName(best.tile) }) : status}</p>
            <div className={s.answers}>
              {canDeclare && <Button look={declaring ? "plain" : "primary"} onClick={() => { setLifted(null); setDeclaring(!declaring); }}>{declaring ? t("Cancel") : t("Riichi")}</Button>}
              {others.map((one, i) => (
                <Button key={i} data-win={one.do === "ron" || one.do === "tsumo"} look={one.do === "pass" || one.do === "nineOrphans" ? "plain" : "primary"} onClick={() => answer(one)}>
                  {labelOf(one)}
                  {"using" in one && others.filter((other) => other.do === one.do).length > 1 && (
                    <span className={s.using} aria-label={one.using.map(spokenName).join(", ")}>{one.using.map((tile, at) => <span key={at}><TileFace tile={tile} /></span>)}</span>
                  )}
                </Button>
              ))}
            </div>
          </div>
          <div className={s.hand} data-hand data-loose>
            {tiles.map((tile) => (
              <LooseTile
                key={keyOf(tile)} tile={tile} note={tile === drew ? t("just drawn") : undefined}
                data-lifted={lifted === tile} data-drew={tile === drew} data-best={best?.tile === tile} aria-pressed={lifted === tile}
                data-off={throwable.length > 0 && !canThrow(tile)} onClick={() => tap(tile)}
              />
            ))}
          </div>
        </section>
      )}
    </main></Dark>
  );
};
