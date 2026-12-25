import { lazy, Suspense, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { Words } from "../board/board";
import type { Show, StyleName } from "../callout/show";
import { planShow } from "../callout/show";
import type { Moment } from "../callout/moment";
import { PLAYERS, placeOf, seatWind } from "../game/game";
import type { Player } from "../game/game";
import { t } from "../i18n/i18n";
import { clack, dealt } from "../look/feel";
import { amount, useLook, windName } from "../look/names";
import { signed } from "../look/words";
import { keyOf, LooseTile, spokenName, TileFace } from "../look/TileFace";
import { rankDiscards } from "../score/discard";
import type { Tile } from "../score/tiles";
import type { Hand } from "../score/types";
import { Mute } from "../sound/Mute";
import { say, sound, unlockSound } from "../sound/sound";
import type { Voice } from "../sound/sound";
import type { Act } from "../table/table";
import { Button, Dark, IconAction, Menu, Muted } from "../ui";
import { Opening } from "./Opening";
import { PLACES } from "./players";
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

const calledAs = (did: Act): string | null =>
  did.do === "chi" ? t("Chi") : did.do === "pon" ? t("Pon")
  : did.do === "openKan" || did.do === "closedKan" || did.do === "addedKan" ? t("Kan")
  : did.do === "discard" && did.riichi ? t("Riichi") : null;

export const Play = ({ style, voice, covered, celebrate, show, tileArt, onHome }: PlayProps) => {
  const { tiles: tileStyle } = useLook();
  const { chosen, auto } = useGraphics(), level = chosen === "auto" ? auto : chosen;
  // Which level is on the screen, or could not be drawn at all.
  const [drawn, setDrawn] = useState<string | null>(null);
  const [part, setPart] = useState(0.1), [patient, setPatient] = useState(true);
  const deep = level === "flat" || drawn === "broken" ? "off" : drawn === level ? "on" : "coming";
  const [lifted, setLifted] = useState<Tile | null>(null);
  const [declaring, setDeclaring] = useState(false);
  const [hinting, setHinting] = useState(false);
  const [said, setSaid] = useState<{ readonly by: Player; readonly text: string; readonly hard: boolean; readonly key: number } | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 1100);
    return () => clearTimeout(timer);
  }, [said]);

  const watch: Watcher = (before, after, by, did) => {
    // On the table in 3D, tiles click when they land.
    if (did.do === "discard" && deep !== "on") clack("tile", 0.5);
    // An offer is only taken once everybody has answered, so go by what is on the table.
    const melds = PLAYERS.find((player) => after.players[player].melds.length > before.players[player].melds.length);
    const text = did.do === "discard" ? calledAs(did) : melds === undefined ? (did.do === "addedKan" ? t("Kan") : null)
      : calledAs({ do: after.players[melds].melds.at(-1)!.type, using: [] } as unknown as Act) ?? t("Kan");
    if (text) {
      setSaid({ by: did.do === "discard" ? by : melds ?? by, text, hard: did.do === "discard", key: Date.now() });
      if (did.do === "discard") { void sound(voice, "slam"); void say(voice, "riichi"); } else clack("tile", 1);
    }
    if (by === after.me || after.turn !== before.turn) { setLifted(null); setDeclaring(false); }
    if (!after.ending || before.ending) return;
    const { ending, shown } = after.ending, { game, me } = after;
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
  const deals = (start: () => void) => { unlockSound(); dealt(); setLifted(null); setDeclaring(false); start(); };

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
          { label: t("Graphics"), items: GRAPHICS.map(([id, label]) => ({ label: id === chosen ? `✓ ${label}` : label, onSelect: () => { setDrawn(null); changeGraphics(id); } })) },
          { label: t("New game"), items: lengths },
          { label: t("Leave the game"), onSelect: () => { leave(); onHome(); } },
        ]}><IconAction icon="more" aria-label={t("Menu")} /></Menu>}
      </span>
    </header>
  );
  if (!view) {
    return (
      <Dark><main className={s.play} data-empty>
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
  const words: Words = {
    middle, turn: turn === null ? null : placeFrom(me, turn),
    seats: PLAYERS.toSorted((a, b) => placeFrom(me, a) - placeFrom(me, b)).map((player) => ({
      wind: windName(seatWind(game, player)), points: game.points[player].toLocaleString("en"), dealer: game.dealer === player, riichi: players[player].riichi,
    })),
  };

  return (
    <Dark><main className={s.play} data-deep={deep}>
      {level !== "flat" && deep !== "off" && (
        <Suspense>
          <DeepTable
            view={view} words={words} tiles={tileStyle} level={level} said={said && { seat: placeFrom(me, said.by), hard: said.hard, key: said.key }} over="[data-board]" className={s.deep}
            onReady={() => setDrawn(level)} onBroken={() => setDrawn("broken")} onSlow={stepDown} onProgress={setPart}
          />
        </Suspense>
      )}
      {level !== "flat" && <Opening part={part} done={!loading} />}
      {top}
      <div className={s.board} data-board>
        <div className={s.middle}>
          <b>{middle[0]}</b>
          {middle.slice(1).map((text) => <span key={text}>{text}</span>)}
        </div>
        {PLAYERS.filter((player) => player !== me).map((player) => (
          <small key={player} className={s.name} data-place={placeFrom(me, player)} data-name aria-hidden="true">{nameOf(me, player)}</small>
        ))}
        {PLAYERS.map((player) => {
          const { held, melds, pond, riichi } = players[player], place = placeFrom(me, player), shown = ending?.shown[player];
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
                  ? <span className={s.set}>{shown.map((tile, i) => <span key={i}><TileFace tile={tile} /></span>)}</span>
                  : <span className={s.set} role="img" aria-label={t("{count} tiles", { count: held, one: "{count} tile" })}>{Array.from({ length: held }, (_, i) => <i key={i} />)}</span>)}
                {melds.map((meld, i) => (
                  <span key={i} className={s.set}>{meld.tiles.map((tile, at) =>
                    <span key={at} data-called={meld.called?.kind === tile.kind && at === 0}><TileFace tile={tile} /></span>)}</span>
                ))}
              </div>
            </section>
          );
        })}
        {said && <strong key={said.key} className={s.said} data-place={placeFrom(me, said.by)}>{said.text}</strong>}
      </div>

      {ending && !covered ? (
        <section className={s.result} aria-label={t("Points")}>
          <h2>{ending.ending.how === "win"
            ? ending.ending.wins.map(({ winner, score }) => <span key={winner}>{nameOf(me, winner)} · {score.yakuman.length > 0 ? t("Yakuman") : `${amount(score.han, "han")} ${amount(score.fu, "fu")}`}</span>)
            : ending.ending.how === "draw" ? t("Exhaustive draw") : t("Aborted hand")}</h2>
          <ol>
            {PLAYERS.toSorted((a, b) => placeOf(game, a) - placeOf(game, b)).map((player) => (
              <li key={player} data-me={player === me}>
                <small>{PLACES[placeOf(game, player)]}</small>
                <span>{nameOf(me, player)}</span>
                <em data-up={(game.change?.[player] ?? 0) > 0}>{signed(game.change?.[player] ?? 0)}</em>
                <b>{game.points[player].toLocaleString("en")}</b>
              </li>
            ))}
          </ol>
          {game.over
            ? <Menu items={lengths}><Button big look="primary">{t("Play again")}</Button></Menu>
            : <Button big look="primary" onClick={() => deals(next)}>{t("Next hand")}</Button>}
        </section>
      ) : (
        <section className={s.mine} aria-label={t("Your hand")}>
          <div className={s.bar}>
            <p role="status">{best && !lifted && !declaring ? t("Hint: throw {tile}", { tile: spokenName(best.tile) }) : status}</p>
            <div className={s.answers}>
              {canDeclare && <Button look={declaring ? "plain" : "primary"} onClick={() => { setLifted(null); setDeclaring(!declaring); }}>{declaring ? t("Cancel") : t("Riichi")}</Button>}
              {others.map((one, i) => (
                <Button key={i} look={one.do === "pass" || one.do === "nineOrphans" ? "plain" : "primary"} onClick={() => answer(one)}>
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
