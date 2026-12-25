import { t } from "../i18n/i18n";
import { useEffect, useRef } from "react";
import { basePoints, canBe } from "../score/points";
import { TENHOU } from "../score/types";
import type { Situation } from "../score/types";
import { Button, Muted, Title } from "../ui";
import s from "./board.module.css";
import { limitName, plainName, useLook } from "../look/names";
import { still } from "./sticks";

/** A win somebody has already counted. From 5 han the fu make no difference. */
export interface Counted {
  readonly han: number;
  readonly fu: number | null;
}

const HAN: readonly (readonly [han: number, label: string])[] = [
  [1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6–7"], [8, "8–10"], [11, "11–12"], [13, "13+"],
];
const FU = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];

interface WorthProps {
  readonly counted: Counted | null;
  readonly win: Situation["win"];
  readonly onChange: (counted: Counted) => void;
}

/** Say what a hand is worth without entering its tiles. */
export const Worth = ({ counted, win, onChange }: WorthProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const han = counted?.han ?? null;
  const next = useRef<HTMLDivElement>(null), asksFu = han !== null && han < 5;
  useEffect(() => {
    if (asksFu) next.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
  }, [asksFu]);
  return (
    <section aria-label={t("Worth")} className={s.worth}>
      <Title>{t("Han")}</Title>
      <Muted>{t("Count everything: riichi, dora and ura dora too.")}</Muted>
      <div className={s.values} data-of="han" role="group" aria-label={t("Han")}>
        {HAN.map(([value, label]) => {
          const limit = value >= 5 ? basePoints(value, 30, TENHOU).limit : null;
          const fu = counted?.fu ?? null;
          return (
            <Button
              key={value} look={han === value ? "primary" : "plain"} aria-pressed={han === value}
              onClick={() => onChange({ han: value, fu: value < 5 && fu !== null && canBe(value, fu, win) ? fu : null })}
            >
              <span>{label}{limit && <small>{plainName(limitName(limit))}</small>}</span>
            </Button>
          );
        })}
      </div>
      {asksFu && (
        <>
          <Title>{t("Fu")}</Title>
          <div ref={next} className={s.values} data-of="fu" role="group" aria-label="Fu">
            {FU.map((fu) => (
              <Button
                key={fu} look={counted?.fu === fu ? "primary" : "plain"} aria-pressed={counted?.fu === fu}
                disabled={!canBe(han, fu, win)} onClick={() => onChange({ han, fu })}
              >
                {fu}
              </Button>
            ))}
          </div>
        </>
      )}
    </section>
  );
};
