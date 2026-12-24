import { STYLES } from "../callout/show";
import type { StyleName } from "../callout/show";
import { VOICES } from "../callout/sound";
import type { Voice } from "../callout/sound";
import { Button, Muted, Pick, Row, Sheet, Switch } from "../ui";
import { parseTiles } from "../score/tiles";
import { changeLook, doraName, NAMES, useLook, yakuName, amount } from "./names";
import { Named } from "./Named";
import { TileFace } from "./TileFace";
import s from "./app.module.css";

interface SettingsProps {
  readonly style: StyleName;
  readonly onStyle: (style: StyleName) => void;
  readonly voice: Voice;
  readonly onVoice: (voice: Voice) => void;
  readonly onPreview: (yakuman: boolean) => void;
  readonly onClose: () => void;
}

const SAMPLE = parseTiles("3m0p7s1z7z");

export const Settings = ({ style, onStyle, voice, onVoice, onPreview, onClose }: SettingsProps) => {
  const look = useLook();
  return (
    <Sheet title="Settings" onClose={onClose}>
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
};
