import type { ReactNode } from "react";
import type { Discard } from "../score/discard";
import { Button, Muted, Title } from "../ui";
import s from "./app.module.css";
import { spokenName, TileFace } from "../look/TileFace";

const tiles = (count: number) => `${count} ${count === 1 ? "tile" : "tiles"}`;

function describe({ steps, left, useful, noYaku }: Discard): string {
  if (steps > 0) return `${steps} ${steps === 1 ? "step" : "steps"} from ready, ${tiles(left)} help`.replace("1 tile help", "1 tile helps");
  if (useful.length === 0) return "Ready, but every winning tile is gone";
  return noYaku ? "Ready, but with no yaku it can’t win" : `Ready, ${tiles(left)} can win`;
}

interface DiscardsProps {
  readonly ranked: readonly Discard[];
  readonly scholar: boolean;
  readonly side: ReactNode;
  readonly onThrow: (index: number) => void;
}

/** Which tile to throw. Scholar mode lists every choice. */
export const Discards = ({ ranked, scholar, side, onThrow }: DiscardsProps) => (
  <section aria-label="What to discard">
    <Title side={side}>What to discard</Title>
    {ranked.slice(0, scholar ? undefined : 3).map((discard) => (
      <div key={discard.tile.kind} className={s.discard}>
        <TileFace tile={discard.tile} />
        <div>
          <span>{spokenName(discard.tile)}{discard.dora > 0 && ", dora"}</span>
          <Muted>{describe(discard)}</Muted>
          {discard.useful.length > 0 && (
            <div className={s.useful} role="img" aria-label={discard.useful.map(({ kind, left }) => `${spokenName({ kind, red: false })}, ${left} left`).join("; ")}>
              {discard.useful.map(({ kind }) => <TileFace key={kind} tile={{ kind, red: false }} />)}
            </div>
          )}
        </div>
        <Button aria-label={`Throw ${spokenName(discard.tile)}`} onClick={() => onThrow(discard.index)}>Throw</Button>
      </div>
    ))}
    <Muted>
      The fastest way to a ready hand, from the tiles entered here. It doesn’t weigh points beyond dora, or know which
      discards are safe. Add dora indicators for a better count.
    </Muted>
  </section>
);
