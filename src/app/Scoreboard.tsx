import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { canRiichi, PLAYERS, placeOf, seatWind, toggleRiichi } from "../game/game";
import type { Game, Player, PlayedHand } from "../game/game";
import { Button, Grid, IconAction, Menu, Muted, Sheet } from "../ui";
import s from "./board.module.css";
import { clack } from "./feel";
import { useLook, windName } from "./names";
import { LANDS, slide, still } from "./sticks";
import { formatPoints } from "./words";

const NAMES_KEY = "chombo.names";
const savedNames = (): string[] => {
  try {
    const names: unknown = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "");
    if (Array.isArray(names) && names.length === 4) return names.map(String);
  } catch { /* Nothing saved yet. */ }
  return ["Player 1", "Player 2", "Player 3", "Player 4"];
};

const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatPoints(Math.abs(value))}`;
const PLACES = ["1st", "2nd", "3rd", "4th"];

/** What the seats are for right now. */
export type Asking =
  | { readonly for: "riichi" }
  | { readonly for: "tenpai"; readonly ready: readonly Player[]; readonly onChange: (ready: readonly Player[]) => void }
  | {
    readonly for: "win"; readonly winner: Player | null;
    /** Who the winning tile came from: the winner, if they drew it. */
    readonly source: Player | null;
    readonly onWinner: (player: Player) => void; readonly onSource: (player: Player) => void;
    readonly onChange: () => void;
  };

interface ScoreboardProps {
  readonly game: Game;
  readonly hands: readonly PlayedHand[];
  /** Four seats around the table, rather than one row. */
  readonly big: boolean;
  readonly asking: Asking;
  /** Something is in front, so keep the news for when it has gone. */
  readonly covered: boolean;
  readonly canUndo: boolean;
  readonly onPlay: (game: Game) => void;
  /** Someone has just declared riichi. */
  readonly onRiichi: () => void;
  readonly onAbort: () => void;
  readonly onUndo: () => void;
  readonly onEnd: () => void;
}

/** Counts from the old number to the new one, as the sticks arrive. */
const Count = ({ value }: { readonly value: number }) => {
  const place = useRef<HTMLSpanElement>(null), before = useRef(value);
  useLayoutEffect(() => {
    const from = before.current, shown = place.current!;
    before.current = value;
    if (from === value || still()) return;
    const start = performance.now() + (Math.abs(value - from) > 1000 ? LANDS * 0.7 : 0);
    let frame = 0;
    const tick = (now: number) => {
      const done = Math.min(1, Math.max(0, (now - start) / 700));
      shown.textContent = formatPoints(Math.round((from + (value - from) * (1 - (1 - done) ** 3)) / 100) * 100);
      if (done < 1) frame = requestAnimationFrame(tick);
    };
    tick(performance.now());
    return () => { cancelAnimationFrame(frame); shown.textContent = formatPoints(value); };
  }, [value]);
  return <span ref={place}>{formatPoints(value)}</span>;
};

export const Scoreboard = ({ game: latest, hands, big, asking, covered, canUndo, onPlay, onRiichi, onAbort, onUndo, onEnd }: ScoreboardProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const [names, setNames] = useState(savedNames);
  const [listed, setListed] = useState(false);
  /** Whose points the others are measured against. */
  const [against, setAgainst] = useState<Player | null>(null);
  // Points move once the win has been celebrated, where they can be seen.
  const [game, setGame] = useState(latest);
  if (!covered && game !== latest) {
    setGame(latest);
    setAgainst(null);
  }
  const rename = (player: Player, name: string) => {
    const next = names.map((old, i) => (i === player ? name : old));
    localStorage.setItem(NAMES_KEY, JSON.stringify(next));
    setNames(next);
  };

  const board = useRef<HTMLElement>(null), before = useRef(game);
  useEffect(() => {
    const old = before.current;
    before.current = game;
    if (old === game) return;
    const at = (player: Player) => board.current!.querySelector(`[data-player="${player}"]`)!;
    const moved = PLAYERS.map((player) => game.points[player] - old.points[player]);
    const winners = PLAYERS.filter((player) => moved[player]! > 0);
    if (PLAYERS.some((player) => game.riichi[player] && !old.riichi[player])) clack("table", 1, 0.18);
    if (winners.length === 0) return;
    for (const player of PLAYERS) {
      const lost = -moved[player]!;
      if (lost <= 0) continue;
      const each = Math.min(6, Math.ceil(lost / 2000 / winners.length));
      for (const winner of winners) slide(at(player), at(winner), each);
    }
    const pot = old.sticks - game.sticks;
    // A riichi taken back also shrinks the pot, but nobody loses by it.
    if (pot > 0 && game.riichi.every((declared) => !declared)) slide(board.current!.querySelector("[data-pot]")!, at(winners[0]!), Math.min(4, pot), 160);
  }, [game]);

  const best = game.over ? PLAYERS.find((player) => placeOf(game, player) === 0) : null;
  const noteFor = (player: Player): { text: string; strong?: boolean } => {
    if (against !== null) return { text: player === against ? "Gap" : signed(game.points[player] - game.points[against]) };
    if (game.over) return { text: PLACES[placeOf(game, player)]!, strong: true };
    if (asking.for === "win" && asking.winner !== null) {
      if (player === asking.winner) return { text: asking.source === null ? "Won" : asking.source === player ? "Tsumo" : "Ron", strong: true };
      return { text: player === asking.source ? "Pays" : asking.source === asking.winner ? "Pays" : "" };
    }
    // The stick lies here instead.
    const change = asking.for === "win" || game.riichi[player] ? 0 : game.change?.[player] ?? 0;
    return { text: change ? signed(change) : "", strong: change > 0 };
  };
  const buttonFor = (player: Player) => {
    if (game.over) return null;
    if (asking.for === "tenpai") {
      const declared = game.riichi[player], ready = declared || asking.ready.includes(player);
      return (
        <Button
          look={ready ? "primary" : "plain"} aria-pressed={ready} disabled={declared}
          onClick={() => asking.onChange(asking.ready.includes(player) ? asking.ready.filter((p) => p !== player) : [...asking.ready, player])}
        >
          Tenpai
        </Button>
      );
    }
    if (asking.for === "win" && asking.winner === null) return <Button onClick={() => asking.onWinner(player)}>Won</Button>;
    if (asking.for === "win" && asking.source === null) {
      return <Button look={player === asking.winner ? "primary" : "plain"} onClick={() => asking.onSource(player)}>{player === asking.winner ? "Drew it" : "Threw it"}</Button>;
    }
    return (
      <Button
        look={game.riichi[player] ? "primary" : "plain"} aria-pressed={game.riichi[player]} disabled={!canRiichi(game, player)}
        onClick={() => {
          if (!game.riichi[player]) onRiichi();
          onPlay(toggleRiichi(game, player));
        }}
      >
        Riichi
      </Button>
    );
  };
  const hand = `${windName(game.roundWind)} ${game.dealer + 1}`;

  return (
    <section ref={board} aria-label="Game" className={s.board} data-big={big}>
      <div className={s.seats} data-players>
        <ol>
          {PLAYERS.map((player) => {
            const note = noteFor(player);
            return (
              <li
                key={player} className={s.seat} data-player={player} data-dealer={seatWind(game, player) === 0}
                data-won={best === player}
              >
                <p className={s.wind}>{windName(seatWind(game, player))}</p>
                <input
                  value={names[player]}
                  aria-label={`Name of player ${player + 1}`}
                  maxLength={16}
                  onChange={(event) => rename(player, event.target.value)}
                />
                <button type="button" className={s.points} aria-pressed={against === player} onClick={() => setAgainst(against === player ? null : player)}>
                  <Count value={game.points[player]} />
                </button>
                <p className={s.note} data-strong={note.strong ?? false}>{note.text ? <span key={note.text}>{note.text}</span> : game.riichi[player] && <i className={s.stick} aria-hidden="true" />}</p>
                {buttonFor(player)}
              </li>
            );
          })}
        </ol>
        <div className={s.centre}>
          <strong><span key={hand}>{game.over ? "Game over" : hand}</span></strong>
          {!game.over && <span>{game.honba} honba</span>}
          {!game.over && <span className={s.pot} data-pot><span className={s.stick} aria-hidden="true" />{game.sticks} {game.sticks === 1 ? "stick" : "sticks"}</span>}
        </div>
        <span className={s.options}>
          <Menu
            items={[
              { label: "Undo", disabled: !canUndo, onSelect: onUndo },
              { label: "Hands so far", disabled: hands.length === 0, onSelect: () => setListed(true) },
              ...(game.over ? [] : [{ label: "Aborted hand", onSelect: onAbort }]),
              { label: "End game", onSelect: onEnd },
            ]}
          >
            <IconAction icon="more" aria-label="Game options" />
          </Menu>
        </span>
      </div>
      {asking.for === "win" && asking.winner !== null && !big && (
        <div className={s.ask}>
          <p>
            {asking.source === null ? names[asking.winner]
              : asking.source === asking.winner ? `${names[asking.winner]} by tsumo`
              : `${names[asking.winner]} from ${names[asking.source]}`}
          </p>
          <Button onClick={asking.onChange}>Change</Button>
        </div>
      )}
      {/* Always there, so the table stays put from step to step. */}
      {big && (
        <div className={s.hint}>
          {asking.for === "riichi" && hands.length === 0 && <Muted>Tap a name to change it, or somebody’s points to see the gaps.</Muted>}
        </div>
      )}
      {listed && (
        <Sheet title="Hands so far" onClose={() => setListed(false)}>
          <Grid
            label="Hands so far" columns={["", ...names]}
            rows={hands.map(({ roundWind, dealer, honba, change }) => [
              `${windName(roundWind)} ${dealer + 1}${honba ? `, ${honba} honba` : ""}`, ...change.map((value) => (value === 0 ? "–" : signed(value))),
            ])}
          />
        </Sheet>
      )}
    </section>
  );
};
