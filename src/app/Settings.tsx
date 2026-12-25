import { useState } from "react";
import { STYLES } from "../callout/show";
import type { Size, StyleName } from "../callout/show";
import { VOICES } from "../sound/sound";
import type { Voice } from "../sound/sound";
import { Button, Muted, OutLink, Pick, Row, Sheet, Switch } from "../ui";
import { NOTES } from "./install";
import { parseTiles } from "../score/tiles";
import { RULESETS } from "../rulesets";
import type { RulesetId } from "../rulesets";
import { changeLook, doraName, NAMES, TITLES, useLook, yakuName, amount } from "../look/names";
import { TILE_STYLES } from "../look/tile-styles";
import { savedFeel, saveFeel } from "../look/feel";
import { Named } from "../look/Named";
import { TileFace } from "../look/TileFace";
import { useTheme } from "./Themes";
import { themeName } from "../ui/themes";
import t from "./themes.module.css";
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
  const look = useLook();
  const theme = useTheme();
  const [feel, setFeel] = useState(savedFeel);
  return (
    <Sheet title="Settings" onClose={onClose}>
      <Row label="Theme">
        <Button onClick={onThemes}><i className={t.swatch} />{themeName(theme)}</Button>
      </Row>
      <h3 className={s.part}>Scoring</h3>
      {rules && (
        <Row label="Rules">
          <Pick label="Rules" value={rules} options={RULESETS} onChange={onRules} />
        </Row>
      )}
      <Row label="Names">
        <Pick label="Names" value={look.names} options={NAMES} onChange={(names) => changeLook({ names })} />
      </Row>
      <Muted><Named name={yakuName("tanyao")} /> · <Named name={doraName("dora")} /> {amount(2, "han")}</Muted>
      <h3 className={s.part}>Tiles</h3>
      <div className={s.sample} role="group" aria-label="Example">
        <span className={s.group} data-real>{SAMPLE.map((tile, index) => <TileFace key={index} tile={tile} />)}</span>
      </div>
      <Row label="Tile style">
        <Pick label="Tile style" value={look.tiles} options={TILE_STYLES} onChange={(tiles) => changeLook({ tiles })} />
      </Row>
      <Row label="3D tiles">
        <Switch label="3D tiles" checked={look.solid} onChange={(solid) => changeLook({ solid })} />
      </Row>
      <Row label="Numbers on tiles">
        <Switch label="Numbers on tiles" checked={look.marks} onChange={(marks) => changeLook({ marks })} />
      </Row>
      <h3 className={s.part}>Wins</h3>
      <Row label="Win style">
        <Pick label="Win style" value={style} options={STYLES} onChange={onStyle} />
      </Row>
      <Row label="Win voice">
        <Pick label="Win voice" value={voice} options={VOICES} onChange={onVoice} />
      </Row>
      <Row label="Preview">
        <span className={s.group}>
          <Button onClick={() => onPreview("big")}>Big win</Button>
          <Button onClick={() => onPreview("yakuman")}>Yakuman</Button>
        </span>
      </Row>
      <Row label="See them all">
        <Button onClick={onGallery}>Win gallery</Button>
      </Row>
      <h3 className={s.part}>App</h3>
      <Row label="Tile clicks and buzzes">
        <Switch label="Tile clicks and buzzes" checked={feel} onChange={(on) => { saveFeel(on); setFeel(on); }} />
      </Row>
      <Row label="Title pixels">
        <Pick label="Title pixels" value={look.title} options={TITLES} onChange={(title) => changeLook({ title })} />
      </Row>
      <Row label="Dragon">
        <Button onClick={onTame}>Look, colors and mood</Button>
      </Row>
      {onInstall && <Row label="Keep it on this phone"><Button onClick={onInstall}>Install app</Button></Row>}
      <p className={s.outside}><OutLink href={NOTES}>What’s new</OutLink></p>
    </Sheet>
  );
};
