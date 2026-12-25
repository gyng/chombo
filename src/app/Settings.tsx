import { useState } from "react";
import { STYLES } from "../callout/show";
import type { StyleName } from "../callout/show";
import { VOICES } from "../callout/sound";
import type { Voice } from "../callout/sound";
import { Button, Muted, OutLink, Pick, Row, Sheet, Switch } from "../ui";
import { NOTES } from "./install";
import { parseTiles } from "../score/tiles";
import { COLORS, ENERGIES, LOOKS } from "../dragon/dragon";
import type { DragonStyle } from "../dragon/dragon";
import { RULESETS } from "../rulesets";
import type { RulesetId } from "../rulesets";
import { changeLook, doraName, NAMES, TITLES, useLook, yakuName, amount } from "./names";
import { savedFeel, saveFeel } from "./feel";
import { Named } from "./Named";
import { TileFace } from "./TileFace";
import s from "./app.module.css";

interface SettingsProps {
  /** Null during a game, which can't change its rules. */
  readonly rules: RulesetId | null;
  readonly onRules: (rules: RulesetId) => void;
  readonly dragon: DragonStyle;
  readonly onDragon: (style: DragonStyle) => void;
  readonly style: StyleName;
  readonly onStyle: (style: StyleName) => void;
  readonly voice: Voice;
  readonly onVoice: (voice: Voice) => void;
  readonly onPreview: (yakuman: boolean) => void;
  readonly onClose: () => void;
}

const SAMPLE = parseTiles("3m0p7s1z7z");

export const Settings = ({ rules, onRules, dragon, onDragon, style, onStyle, voice, onVoice, onPreview, onClose }: SettingsProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  const look = useLook();
  const [feel, setFeel] = useState(savedFeel);
  const [fancy, setFancy] = useState(false);
  if (fancy) return (
    <Sheet key="fancy" title="Dragon, title and wins" onClose={() => setFancy(false)}>
      <Row label="Title pixels">
        <Pick label="Title pixels" value={look.title} options={TITLES} onChange={(title) => changeLook({ title })} />
      </Row>
      <Row label="Dragon">
        <Pick label="Dragon" value={dragon.look} options={LOOKS} onChange={(next) => onDragon({ ...dragon, look: next })} />
      </Row>
      <Row label="Dragon colors">
        <Pick label="Dragon colors" value={dragon.colors} options={COLORS} onChange={(colors) => onDragon({ ...dragon, colors })} />
      </Row>
      <Row label="Dragon mood">
        <Pick label="Dragon mood" value={dragon.energy} options={ENERGIES} onChange={(energy) => onDragon({ ...dragon, energy })} />
      </Row>
      <Row label="Win style">
        <Pick label="Win style" value={style} options={STYLES} onChange={onStyle} />
      </Row>
      <Row label="Win voice">
        <Pick label="Win voice" value={voice} options={VOICES} onChange={onVoice} />
      </Row>
      <Row label="Preview">
        <span className={s.group}>
          <Button onClick={() => onPreview(false)}>Big win</Button>
          <Button onClick={() => onPreview(true)}>Yakuman</Button>
        </span>
      </Row>
    </Sheet>
  );
  return (
    <Sheet key="all" title="Settings" onClose={onClose}>
      {rules && (
        <Row label="Rules">
          <Pick label="Rules" value={rules} options={RULESETS} onChange={onRules} />
        </Row>
      )}
      <Row label="Names">
        <Pick label="Names" value={look.names} options={NAMES} onChange={(names) => changeLook({ names })} />
      </Row>
      <Row label="Numbers on tiles">
        <Switch label="Numbers on tiles" checked={look.marks} onChange={(marks) => changeLook({ marks })} />
      </Row>
      <div className={s.sample} role="group" aria-label="Example">
        <span className={s.group}>{SAMPLE.map((tile, index) => <TileFace key={index} tile={tile} />)}</span>
        <Muted><Named name={yakuName("tanyao")} /> · <Named name={doraName("dora")} /> {amount(2, "han")}</Muted>
      </div>
      <Row label="Tile clicks and buzzes">
        <Switch label="Tile clicks and buzzes" checked={feel} onChange={(on) => { saveFeel(on); setFeel(on); }} />
      </Row>
      <Row label="Dragon, title and wins">
        <Button onClick={() => setFancy(true)}>Change</Button>
      </Row>
      <p className={s.outside}><OutLink href={NOTES}>What’s new</OutLink></p>
    </Sheet>
  );
};
