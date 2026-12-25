import { t } from "../i18n/i18n";
import { useState } from "react";
import type { Replay, Seat } from "../replay/replay";
import type { Wind } from "../score/tiles";
import s from "./app.module.css";
import { spokenName, TileFace } from "../look/TileFace";
import { IconAction, Muted, Slider, Title } from "../ui";
import { WINDS } from "../look/words";

interface ReplayViewProps {
  readonly replay: Replay;
  /** The winner's seat, which the rest are counted from. */
  readonly seatWind: Wind;
}

/** Step through the discards in the order they were made. */
export const ReplayView = ({ replay: { moves, orders, win, discarder }, seatWind }: ReplayViewProps) => {
  const [step, setStep] = useState(moves.length);
  const windOf = (seat: Seat) => WINDS[(seatWind + seat) % 4]!;
  const seatOf = (wind: number) => ((wind - seatWind + 4) % 4) as Seat;
  const last = moves[step - 1];
  const told = !last
    ? t("Start of the hand")
    : [
      t(last.riichi ? "{who} discards {tile} and declares riichi" : "{who} discards {tile}", { who: windOf(last.seat), tile: last.tile ? spokenName(last.tile) : t("a tile") }),
      ...(last.calledBy === undefined ? [] : [t("called by {who}", { who: windOf(last.calledBy) })]),
    ].join(", ");
  const ending = win === "tsumo" ? t("{who} wins by tsumo", { who: windOf(0) }) : t("{who} wins from {from}", { who: windOf(0), from: windOf(discarder!) });
  return (
    <section aria-label={t("Replay")}>
      <Title>{t("Replay")}</Title>
      <div className={s.scrub}>
        <IconAction icon="left" aria-label={t("Previous discard")} disabled={step === 0} onClick={() => setStep(step - 1)} />
        <Slider label={t("Discard")} text={told} max={moves.length} value={step} onChange={setStep} />
        <IconAction
          icon="right" aria-label={t("Next discard")} disabled={step === moves.length} onClick={() => setStep(step + 1)}
        />
      </div>
      <p>{told}</p>
      <Muted>{step === moves.length ? ending : t("{step} of {all}", { step, all: moves.length })}</Muted>
      <div className={s.ponds}>
        {[0, 1, 2, 3].map((wind) => (
          <div key={wind}>
            <Muted>{WINDS[wind]}</Muted>
            <ol>
              {moves.slice(0, step).map((move, index) =>
                move.seat === seatOf(wind) && move.tile ? (
                  <li key={index} data-riichi={move.riichi} data-called={move.calledBy !== undefined} data-last={index === step - 1}>
                    <TileFace tile={move.tile} />
                  </li>
                ) : null,
              )}
            </ol>
          </div>
        ))}
      </div>
      {orders > 1 && (
        <Muted>
          {t("The calls could have come at different points, so this is one possible order. Each player’s own discards are exact.")}
        </Muted>
      )}
    </section>
  );
};
