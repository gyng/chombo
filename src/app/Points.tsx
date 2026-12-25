import { t } from "../i18n/i18n";
import { useState } from "react";
import { Button, Muted, Row } from "../ui";
import s from "./board.module.css";
import { formatPoints } from "../look/words";

const STEPS = [-1000, -100, 100, 1000];

interface PointsProps {
  readonly names: readonly string[];
  readonly points: readonly number[];
  /** Whose points are being changed. */
  readonly chosen: number;
  readonly onChoose: (player: number) => void;
  readonly onChange: (points: readonly number[]) => void;
  /** Lets the names be changed too. */
  readonly onRename?: (player: number, name: string) => void;
  /** Shown after each player's points. */
  readonly noteFor: (player: number) => string;
  /** What everybody's points should come to, if that is known. */
  readonly expected?: number;
}

/** Four players' points, changed in steps or typed. */
export const Points = ({ names, points, chosen, onChoose, onChange, onRename, noteFor, expected }: PointsProps) => {
  /** What has been typed so far, which may not be a number yet. */
  const [typed, setTyped] = useState<string | null>(null);
  const set = (value: number) => onChange(points.map((old, i) => (i === chosen ? value : old)));
  const total = points.reduce((sum, value) => sum + value, 0);
  const off = expected === undefined ? 0 : total - expected;
  return (
    <>
      <ol className={s.lines}>
        {names.map((name, player) => (
          <li key={player} data-chosen={player === chosen}>
            {onRename
              ? <input className={s.name} value={name} maxLength={16} aria-label={t("Name of player {number}", { number: player + 1 })} onChange={(event) => onRename(player, event.target.value)} />
              : <span className={s.name}>{name}</span>}
            <Button look={player === chosen ? "primary" : "plain"} aria-pressed={player === chosen} onClick={() => { setTyped(null); onChoose(player); }}>
              {formatPoints(points[player]!)}
            </Button>
            <Muted>{noteFor(player)}</Muted>
          </li>
        ))}
      </ol>
      <div className={s.steps} role="group" aria-label={t("Change points")}>
        {STEPS.map((step) => (
          <Button key={step} onClick={() => { setTyped(null); set(points[chosen]! + step); }}>
            {step < 0 ? "−" : "+"}{formatPoints(Math.abs(step))}
          </Button>
        ))}
      </div>
      <Row label={t("{who} has", { who: names[chosen]! })}>
        <span className={s.type}>
          {/* A phone's number keys have no minus. */}
          <Button aria-label={t("Above or below zero")} onClick={() => { setTyped(null); set(0 - points[chosen]!); }}>±</Button>
          <input
            aria-label={t("Points")} inputMode="numeric" enterKeyHint="done" value={typed ?? formatPoints(points[chosen]!)}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const text = event.target.value, digits = text.replace(/\D/g, "").slice(0, 7);
              setTyped(text);
              if (digits) set(Number(digits) * (/[-−]/.test(text) ? -1 : 1));
            }}
            onBlur={() => { setTyped(null); set(Math.round(points[chosen]! / 100) * 100); }}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          />
        </span>
      </Row>
      <p className={s.total} data-off={off !== 0} role="status">
        {off === 0 ? t("Adds up to {total}", { total: formatPoints(total) }) : off > 0 ? t("Adds up to {total}, {off} too many", { total: formatPoints(total), off: formatPoints(off) }) : t("Adds up to {total}, {off} too few", { total: formatPoints(total), off: formatPoints(-off) })}
      </p>
    </>
  );
};
