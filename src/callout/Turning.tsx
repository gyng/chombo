import { useLook } from "../look/names";
import { TileFace } from "../look/TileFace";
import type { Tile } from "../score/tiles";
import s from "./callout.module.css";

interface TurningProps {
  /** Null while nobody knows what is on the front. */
  readonly tile: Tile | null;
  /** Turned over to face you, knocked flat on its face, or left standing with its back to you. */
  readonly how: "open" | "fold" | "stand";
  /** Its place in the row, as they go one after another. */
  readonly at: number;
}

/** A tile that starts out standing with its back to you. A solid one turns as a block, thick sides and all. */
export const Turning = ({ tile, how, at }: TurningProps) => {
  const { solid } = useLook();
  if (solid) return (
    <span
      className={s.one} data-how={how} data-real data-tumbling style={{ "--at": at }}
      // Once it lies still, the sides that can't be seen are left out again.
      onAnimationEnd={how === "open" ? (event) => event.currentTarget.removeAttribute("data-tumbling") : undefined}
    >
      <TileFace tile={tile} />
    </span>
  );
  return (
    <span className={s.one} data-how={how} style={{ "--at": at }}>
      <span className={s.turn}>
        {tile && <span className={s.front}><TileFace tile={tile} /></span>}
        <span className={s.back} />
      </span>
    </span>
  );
};
