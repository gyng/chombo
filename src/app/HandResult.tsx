import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { PLAYERS, placeOf } from "../game/game";
import type { Game, Player } from "../game/game";
import { t } from "../i18n/i18n";
import { chime } from "../look/feel";
import { amount } from "../look/names";
import { signed } from "../look/words";
import { sound } from "../sound/sound";
import type { Voice } from "../sound/sound";
import type { Ending } from "../table/table";
import { Count } from "./Count";
import { PLACES } from "./players";
import { slide } from "./sticks";
import s from "./play.module.css";

interface HandResultProps {
  readonly game: Game;
  readonly ending: Ending;
  readonly me: Player;
  readonly nameOf: (player: Player) => string;
  readonly voice: Voice;
  /** What to do next. */
  readonly children: ReactNode;
}

/** How a hand against the computer came out. The sticks change hands as it appears. */
export const HandResult = ({ game, ending, me, nameOf, voice, children }: HandResultProps) => {
  const list = useRef<HTMLOListElement>(null), place = placeOf(game, me);
  const latest = useRef({ game, place, voice });
  useEffect(() => {
    const { game, place, voice } = latest.current, moved = PLAYERS.map((player) => game.change?.[player] ?? 0);
    const at = (player: Player) => list.current!.querySelector(`[data-player="${player}"]`)!, winners = PLAYERS.filter((player) => moved[player]! > 0);
    for (const player of PLAYERS) if (moved[player]! < 0) for (const winner of winners) slide(at(player), at(winner), Math.min(5, Math.ceil(-moved[player]! / 2000 / winners.length)));
    if (!game.over) return;
    if (place === 0) { chime([523, 659, 784, 1047], 0.45); void sound(voice, "fanfare", 0.5); }
    else if (place === 1) { chime([523, 659, 784], 0.4); void sound(voice, "applause", 0.4); }
    else chime([440, 392, 330], 0.35);
  }, []);
  return (
    <section className={s.result} aria-label={t("Points")}>
      <h2>
        {game.over && <strong data-first={place === 0}>{t("You came {place}", { place: PLACES[place]! })}</strong>}
        {ending.how === "win"
          ? ending.wins.map(({ winner, score }) => <span key={winner}>{nameOf(winner)} · {score.yakuman.length > 0 ? t("Yakuman") : `${amount(score.han, "han")} ${amount(score.fu, "fu")}`}</span>)
          : <span>{ending.how === "draw" ? t("Exhaustive draw") : t("Aborted hand")}</span>}
      </h2>
      <ol ref={list}>
        {PLAYERS.toSorted((a, b) => placeOf(game, a) - placeOf(game, b)).map((player) => (
          <li key={player} data-player={player} data-me={player === me} data-first={game.over && placeOf(game, player) === 0}>
            <small>{PLACES[placeOf(game, player)]}</small>
            <span>{nameOf(player)}</span>
            <em data-up={(game.change?.[player] ?? 0) > 0}>{signed(game.change?.[player] ?? 0)}</em>
            <b><Count value={game.points[player]} first={game.points[player] - (game.change?.[player] ?? 0)} /></b>
          </li>
        ))}
      </ol>
      {children}
    </section>
  );
};
