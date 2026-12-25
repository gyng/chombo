import { tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { TileButton } from "../look/TileFace";
import s from "./app.module.css";

interface PickerProps {
  /** Tiles that can't be added now, by name. */
  readonly rows: readonly (readonly Tile[])[];
  readonly full: string;
  readonly onPick: (tile: Tile, from: Element) => void;
}

/** Every tile there is. One listener for them all, so typing a hand doesn't redraw them. */
export const Picker = ({ rows, full, onPick }: PickerProps) => (
  <div
    className={s.picker} data-keys
    onClick={(event) => {
      const button = (event.target as Element).closest("button");
      const [row, index] = (button?.dataset.at ?? "").split(" ").map(Number);
      if (button) onPick(rows[row!]![index!]!, button);
    }}
  >
    <PickerTiles rows={rows} full={full} />
  </div>
);
const PickerTiles = ({ rows, full }: Pick<PickerProps, "rows" | "full">) => {
  const names = full.split(" ");
  return rows.map((tiles, row) => (
    <div key={row}>
      {tiles.map((tile, index) => <TileButton key={index} tile={tile} style={{ "--i": row * 2 + index }} data-at={`${row} ${index}`} disabled={names.includes(tileName(tile))} />)}
    </div>
  ));
};
