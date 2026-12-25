import { TileFace, spokenName } from "../app/TileFace";
import type { Hand } from "../score/types";
import s from "./callout.module.css";

/** The hand that won: its own tiles, the winning one, then any called sets. */
export const WonHand = ({ hand, still }: { readonly hand: Hand; /** Part of a list, rather than along the bottom. */ readonly still?: boolean }) => {
  const { concealed, winningTile, melds } = hand;
  const at = concealed.lastIndexOf(winningTile);
  const rest = concealed.filter((_, i) => i !== (at < 0 ? concealed.length - 1 : at));
  const groups = [
    { tiles: rest, wins: false }, { tiles: [winningTile], wins: true }, ...melds.map(({ tiles }) => ({ tiles, wins: false })),
  ];
  let dealt = 0;
  return (
    <div
      className={s.hand} data-inline={still} role="img"
      aria-label={`${rest.map(spokenName).join(", ")}, won on ${spokenName(winningTile)}${melds.map(({ tiles }) => `, called ${tiles.map(spokenName).join(" ")}`).join("")}`}
    >
      {groups.map(({ tiles, wins }, group) => (
        <span key={group} className={s.set} data-wins={wins} style={{ flexGrow: tiles.length }}>
          {tiles.map((tile, i) => <span key={i} className={s.one} style={{ animationDelay: `${wins ? 620 : 40 * dealt++}ms` }}><TileFace tile={tile} /></span>)}
        </span>
      ))}
    </div>
  );
};
