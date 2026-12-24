import type { FoundTile } from "../scan/recognize";
import type { Tile } from "../score/tiles";
import { tileName } from "../score/tiles";
import { Button, Muted } from "../ui";
import s from "./app.module.css";
import type { Doubt } from "./checks";
import { spokenName, TileButton } from "./TileFace";

export interface Source {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly found: FoundTile;
}

/** The tile as it is in the photo, turned level but never upside down from how it was taken. */
export const Crop = ({ url, width, height, found: { quad } }: Source) => {
  const [a, b, c, d] = quad;
  const x = (a[0] + b[0] + c[0] + d[0]) / 4, y = (a[1] + b[1] + c[1] + d[1]) / 4;
  let turn = (Math.atan2(b[1] - a[1] + c[1] - d[1], b[0] - a[0] + c[0] - d[0]) * 180) / Math.PI;
  if (turn > 90) turn -= 180;
  if (turn < -90) turn += 180;
  const across = (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - d[0], c[1] - d[1])) * 0.52;
  const down = (Math.hypot(d[0] - a[0], d[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) * 0.52;
  return (
    <svg className={s.crop} viewBox={`${x - across / 2} ${y - down / 2} ${across} ${down}`} aria-hidden="true">
      <image href={url} width={width} height={height} transform={`rotate(${-turn} ${x} ${y})`} />
    </svg>
  );
};

const reason = ({ why, tile, to }: Doubt): string =>
  why === "tooMany" ? `There are more than four ${spokenName({ ...tile, red: false })}, so one is misread.`
  : why === "misread" ? `As ${spokenName(to!)}, the hand would be complete.`
  : "Hard to read. Tap what it is.";

interface SwapProps {
  readonly tile: Tile;
  /** What the photo offered, best first. */
  readonly guesses: readonly Tile[];
  readonly doubt: Doubt | null;
  readonly picker: readonly (readonly Tile[])[];
  /** The same tile means it was right. */
  readonly onPick: (tile: Tile) => void;
  readonly actions: readonly { readonly label: string; readonly primary?: boolean; readonly onSelect: () => void }[];
}

/** Swap the tile just tapped, in the page, without covering the hand. */
export const Swap = ({ tile, guesses, doubt, picker, onPick, actions }: SwapProps) => {
  const likely = guesses.length === 0 ? [] : [tile, ...(doubt?.to ? [doubt.to] : []), ...guesses]
    .filter((other, i, all) => all.findIndex((one) => tileName(one) === tileName(other)) === i)
    .slice(0, 5);
  const choice = (other: Tile, index: number) => (
    <TileButton
      key={index} tile={other} data-current={tileName(other) === tileName(tile)}
      note={tileName(other) === tileName(tile) ? "as now" : undefined} onClick={() => onPick(other)}
    />
  );
  return (
    <div className={s.swap} role="group" aria-label={`Swap ${spokenName(tile)}`}>
      <Muted>{doubt ? reason(doubt) : `Swap ${spokenName(tile)} for`}</Muted>
      {likely.length > 0 && <div className={s.offered} role="group" aria-label="Likely tiles">{likely.map(choice)}</div>}
      {actions.length > 0 && (
        <div className={s.tileActions}>
          {actions.map(({ label, primary, onSelect }) => <Button key={label} look={primary ? "primary" : "plain"} onClick={onSelect}>{label}</Button>)}
        </div>
      )}
      <div className={s.picker} role="group" aria-label="All tiles">{picker.map((tiles, row) => <div key={row}>{tiles.map(choice)}</div>)}</div>
    </div>
  );
};
