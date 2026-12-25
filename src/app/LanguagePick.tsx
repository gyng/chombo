import { changeLanguage, language, languageName, LANGUAGES, t } from "../i18n/i18n";
import { Pick } from "../ui";

/** Short enough for a button, and each in its own writing. */
const BADGES: Record<string, string> = { en: "EN", ja: "日", "zh-Hans": "简", "zh-Hant": "繁" };

export const LanguagePick = () => (
  <Pick
    label={t("Language")} badge={BADGES[language] ?? language.slice(0, 2).toUpperCase()} value={language}
    options={LANGUAGES.map((id) => [id, languageName(id)] as const)} onChange={(id) => void changeLanguage(id)}
  />
);
