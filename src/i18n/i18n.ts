/**
 * Every text on screen goes through `t`, and its English is its key: t("Add {count} more tiles", { count }).
 * A translation is a file beside this one, such as ja.json, from the English to the other language.
 * What it lacks is shown in English. See docs/translating.md.
 */
export type Message = string | Partial<Record<Intl.LDMLPluralRule, string>>;
export type Catalog = Readonly<Record<string, Message>>;

const KEY = "chombo.lang", KEPT = "chombo.lang.texts";
const files = import.meta.glob<Catalog>("./*.json", { import: "default" });
const store = typeof localStorage === "undefined" ? null : localStorage;

/** Those with a file, and English. */
export const LANGUAGES: readonly string[] = ["en", ...Object.keys(files).map((path) => path.slice(2, -5))];
/** In its own language, as somebody looking for it would know it. */
export const languageName = (id: string) => new Intl.DisplayNames([id], { type: "language" }).of(id) ?? id;
/** Lets the checks find text that nobody could translate. */
const PSEUDO = "pseudo";

/**
 * The texts are kept in the browser, so they are there before anything is drawn and English costs nothing extra.
 * Changing language loads the page again, so `t` can be used anywhere, even outside React.
 */
export const language = store?.getItem(KEY) ?? "en";
let catalog: Catalog = {};
if (language !== "en" && language !== PSEUDO) {
  try { catalog = JSON.parse(store!.getItem(KEPT) ?? "{}") as Catalog; } catch { /* English until refreshed below. */ }
}
if (typeof document !== "undefined" && language !== PSEUDO) document.documentElement.lang = language;

const fetchTexts = async (id: string) => JSON.stringify((await files[`./${id}.json`]?.()) ?? {});
export async function changeLanguage(id: string) {
  if (id !== "en") store?.setItem(KEPT, await fetchTexts(id));
  store?.setItem(KEY, id);
  location.reload();
}
/** The first time, whatever language the browser is set to. True if the page is about to load again in it. */
export async function adoptLanguage(): Promise<boolean> {
  if (!store || store.getItem(KEY) !== null) return false;
  const { language: tag, script } = new Intl.Locale(navigator.language).maximize();
  const wanted = LANGUAGES.find((id) => id === tag || id === `${tag}-${script}`);
  if (wanted === undefined || wanted === "en") return false;
  await changeLanguage(wanted);
  return true;
}
/** A new version may have better texts. They show the next time the app opens. */
export async function refreshTexts() {
  if (language !== "en" && language !== PSEUDO) store?.setItem(KEPT, await fetchTexts(language));
}

export type Values = Readonly<Record<string, string | number>>;
export function fill(message: Message, values: Values, locale: string): string {
  const text = typeof message === "string" ? message
    : message[new Intl.PluralRules(locale).select(Number(values["count"]))] ?? message.other ?? "";
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

/** Only for writing texts into. Values with a plural are called `count`, and `one` is the English for exactly one. */
export function t(english: string, values: Values & { readonly one?: string } = {}): string {
  if (language === PSEUDO) return `«${fill(english, values, "en")}»`;
  const message = catalog[english];
  if (message) return fill(message, values, language);
  return fill(values.one !== undefined && values["count"] === 1 ? values.one : english, values, "en");
}
