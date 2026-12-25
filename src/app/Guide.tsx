import { t } from "../i18n/i18n";
import type { Tile } from "../score/tiles";
import { Muted, Title } from "../ui";
import s from "./app.module.css";
import { handOf, RIICHI_GUIDE } from "./guide-hands";
import type { Entry } from "./guide-hands";
import { YakuNamed } from "../look/Named";
import { amount, limitName, plainName, useLook } from "../look/names";
import { spokenName, TileFace } from "../look/TileFace";
import { YAKU } from "../look/words";

const Tiles = ({ tiles }: { readonly tiles: readonly Tile[] }) => (
  <span>{tiles.map((tile, index) => <TileFace key={index} tile={tile} />)}</span>
);

/** The hand, then its winning tile, then any called sets. */
const Example = ({ example }: { readonly example: NonNullable<Entry["example"]> }) => {
  const { concealed, winningTile, melds } = handOf(example);
  const said = [
    concealed.slice(0, -1).map(spokenName).join(", "), t("won on {winningTile}", { winningTile: spokenName(winningTile) }),
    ...melds.map(({ tiles }) => t("set of {tiles}", { tiles: tiles.map(spokenName).join(", ") })),
  ].join("; ");
  return (
    <div className={s.example} role="img" aria-label={t("Example: {said}", { said })}>
      <Tiles tiles={concealed.slice(0, -1)} />
      <Tiles tiles={[winningTile]} />
      {melds.map(({ tiles }, index) => <Tiles key={index} tiles={tiles} />)}
    </div>
  );
};

function worth({ closed, open }: Entry): string {
  if (closed === undefined) return plainName(limitName("yakuman"));
  if (open === null) return t("{amount}, closed only", { amount: amount(closed, "han") });
  return open === closed ? amount(closed, "han") : t("{amount}, open {open}", { amount: amount(closed, "han"), open: open! });
}

/** Every riichi yaku with an example, cheapest first. */
export const Guide = () => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  return (
    <>
      <Muted>{t("Each example ends with the winning tile, then any called sets. “Closed only” means it is lost once you call a tile.")}</Muted>
      {RIICHI_GUIDE.map(([heading, entries]) => (
        <section key={heading} aria-label={heading}>
          <Title>{heading}</Title>
          {entries.map((entry) => (
            <div key={entry.id} className={s.guideEntry}>
              <div>
                <span><YakuNamed id={entry.id} /></span>
                <span>{worth(entry)}</span>
              </div>
              <Muted>{YAKU[entry.id][1]}</Muted>
              {entry.example && <Example example={entry.example} />}
            </div>
          ))}
        </section>
      ))}
    </>
  );
};
