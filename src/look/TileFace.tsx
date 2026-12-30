import { t } from "../i18n/i18n";
import { useLayoutEffect, useRef } from "react";
import type { ComponentProps } from "react";
import { rankOf, suitOf, tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { land } from "./feel";
import { useLook } from "./names";
import { artOf } from "./tile-styles";
import { WINDS } from "./words";
import s from "./tiles.module.css";

const HONORS = [...WINDS, t("White"), t("Green"), t("Red")];

const suited = (kind: number) => t(["{rank} man", "{rank} pin", "{rank} sou"][suitOf(kind)]!, { rank: rankOf(kind) });
export const spokenName = ({ kind, red }: Tile): string =>
  suitOf(kind) === 3
    ? HONORS[kind - 27]!
    : red ? t("Red {tile}", { tile: suited(kind) }) : suited(kind);

/** Dragons get a second letter, because White and West start the same. */
const MARKS = ["E", "S", "W", "N", "Wh", "Gr", "Rd"];
const markOf = ({ kind }: Tile) => (suitOf(kind) === 3 ? MARKS[kind - 27]! : String(rankOf(kind)));

/** Null for a tile that nobody has seen the front of. */
export const TileFace = ({ tile }: { readonly tile: Tile | null }) => {
  const { marks, tiles, solid } = useLook();
  return (
    <span className={s.tile} data-tile data-solid={solid || undefined}>
      <span className={s.block} data-block>
        <span className={s.face} data-face data-mark={marks && tile ? markOf(tile) : undefined} data-red={tile?.red}>
          {tile && <img src={artOf(tiles, tileName(tile))} alt="" draggable={false} />}
        </span>
        {solid && <><i data-side="near" /><i data-side="far" /><i data-side="left" /><i data-side="right" /><i data-side="back" /></>}
      </span>
    </span>
  );
};

type TileButtonProps = ComponentProps<"button"> & {
  readonly tile: Tile;
  /** Added to the spoken name, such as "winning tile". */
  readonly note?: string | undefined;
};

export const TileButton = ({ tile, note, ...props }: TileButtonProps) => (
  <button
    type="button"
    className={s.tileButton} data-tile-button data-name={tileName(tile)}
    aria-label={note ? `${spokenName(tile)}, ${note}` : spokenName(tile)}
    {...props}
  >
    <TileFace tile={tile} />
  </button>
);

/** A tile of the hand, which lands on the page like a real one. */
export const LooseTile = (props: TileButtonProps) => {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => land(ref.current!), []);
  return <TileButton ref={ref} {...props} />;
};

const keys = new WeakMap<Tile, number>();
let lastKey = 0;
/** The same tile keeps its key wherever it moves, so it is only put on the page once. */
export function keyOf(tile: Tile): number {
  const key = keys.get(tile) ?? ++lastKey;
  keys.set(tile, key);
  return key;
}
