import { t } from "../i18n/i18n";
import { Mute } from "../sound/Mute";
import { useEffect, useRef, useState } from "react";
import { useClosable } from "./useClosable";
import { Named } from "../look/Named";
import { plainName } from "../look/names";
import { formatPoints } from "../look/words";
import { Button, FullScreen } from "../ui";
import s from "./callout.module.css";
import { openDragonStage } from "./dragon";
import { MANNERS } from "./show";
import type { Show } from "./show";
import { hush, prepare, say, sound } from "../sound/sound";
import type { Voice } from "../sound/sound";
import { openStage } from "./stage";
import type { Stage } from "./stage";
import { MAKERS } from "./styles";
import { WonHand } from "./WonHand";
import type { Hand } from "../score/types";

interface CalloutProps {
  readonly show: Show;
  readonly voice: Voice;
  /** The winning tile's picture. */
  readonly tileUrl: string | null;
  /** Null for a win entered by its worth alone. */
  readonly hand: Hand | null;
  readonly onClose: () => void;
}

/** Runs up to the total, quicker for small wins. */
const Points = ({ total, still }: { readonly total: number; readonly still: boolean }) => {
  const [shown, setShown] = useState(still ? total : 0);
  useEffect(() => {
    if (still) return;
    const from = performance.now(), length = Math.min(1500, 450 + total / 25);
    let next = 0;
    const round = total >= 1000 ? 100 : 1;
    const step = () => {
      const done = Math.min(1, (performance.now() - from) / length);
      setShown(done === 1 ? total : Math.round((total * (1 - (1 - done) ** 3)) / round) * round);
      if (done < 1) next = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(next);
  }, [total, still]);
  return <p className={s.points}><span aria-hidden="true">{formatPoints(shown)}</span><span className={s.spoken}>{formatPoints(total)}</span></p>;
};

const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const wait = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

/** Announce a win: the call, each yaku, then the points. Tap to skip ahead, and again to close. */
/** The points land within eight seconds, however many yaku there are. */
const TALKING = 6.9;
/** Styles with a punchline. The list waits for it. */
const STORIES: ReadonlySet<string> = new Set(["heist", "kaiju", "soap"]);

export const Callout = ({ show, voice, tileUrl, hand, onClose }: CalloutProps) => {
  const canvas = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(0);
  const [part, setPart] = useState<"call" | "list" | "end">("call");
  const [plain, setPlain] = useState(false);
  const skip = useRef<() => void>(() => {});

  useEffect(() => {
    const manner = MANNERS[show.style];
    let stage: Stage | null = null;
    try {
      const options = { tier: show.tier, tileUrl, calm: isCalm(), winds: show.dragons };
      stage = show.style === "dragon" ? openDragonStage(host.current!, options) : openStage(canvas.current!, MAKERS[show.style], options);
    } catch (error) {
      console.warn("No WebGL, so the win is shown without effects.", error);
      setPlain(true);
    }
    let run = 0;
    const finish = async () => {
      const mine = ++run;
      hush();
      setLanded(show.beats.length);
      stage?.end();
      for (const [effect, from, volume] of manner.closing) if (show.tier >= from) void sound(voice, effect, volume);
      if (show.tier >= 6 && show.style !== "dragon") void wait(0.5).then(() => { if (mine === run) void sound(voice, "roar", 0.9); });
      await wait(manner.lead);
      if (mine !== run) return;
      setPart("end");
      stage?.word(show.limit?.letters ?? show.call.letters, 1);
      await wait(0.15);
      if (mine === run && show.limit?.line) void say(voice, show.limit.line);
    };
    let ending = false;
    const end = () => {
      if (ending) return;
      ending = true;
      void finish();
    };
    skip.current = end;
    prepare(voice, [show.call.line, ...show.beats.map((beat) => beat.line), show.limit?.line ?? null].filter((line) => line !== null), ["slam", "sparkle", ...(manner.opening ? [manner.opening] : []), ...manner.closing.filter(([, from]) => show.tier >= from).map(([effect]) => effect), ...(show.tier >= 6 ? ["roar" as const] : [])]);

    const play = async () => {
      const mine = ++run;
      const over = () => mine !== run;
      const began = performance.now();
      stage?.word(show.call.letters, 0.35 + show.tier * 0.05);
      void sound(voice, "slam");
      if (manner.opening) void sound(voice, manner.opening, 0.5);
      await Promise.all([show.call.line && say(voice, show.call.line), wait(1.5)]);
      if (over()) return;
      stage?.shrink();
      setPart("list");
      await wait(0.25);
      for (let i = 0; i < show.beats.length && !over(); i++) {
        const beat = show.beats[i]!;
        setLanded(i + 1);
        stage?.tap(beat.dora ? 0.9 : 0.5);
        void sound(voice, beat.dora ? "sparkle" : "slam", beat.dora ? 0.5 : 0.25);
        // When time runs short, the rest rattle in without a word.
        const left = show.beats.length - i - 1, hurry = (performance.now() - began) / 1000 + 1.1 + left * 0.22 > TALKING;
        const length = beat.line && !hurry ? await say(voice, beat.line) : 0;
        await wait(hurry ? 0.2 : Math.max(length + 0.08, 0.6));
      }
      if (over()) return;
      await wait(0.25);
      if (!over()) end();
    };
    void play();
    return () => {
      run = -1;
      hush();
      stage?.close();
    };
  }, [show, voice, tileUrl]);

  const done = part === "end";
  const closable = useClosable(done);
  const tap = () => { if (closable) onClose(); else if (!done) skip.current(); };
  return (
    <FullScreen title={t("{what}, {points} points", { what: show.limit ? plainName(show.limit.name) : t("Win"), points: formatPoints(show.points) })} onClose={onClose}>
      <div className={s.stage} data-tier={show.tier} data-style={show.style} data-part={part} data-story={STORIES.has(show.style)} style={{ "--tier": show.tier }} onClick={tap}>
        {show.style === "dragon" ? <div ref={host} className={s.dragon} aria-hidden="true" /> : <canvas ref={canvas} aria-hidden="true" />}
        {plain && <p className={s.word}>{done ? show.limit?.letters ?? show.call.letters : show.call.letters}</p>}
        <div className={s.words}>
          <ol data-lines={show.beats.length > 7 ? "lots" : show.beats.length > 4 ? "many" : "few"}>
            {show.beats.slice(0, landed).map((beat, index) => (
              <li key={index} data-dora={beat.dora}>
                <span><Named name={beat.name} /></span>
                <span>{beat.worth}</span>
              </li>
            ))}
          </ol>
          {done && (
            <div className={s.total} role="status">
              {show.cheer && <p className={s.cheer}>{show.cheer}</p>}
              {show.limit && <p className={s.limit}><Named name={show.limit.name} /></p>}
              <Points total={show.points} still={isCalm()} />
            </div>
          )}
        </div>
        {hand && <WonHand hand={hand} />}
        <Mute className={s.mute} />
        <div className={s.action}>
          {/* The whole screen can be tapped too. This is for keyboards and screen readers. */}
          <Button look="primary" aria-disabled={done && !closable} onClick={(event) => { event.stopPropagation(); tap(); }}>
            {done ? t("Done") : t("Skip")}
          </Button>
        </div>
      </div>
    </FullScreen>
  );
};
