import type { Name } from "./names";

/** A name in one language or two. */
export const Named = ({ name: { native, text, lang } }: { readonly name: Name }) => (
  <>
    {native && <span lang={lang}>{native}</span>}
    {native && text && " "}
    {text}
  </>
);
