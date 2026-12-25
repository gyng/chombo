import type { YakuId, YakumanId } from "../score/types";
import { romaji, yakuName } from "./names";
import type { Name } from "./names";
import s from "./tiles.module.css";

/** A name in one language or two. */
export const Named = ({ name: { native, text, lang } }: { readonly name: Name }) => (
  <>
    {native && <span lang={lang}>{native}</span>}
    {native && text && " "}
    {text}
  </>
);

/** With its romaji below, which is what is said at the table, unless that is the name already. */
export const YakuNamed = ({ id }: { readonly id: YakuId | YakumanId }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  const name = yakuName(id), said = romaji(id);
  return <><Named name={name} />{name.text !== said && <small className={s.romaji} lang="ja-Latn">{said}</small>}</>;
};
