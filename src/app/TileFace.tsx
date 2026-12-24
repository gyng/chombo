import type { ComponentProps } from "react";
import { rankOf, suitOf, tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { useLook } from "./names";
import { WINDS } from "./words";
import s from "./app.module.css";

const HONORS = [...WINDS, "White", "Green", "Red"];

export const spokenName = ({ kind, red }: Tile): string =>
  suitOf(kind) === 3
    ? HONORS[kind - 27]!
    : `${red ? "Red " : ""}${rankOf(kind)} ${["man", "pin", "sou"][suitOf(kind)]}`;

/** Dragons get a second letter, because White and West start the same. */
const MARKS = ["E", "S", "W", "N", "Wh", "Gr", "Rd"];
const markOf = ({ kind }: Tile) => (suitOf(kind) === 3 ? MARKS[kind - 27]! : String(rankOf(kind)));

export const TileFace = ({ tile }: { readonly tile: Tile }) => {
  const { marks } = useLook();
  return (
    <span className={s.tile} data-mark={marks ? markOf(tile) : undefined} data-red={tile.red}>
      <img src={`tiles/${tileName(tile)}.svg`} alt="" draggable={false} />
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
    className={s.tileButton}
    aria-label={note ? `${spokenName(tile)}, ${note}` : spokenName(tile)}
    {...props}
  >
    <TileFace tile={tile} />
  </button>
);
