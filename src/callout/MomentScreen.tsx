import { t } from "../i18n/i18n";
import { Mute } from "../sound/Mute";
import { useEffect, useRef, useState } from "react";
import { useClosable } from "./useClosable";
import { Named } from "../look/Named";
import { endingName, plainName } from "../look/names";
import { clack } from "../look/feel";
import { spokenName, TileFace } from "../look/TileFace";
import { formatPoints, signed } from "../look/words";
import { Button, FullScreen } from "../ui";
import s from "./callout.module.css";
import { openDragonStage } from "./dragon";
import type { Moment, Shown } from "./moment";
import { hush, prepare, say, sound } from "../sound/sound";
import type { Line, Voice } from "../sound/sound";
import { hitAt } from "./lettering";
import { openStage } from "./stage";
import type { Stage } from "./stage";
import { MAKERS } from "./styles";
import { river } from "./styles/river";
import { Turning } from "./Turning";
import { WonHand } from "./WonHand";

interface MomentScreenProps {
  readonly moment: Moment;
  readonly voice: Voice;
  readonly onClose: () => void;
}

const wait = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

function planOf(moment: Moment): { letters: string; line: Line; title: string; steps: number } {
  if (moment.for === "wins") {
    const triple = moment.winners.length > 2;
    return { letters: triple ? "トリロン" : "ダブロン", line: triple ? "tripleRon" : "doubleRon", title: plainName(endingName(triple ? "triple" : "double")), steps: moment.winners.length };
  }
  return { letters: "流局", line: "ryuukyoku", title: plainName(endingName(moment.for)), steps: moment.for === "draw" ? 4 : 0 };
}

const HIDDEN = Array.from({ length: 13 }, (_, i) => i);
/** What is on the table in front of a player after a draw: a hand turned over, or one that stays a secret. */
const Rack = ({ ready, shown }: { readonly ready: boolean; readonly shown: Shown | undefined }) => shown ? (
  <span className={s.rack} role="img" aria-label={t("{tiles}, waiting on {waits}", { tiles: shown.tiles.map(spokenName).join(", "), waits: shown.waits.map(spokenName).join(", ") })}>
    <span className={s.set} style={{ flexGrow: shown.tiles.length }}>{shown.tiles.map((tile, i) => <Turning key={i} tile={tile} how="open" at={i} />)}</span>
    <span className={s.set} data-wins="true" style={{ flexGrow: Math.min(3, shown.waits.length) }}>
      {shown.waits.slice(0, 3).map((tile, i) => <span key={i} className={s.one} data-real style={{ "--at": shown.tiles.length + i * 3 }}><TileFace tile={tile} /></span>)}
    </span>
    {shown.waits.length > 3 && <span className={s.more}>+{shown.waits.length - 3}</span>}
  </span>
) : (
  <span className={s.rack} aria-hidden="true">
    <span className={s.set} style={{ flexGrow: 13 }}>{HIDDEN.map((i) => <Turning key={i} tile={null} how={ready ? "stand" : "fold"} at={i} />)}</span>
  </span>
);

/** Two or more winners at once, or none. Tap to skip ahead, and again to close. */
export const MomentScreen = ({ moment, voice, onClose }: MomentScreenProps) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  const canvas = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null);
  const plan = planOf(moment);
  /** -1 while the word has the screen to itself. */
  const [landed, setLanded] = useState(-1);
  const [done, setDone] = useState(false);
  const closable = useClosable(done);
  const [plain, setPlain] = useState(false);
  const skip = useRef<() => void>(() => {});
  const shows = moment.for === "wins" ? moment.winners.map(({ show }) => show) : [];
  // The biggest hand sets the scene.
  const best = shows.toSorted((a, b) => b.points - a.points)[0];
  const style = best?.style ?? null;

  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { letters, line, steps } = planOf(moment);
    let stage: Stage | null = null;
    try {
      const options = { tier: best?.tier ?? 1, tileUrl: moment.tileUrl, calm, winds: undefined };
      stage = style === "dragon" ? openDragonStage(host.current!, options) : openStage(canvas.current!, style ? MAKERS[style] : river, options);
    } catch (error) {
      console.warn("No WebGL, so this is shown without effects.", error);
      setPlain(true);
    }
    const wins = moment.for === "wins";
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      hush();
      setLanded(steps);
      setDone(true);
      stage?.shrink();
      stage?.end();
      if (wins) void sound(voice, "blast", 0.6);
    };
    skip.current = finish;
    prepare(voice, wins ? [line] : [line, "tenpai", "noten"], wins ? ["slam", "bang", "brush", "blast"] : ["slam", "brush", "murmur"]);
    const play = async () => {
      await Promise.race([stage?.ready, wait(2.5)]);
      if (over) return;
      stage?.word(letters, wins ? 0.9 : 0.4, 0.3);
      for (let i = 0; i < letters.length; i++) {
        void sound(voice, "brush", wins ? 0.5 : 0.3, i * 0.3);
        void sound(voice, wins ? "bang" : "slam", wins ? 0.6 : 0.3, hitAt(i, 0.3));
      }
      if (!wins) void sound(voice, "murmur", 0.35);
      await Promise.all([say(voice, line), wait(1.7)]);
      if (over) return;
      stage?.shrink();
      setLanded(0);
      await wait(0.3);
      for (let i = 0; i < steps && !over; i++) {
        setLanded(i + 1);
        stage?.tap(wins ? 1 : 0.35);
        void sound(voice, "slam", wins ? 0.7 : 0.25);
        if (moment.for === "draw") {
          // Say each word once, rather than four times over.
          const { ready, shown } = moment.players[i]!, first = moment.players.findIndex((other) => other.ready === ready) === i;
          if (first) void say(voice, ready ? "tenpai" : "noten");
          if (calm) clack("table", 0.5);
          // Turned over one by one, or knocked down all at once.
          else if (shown) for (let at = 0; at < shown.tiles.length; at += 2) clack("tile", 0.35, 0.15 + at * 0.03);
          else if (!ready) for (let at = 0; at < 4; at++) clack("table", 0.7 - at * 0.15, 0.42 + at * 0.05);
          await wait(Math.max(first ? 0.8 : 0.45, shown ? 0.9 : 0));
        } else await wait(1.1);
      }
      finish();
    };
    void play();
    return () => { over = true; hush(); stage?.close(); };
  }, [moment, voice, style, best]);

  const tap = () => { if (closable) onClose(); else if (!done) skip.current(); };
  return (
    <FullScreen title={plan.title} onClose={onClose}>
      <div className={s.stage} data-moment={moment.for} data-part={done ? "end" : "list"} onClick={tap}>
        {style === "dragon" ? <div ref={host} className={s.dragon} aria-hidden="true" /> : <canvas ref={canvas} aria-hidden="true" />}
        {plain && landed < 0 && <p className={s.word}>{plan.letters}</p>}
        {landed >= 0 && (
          <div className={s.moment} role="status">
            <p className={s.momentTitle}><Named name={endingName(moment.for === "wins" ? (moment.winners.length > 2 ? "triple" : "double") : moment.for)} /></p>
            {moment.for === "wins" && <>
              <p className={s.from}>{t("from {who}", { who: moment.from })}</p>
              <ol className={s.winners} data-many={moment.winners.length > 2}>
                {moment.winners.slice(0, landed).map(({ name, show, hand }, i) => (
                  <li key={i}>
                    <p className={s.who}><strong>{name}</strong><strong>{formatPoints(show.points)}</strong></p>
                    {hand && <WonHand hand={hand} still />}
                    <p className={s.why}>{[...show.beats.map(({ name: yaku }) => plainName(yaku)), ...(show.limit ? [plainName(show.limit.name)] : [])].join(" · ")}</p>
                  </li>
                ))}
              </ol>
              {done && <p className={s.sum}>{formatPoints(shows.reduce((sum, { points }) => sum + points, 0))}</p>}
            </>}
            {moment.for === "draw" && (
              <ol className={s.hands}>
                {moment.players.slice(0, landed).map(({ player, name, ready, change, shown }) => (
                  <li key={player} data-ready={ready}>
                    <strong>{name}</strong>
                    <span className={s.stamp}><Named name={endingName(ready ? "ready" : "not")} /></span>
                    <span className={s.change}>{done && (change ? signed(change) : "±0")}</span>
                    <Rack ready={ready} shown={shown} />
                  </li>
                ))}
              </ol>
            )}
            {moment.for === "abort" && <p className={s.from}>{t("Same dealer, one more honba")}</p>}
          </div>
        )}
        <Mute className={s.mute} />
        <div className={s.action}>
          <Button look="primary" aria-disabled={done && !closable} onClick={(event) => { event.stopPropagation(); tap(); }}>{done ? t("Done") : t("Skip")}</Button>
        </div>
      </div>
    </FullScreen>
  );
};
