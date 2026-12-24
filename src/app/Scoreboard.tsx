import { useState } from "react";
import { canRiichi, PLAYERS, recordAbort, recordDraw, seatWind, toggleRiichi } from "../game/game";
import type { Game, Player } from "../game/game";
import { Button, IconAction, Menu, Muted } from "../ui";
import s from "./app.module.css";
import { useLook, windName } from "./names";
import { formatPoints } from "./words";

const NAMES_KEY = "chombo.names";
const savedNames = (): string[] => {
  try {
    const names: unknown = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "");
    if (Array.isArray(names) && names.length === 4) return names.map(String);
  } catch { /* Nothing saved yet. */ }
  return ["Player 1", "Player 2", "Player 3", "Player 4"];
};

interface ScoreboardProps {
  readonly game: Game;
  readonly canUndo: boolean;
  readonly onPlay: (game: Game) => void;
  /** Someone has just declared riichi. */
  readonly onRiichi: () => void;
  readonly onHandOver: (game: Game) => void;
  readonly onUndo: () => void;
  readonly onEnd: () => void;
}

const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatPoints(Math.abs(value))}`;

export const Scoreboard = ({ game, canUndo, onPlay, onRiichi, onHandOver, onUndo, onEnd }: ScoreboardProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const [names, setNames] = useState(savedNames);
  // While a draw is being recorded, who is ready. Riichi players always are.
  const [ready, setReady] = useState<readonly Player[] | null>(null);
  const isReady = (player: Player) => game.riichi[player] || (ready?.includes(player) ?? false);
  const rename = (player: Player, name: string) => {
    const next = names.map((old, i) => (i === player ? name : old));
    localStorage.setItem(NAMES_KEY, JSON.stringify(next));
    setNames(next);
  };
  const best = Math.max(...game.points);

  return (
    <section aria-label="Game" className={s.board}>
      <div className={s.boardHead}>
        <p>
          <span>{game.over ? "Game over" : `${windName(game.roundWind)} ${game.dealer + 1}`}</span>
          {game.honba > 0 && !game.over && <span className={s.mute}>{game.honba} honba</span>}
          {game.sticks > 0 && <span className={s.mute}>{game.sticks} riichi {game.sticks === 1 ? "stick" : "sticks"}</span>}
        </p>
        <Menu
          items={[
            ...(game.over ? [] : [
              { label: "Draw", onSelect: () => setReady([]) },
              { label: "Aborted hand", onSelect: () => onHandOver(recordAbort(game)) },
            ]),
            { label: "Undo", disabled: !canUndo, onSelect: () => { setReady(null); onUndo(); } },
            { label: "End game", onSelect: onEnd },
          ]}
        >
          <IconAction icon="more" aria-label="Game options" />
        </Menu>
      </div>
      <ol className={s.players}>
        {PLAYERS.map((player) => (
          <li key={player} data-dealer={seatWind(game, player) === 0}>
            <p>{windName(seatWind(game, player))}</p>
            <input
              value={names[player]}
              aria-label={`Name of player ${player + 1}`}
              maxLength={16}
              onChange={(event) => rename(player, event.target.value)}
            />
            <p className={s.points} data-best={game.over && game.points[player] === best}>
              {formatPoints(game.points[player])}
            </p>
            <Muted>{game.change?.[player] ? signed(game.change[player]) : "\u00a0"}</Muted>
            {ready ? (
              <Button
                look={isReady(player) ? "primary" : "plain"}
                aria-pressed={isReady(player)}
                disabled={game.riichi[player]}
                onClick={() => setReady(ready.includes(player) ? ready.filter((p) => p !== player) : [...ready, player])}
              >
                Tenpai
              </Button>
            ) : (
              <Button
                look={game.riichi[player] ? "primary" : "plain"}
                aria-pressed={game.riichi[player]}
                disabled={!canRiichi(game, player)}
                onClick={() => {
                  if (!game.riichi[player]) onRiichi();
                  onPlay(toggleRiichi(game, player));
                }}
              >
                Riichi
              </Button>
            )}
          </li>
        ))}
      </ol>
      {ready && (
        <div className={s.boardHead}>
          <Muted>Tap everyone who was tenpai.</Muted>
          <span className={s.actions}>
            <Button onClick={() => setReady(null)}>Cancel</Button>
            <Button look="primary" onClick={() => { setReady(null); onHandOver(recordDraw(game, PLAYERS.filter(isReady))); }}>
              Record draw
            </Button>
          </span>
        </div>
      )}
    </section>
  );
};
