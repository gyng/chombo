import type { CSSProperties } from "react";
import { SLAMS, slamTime } from "../board/slams";
import type { Call } from "./cues";
import letters from "./calls.json";
import s from "./called.module.css";

interface CalledProps {
  readonly call: Call;
  /** In the language of the app, under the lettering. */
  readonly text: string;
  /** 0 for this player, then right, across and left. */
  readonly place: number;
}

/** When the tiles of a call hit the table, in seconds. A riichi tile is thrown straight away. */
export const landsAt = (call: Call): number => (call === "riichi" ? 0.24 : slamTime(SLAMS[call === "kan" ? "openKan" : call]));

/** What somebody called out, in letters as big as the voice. It comes down hard, and jumps again when the tiles land. */
export const Called = ({ call, text, place }: CalledProps) => {
  const { box, path } = letters[call], [x, y, width, height] = box as [number, number, number, number];
  return (
    <strong className={s.called} data-called-out={call} data-place={place} style={{ "--lands": `${landsAt(call)}s` } as CSSProperties}>
      <i aria-hidden="true" />
      <svg viewBox={`${x} ${y} ${width} ${height}`} aria-hidden="true">
        <path d={path} className={s.shade} />
        <path d={path} className={s.edge} />
        <path d={path} className={s.face} />
      </svg>
      <span>{text}</span>
    </strong>
  );
};
