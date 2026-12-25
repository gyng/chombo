import { t } from "../i18n/i18n";
import { useEffect } from "react";
import { clack } from "../look/feel";
import { TileFace, spokenName } from "../look/TileFace";
import type { Hand } from "../score/types";
import s from "./callout.module.css";
import { Turning } from "./Turning";

/** The hand that won: its own tiles, the winning one, then any called sets. They turn over in a ripple, and the winner lands last. */
export const WonHand = ({ hand, still }: { readonly hand: Hand; /** Part of a list, rather than along the bottom. */ readonly still?: boolean }) => {
  const { concealed, winningTile, melds } = hand;
  const at = concealed.lastIndexOf(winningTile);
  const rest = concealed.filter((_, i) => i !== (at < 0 ? concealed.length - 1 : at));
  const groups = [rest, null, ...melds.map(({ tiles }) => tiles)];
  const others = groups.reduce((sum, tiles) => sum + (tiles?.length ?? 0), 0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return clack("table", 0.6);
    for (let i = 0; i < others; i += 2) clack("tile", 0.3, 0.12 + i * 0.03);
    clack("table", 1, 0.8);
  }, [others]);
  let dealt = 0;
  return (
    <div
      className={s.hand} data-inline={still} role="img"
      aria-label={[t("{tiles}, won on {tile}", { tiles: rest.map(spokenName).join(", "), tile: spokenName(winningTile) }), ...melds.map(({ tiles }) => t("called {tiles}", { tiles: tiles.map(spokenName).join(" ") }))].join(", ")}
    >
      {groups.map((tiles, group) => (
        <span key={group} className={s.set} data-wins={tiles === null} style={{ flexGrow: tiles?.length ?? 1 }}>
          {tiles === null
            ? <span className={s.one} data-real style={{ "--at": others }}><TileFace tile={winningTile} /></span>
            : tiles.map((tile, i) => <Turning key={i} tile={tile} how="open" at={dealt++} />)}
        </span>
      ))}
    </div>
  );
};
