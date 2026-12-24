import type { Tile } from "../score/tiles";
import { Muted, Sheet, Title } from "../ui";
import s from "./app.module.css";
import { handOf, RIICHI_GUIDE } from "./guide-hands";
import type { Entry } from "./guide-hands";
import { Named } from "./Named";
import { amount, limitName, plainName, useLook, yakuName } from "./names";
import { spokenName, TileFace } from "./TileFace";
import { YAKU } from "./words";

const Tiles = ({ tiles }: { readonly tiles: readonly Tile[] }) => (
  <span>{tiles.map((tile, index) => <TileFace key={index} tile={tile} />)}</span>
);

/** The hand, then its winning tile, then any called sets. */
const Example = ({ example }: { readonly example: NonNullable<Entry["example"]> }) => {
  const { concealed, winningTile, melds } = handOf(example);
  const said = [
    concealed.slice(0, -1).map(spokenName).join(", "), `won on ${spokenName(winningTile)}`,
    ...melds.map(({ tiles }) => `set of ${tiles.map(spokenName).join(", ")}`),
  ].join("; ");
  return (
    <div className={s.example} role="img" aria-label={`Example: ${said}`}>
      <Tiles tiles={concealed.slice(0, -1)} />
      <Tiles tiles={[winningTile]} />
      {melds.map(({ tiles }, index) => <Tiles key={index} tiles={tiles} />)}
    </div>
  );
};

function worth({ closed, open }: Entry): string {
  if (closed === undefined) return plainName(limitName("yakuman"));
  if (open === null) return `${amount(closed, "han")}, closed only`;
  return open === closed ? amount(closed, "han") : `${amount(closed, "han")}, open ${open}`;
}

/** Every riichi yaku, cheapest first. */
export const Guide = ({ onClose }: { readonly onClose: () => void }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  return (
    <Sheet title="Yaku guide" onClose={onClose}>
      <Muted>Each example ends with the winning tile, then any called sets. “Closed only” means it is lost once you call a tile.</Muted>
      {RIICHI_GUIDE.map(([heading, entries]) => (
        <section key={heading} aria-label={heading}>
          <Title>{heading}</Title>
          {entries.map((entry) => (
            <div key={entry.id} className={s.guideEntry}>
              <div>
                <span><Named name={yakuName(entry.id)} /></span>
                <span>{worth(entry)}</span>
              </div>
              <Muted>{YAKU[entry.id][1]}</Muted>
              {entry.example && <Example example={entry.example} />}
            </div>
          ))}
        </section>
      ))}
    </Sheet>
  );
};
