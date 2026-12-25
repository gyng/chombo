import type { CSSProperties } from "react";
import { SLAMS, slamTime } from "../board/slams";
import type { CallStyle } from "../look/table-styles";
import type { Call } from "./cues";
import painted from "./calls.json";
import s from "./called.module.css";

interface CalledProps {
  readonly call: Call;
  /** In the language of the app, under the lettering. */
  readonly text: string;
  /** 0 for this player, then right, across and left. */
  readonly place: number;
  readonly style: CallStyle;
}

/** When the tiles of a call hit the table, in seconds. A riichi tile is thrown straight away. */
export const landsAt = (call: Call): number => (call === "riichi" ? 0.24 : slamTime(SLAMS[call === "kan" ? "openKan" : call]));

/** Seconds from one letter coming down to the next, and until the last of them is down. */
export const PACE = 0.09;
export const spelledAt = (call: Call): number => (painted.words[call].letters.length - 1) * PACE + 0.12;

/** What somebody called out, in letters as big as the voice. It comes down hard, and jumps again when the tiles land. */
export const Called = ({ call, text, place, style }: CalledProps) => {
  const [left, top, long, high] = painted.swash.box as [number, number, number, number];
  const { box, letters } = painted.words[call], [x, y, width, height] = box as [number, number, number, number];
  return (
    <strong className={s.called} data-called-out={call} data-place={place} data-calls={style} style={{ "--lands": `${landsAt(call)}s` } as CSSProperties}>
      <svg className={s.swash} viewBox={`${left} ${top} ${long} ${high}`} preserveAspectRatio="none" aria-hidden="true"><path d={painted.swash.face} fillRule="evenodd" /></svg>
      <svg className={s.letters} viewBox={`${x} ${y} ${width} ${height}`} aria-hidden="true">
        <linearGradient id="calling" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y} y2={y + height}><stop className={s.light} /><stop offset="0.5" className={s.own} /></linearGradient>
        {letters.map(({ solid, face }, index) => (
          <g key={index} className={s.letter} style={{ animationDelay: `${index * PACE}s` }}>
            <path d={solid} className={s.wet} />
            <path d={face} fill="url(#calling)" fillRule="evenodd" />
          </g>
        ))}
      </svg>
      <span>{text}</span>
    </strong>
  );
};
