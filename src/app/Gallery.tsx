import { useState } from "react";
import { SIZES, STYLES } from "../callout/show";
import type { Size, StyleName } from "../callout/show";
import { Button, Choice, Row, Sheet, Switch, Title } from "../ui";
import s from "./gallery.module.css";

interface GalleryProps {
  readonly style: StyleName;
  readonly onStyle: (style: StyleName) => void;
  readonly onPlay: (style: StyleName, size: Size) => void;
  readonly onEnding: (ending: "double" | "draw") => void;
  readonly onClose: () => void;
}

const ENDINGS = [["double", "Double ron"], ["draw", "Exhaustive draw"]] as const;
const Poster = ({ name, title, onPlay }: { readonly name: string; readonly title: string; readonly onPlay: () => void }) => (
  <button type="button" className={s.poster} aria-label={`Play ${title}`} onClick={onPlay}>
    <img src={`${import.meta.env.BASE_URL}wins/${name}.webp`} alt="" width="300" height="400" loading="lazy" />
    <span className={s.play} aria-hidden="true" />
  </button>
);

/** Every win style, to play at any size and to pick from. */
export const Gallery = ({ style, onStyle, onPlay, onEnding, onClose }: GalleryProps) => {
  const [size, setSize] = useState<Size>("yakuman");
  // What to go back to when "Surprise me" is switched off.
  const [last, setLast] = useState<StyleName>(style === "random" ? "inferno" : style);
  return (
    <Sheet title="Win gallery" onClose={onClose}>
      <Choice label="Size of the win" fill value={size} options={SIZES} onChange={setSize} />
      <ul className={s.styles}>
        {STYLES.filter(([name]) => name !== "random").map(([name, title]) => (
          <li key={name} data-mine={name === style}>
            <Poster name={name} title={title} onPlay={() => onPlay(name, size)} />
            <span className={s.title}>{title}</span>
            <Button look={name === style ? "primary" : "plain"} aria-pressed={name === style} aria-label={`Use ${title}`}
              onClick={() => { setLast(name); onStyle(name); }}>
              {name === style ? "In use" : "Use"}
            </Button>
          </li>
        ))}
      </ul>
      <Row label="A surprise every win">
        <Switch label="A surprise every win" checked={style === "random"} onChange={(on) => onStyle(on ? "random" : last)} />
      </Row>
      <Title>Other endings</Title>
      <ul className={s.styles}>
        {ENDINGS.map(([name, title]) => <li key={name}><Poster name={name} title={title} onPlay={() => onEnding(name)} /><span className={s.title}>{title}</span></li>)}
      </ul>
    </Sheet>
  );
};
