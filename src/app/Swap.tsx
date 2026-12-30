import { t } from "../i18n/i18n";
import { useLayoutEffect, useRef } from "react";
import type { Level } from "../scan/arrange";
import type { FoundTile } from "../scan/recognize";
import type { Tile } from "../score/tiles";
import { tileName } from "../score/tiles";
import { Button, Muted } from "../ui";
import s from "./app.module.css";
import type { Doubt } from "./checks";
import { lyingOf } from "./Photo";
import { spokenName, TileButton } from "../look/TileFace";

export interface Source {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly found: FoundTile;
  readonly level: Level;
}

/** The tile as it is in the photo, squared up and the same way round as the hand. */
export const Crop = ({ url, width, height, level, found: { quad } }: Source) => {
  const x = quad.reduce((sum, p) => sum + p[0], 0) / 4, y = quad.reduce((sum, p) => sum + p[1], 0) / 4;
  const { across, down, w, h } = lyingOf(quad, level);
  const area = across[0] * down[1] - across[1] * down[0];
  const matrix = [(down[1] * w) / area, (-across[1] * h) / area, (-down[0] * w) / area, (across[0] * h) / area];
  return (
    <svg className={s.crop} viewBox={`${-w * 0.52} ${-h * 0.52} ${w * 1.04} ${h * 1.04}`} aria-hidden="true">
      <image href={url} width={width} height={height} transform={`matrix(${matrix.join(" ")} 0 0) translate(${-x} ${-y})`} />
    </svg>
  );
};

const reason = ({ why, tile, to }: Doubt): string =>
  why === "tooMany" ? t("There are more than four {tile}, so one is misread.", { tile: spokenName({ ...tile, red: false }) })
  : why === "misread" ? t("As {tile}, the hand would be complete.", { tile: spokenName(to!) })
  : t("Hard to read. Tap what it is.");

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
  const panel = useRef<HTMLDivElement>(null);
  // It may open behind the bottom bar.
  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const row = document.querySelector("[data-loose][aria-expanded=true]") ?? panel.current!;
    const free = document.querySelector("footer")!.getBoundingClientRect().top - 12;
    const above = row.getBoundingClientRect().top - 12;
    // As much of the panel as fits, but never so far that the tapped tile leaves the top.
    const by = above < 0 ? above : Math.min(above, Math.max(0, panel.current!.getBoundingClientRect().bottom - free));
    scrollBy({ top: by, behavior: still ? "auto" : "smooth" });
  }, [tile]);
  return (
    <div ref={panel} className={s.swap} role="group" aria-label={t("Swap {tile}", { tile: spokenName(tile) })}>
      <Muted>{doubt ? reason(doubt) : t("Swap {tile} for", { tile: spokenName(tile) })}</Muted>
      {likely.length > 0 && <div className={s.offered} role="group" aria-label={t("Likely tiles")}>{likely.map(choice)}</div>}
      {actions.length > 0 && (
        <div className={s.tileActions}>
          {actions.map(({ label, primary, onSelect }) => <Button key={label} look={primary ? "primary" : "plain"} onClick={onSelect}>{label}</Button>)}
        </div>
      )}
      <div className={s.picker} role="group" aria-label={t("All tiles")}>{picker.map((tiles, row) => <div key={row}>{tiles.map(choice)}</div>)}</div>
    </div>
  );
};
