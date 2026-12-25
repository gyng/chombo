import { changeLanguage, language, languageName, LANGUAGES, t } from "../i18n/i18n";
import { useState } from "react";
import { STYLES } from "../callout/show";
import type { Size, StyleName } from "../callout/show";
import { VOICES } from "../sound/sound";
import type { Voice } from "../sound/sound";
import { Button, Muted, OutLink, Pick, Row, Sheet, Switch } from "../ui";
import { NOTES } from "./install";
import { parseTiles } from "../score/tiles";
import type { RulesetId } from "../rulesets";
import { RULESET_NAMES, changeLook, doraName, chosenNames, nameChoices, TITLES, useLook, yakuName, amount } from "../look/names";
import { TILE_STYLES } from "../look/tile-styles";
import { savedFeel, saveFeel } from "../look/feel";
import { Named } from "../look/Named";
import { TileFace } from "../look/TileFace";
import { useTheme } from "./Themes";
import { themeName } from "../ui/themes";
import th from "./themes.module.css";
import { CALL_STYLES, TABLES } from "../look/table-styles";
import { changeGraphics, GRAPHICS, useGraphics } from "./graphics";
import s from "./app.module.css";

interface SettingsProps {
  /** Null during a game, which can't change its rules. */
  readonly rules: RulesetId | null;
  readonly onRules: (rules: RulesetId) => void;
  /** Show the dragon with its own options. */
  readonly onTame: () => void;
  /** Null where it can't be installed, or already is. */
  readonly onInstall: (() => void) | null;
  readonly style: StyleName;
  readonly onStyle: (style: StyleName) => void;
  readonly voice: Voice;
  readonly onVoice: (voice: Voice) => void;
  readonly onPreview: (size: Size) => void;
  readonly onGallery: () => void;
  readonly onThemes: () => void;
  readonly onClose: () => void;
}

const SAMPLE = parseTiles("3m0p7s1z7z");

export const Settings = ({ rules, onRules, onTame, onInstall, style, onStyle, voice, onVoice, onPreview, onGallery, onThemes, onClose }: SettingsProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  const look = useLook(), graphics = useGraphics();
  const theme = useTheme();
  const [feel, setFeel] = useState(savedFeel);
  return (
    <Sheet title={t("Settings")} onClose={onClose}>
      <Row label={t("Theme")}>
        <Button onClick={onThemes}><i className={th.swatch} />{themeName(theme)}</Button>
      </Row>
      <h3 className={s.part}>{t("Scoring")}</h3>
      {rules && (
        <Row label={t("Rules")}>
          <Pick label={t("Rules")} value={rules} options={RULESET_NAMES} onChange={onRules} />
        </Row>
      )}
      {LANGUAGES.length > 1 && (
        <Row label={t("Language")}>
          <Pick label={t("Language")} value={language} options={LANGUAGES.map((id) => [id, languageName(id)] as const)} onChange={(id) => void changeLanguage(id)} />
        </Row>
      )}
      <Row label={t("Names")}>
        <Pick label={t("Names")} value={chosenNames(look)} options={nameChoices()} onChange={(names) => changeLook({ names })} />
      </Row>
      <Muted><Named name={yakuName("tanyao")} /> · <Named name={doraName("dora")} /> {amount(2, "han")}</Muted>
      <h3 className={s.part}>{t("Tiles")}</h3>
      <div className={s.sample} role="group" aria-label={t("Example")}>
        <span className={s.group} data-real>{SAMPLE.map((tile, index) => <TileFace key={index} tile={tile} />)}</span>
      </div>
      <Row label={t("Tile style")}>
        <Pick label={t("Tile style")} value={look.tiles} options={TILE_STYLES} onChange={(tiles) => changeLook({ tiles })} />
      </Row>
      <Row label={t("3D tiles")}>
        <Switch label={t("3D tiles")} checked={look.solid} onChange={(solid) => changeLook({ solid })} />
      </Row>
      <Row label={t("Table")}>
        <Pick label={t("Table")} value={look.table} options={TABLES} onChange={(table) => changeLook({ table })} />
      </Row>
      <Row label={t("Calls")}>
        <Pick label={t("Calls")} value={look.calls} options={CALL_STYLES} onChange={(calls) => changeLook({ calls })} />
      </Row>
      <Row label={t("Game graphics")}>
        <Pick label={t("Game graphics")} value={graphics.chosen} options={GRAPHICS} onChange={changeGraphics} />
      </Row>
      <Row label={t("Numbers on tiles")}>
        <Switch label={t("Numbers on tiles")} checked={look.marks} onChange={(marks) => changeLook({ marks })} />
      </Row>
      <h3 className={s.part}>{t("Wins")}</h3>
      <Row label={t("Win style")}>
        <Pick label={t("Win style")} value={style} options={STYLES} onChange={onStyle} />
      </Row>
      <Row label={t("Win voice")}>
        <Pick label={t("Win voice")} value={voice} options={VOICES} onChange={onVoice} />
      </Row>
      <Row label={t("Preview")}>
        <span className={s.group}>
          <Button onClick={() => onPreview("big")}>{t("Big win")}</Button>
          <Button onClick={() => onPreview("yakuman")}>{t("Yakuman")}</Button>
        </span>
      </Row>
      <Row label={t("See them all")}>
        <Button onClick={onGallery}>{t("Win gallery")}</Button>
      </Row>
      <h3 className={s.part}>{t("App")}</h3>
      <Row label={t("Tile clicks and buzzes")}>
        <Switch label={t("Tile clicks and buzzes")} checked={feel} onChange={(on) => { saveFeel(on); setFeel(on); }} />
      </Row>
      <Row label={t("Title pixels")}>
        <Pick label={t("Title pixels")} value={look.title} options={TITLES} onChange={(title) => changeLook({ title })} />
      </Row>
      <Row label={t("Dragon")}>
        <Button onClick={onTame}>{t("Look, colors and mood")}</Button>
      </Row>
      {onInstall && <Row label={t("Keep it on this phone")}><Button onClick={onInstall}>{t("Install app")}</Button></Row>}
      <p className={s.outside}><OutLink href={NOTES}>{t("What’s new")}</OutLink></p>
    </Sheet>
  );
};
