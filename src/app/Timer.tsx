import { t } from "../i18n/i18n";
import { useEffect, useState, useSyncExternalStore } from "react";
import { speakers, unlockSound } from "../sound/sound";
import { Button, Choice, Icon, Row, Sheet, Stepper } from "../ui";
import s from "./board.module.css";
import { stored } from "./stored";

interface Timer {
  readonly minutes: number;
  /** Milliseconds to go, from when it was last started or stopped. */
  readonly left: number;
  /** When it runs out, while it is running. */
  readonly ends: number | null;
}
const timer = stored("chombo.timer", (saved): Timer | null => {
  const { minutes, left, ends } = (saved ?? {}) as Partial<Timer>;
  return [minutes, left].every(Number.isFinite) && (ends === null || Number.isFinite(ends)) ? saved as Timer : null;
});
export const useTimer = () => useSyncExternalStore(timer.watch, timer.get);

const LENGTHS = ["25", "50", "75", "90"];
const full = (minutes: number): Timer => ({ minutes, left: minutes * 60_000, ends: null });
const leftOn = ({ left, ends }: Timer) => (ends === null ? left : Math.max(0, ends - Date.now()));
const startOrStop = (now: Timer) => {
  // Later it has to make a sound by itself, which needs a tap first.
  unlockSound();
  const left = leftOn(now);
  timer.set(left === 0 ? full(now.minutes) : { ...now, left, ends: now.ends === null ? Date.now() + left : null });
};
const clock = (left: number) => {
  const seconds = Math.ceil(left / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** Set on purpose, so it rings even with the tile clicks off. */
function ring() {
  const context = unlockSound();
  for (let i = 0; i < 9; i++) {
    const at = context.currentTime + 0.05 + i * 0.16 + Math.floor(i / 3) * 0.35;
    const tone = context.createOscillator(), gain = context.createGain();
    tone.type = "triangle";
    tone.frequency.value = [880, 1109, 1319][i % 3]!;
    gain.gain.setValueAtTime(0.35, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    tone.connect(gain).connect(speakers());
    tone.start(at);
    tone.stop(at + 0.3);
  }
  navigator.vibrate?.([200, 100, 200, 100, 400]);
}

/** The time left. A tap starts or stops it. */
export const Clock = () => {
  const now = useTimer();
  const [, redraw] = useState(0);
  const ends = now?.ends ?? null;
  useEffect(() => {
    if (ends === null) return;
    const tick = () => {
      if (Date.now() < ends) return redraw((count) => count + 1);
      const current = timer.get();
      if (current?.ends === ends) timer.set({ ...current, left: 0, ends: null });
      // Not for one that ran out while the app was closed.
      if (Date.now() - ends < 5000) ring();
    };
    tick();
    const beat = setInterval(tick, 250);
    return () => clearInterval(beat);
  }, [ends]);
  if (!now) return null;
  const left = readLeft(now);
  return (
    <Button
      className={s.clock} data-late={left <= 300_000} data-up={left === 0} look={left === 0 ? "primary" : "plain"}
      aria-label={left === 0 ? t("Time’s up. Reset the timer") : t(ends === null ? "Start the timer, {left} left" : "Pause the timer, {left} left", { left: clock(left) })}
      onClick={() => startOrStop(now)}
    >
      {left === 0 ? t("Time’s up") : <><Icon name={ends === null ? "play" : "pause"} />{clock(left)}</>}
    </Button>
  );
};
/** Not kept by the compiler, as it depends on the time. */
const readLeft = (now: Timer) => {
  "use no memo";
  return leftOn(now);
};

/** How long it runs. Opening this adds the timer, stopped. */
export const TimerSheet = ({ onClose }: { readonly onClose: () => void }) => {
  const now = useTimer();
  useEffect(() => { if (!timer.get()) timer.set(full(50)); }, []);
  if (!now) return null;
  const setMinutes = (minutes: number) => timer.set(full(minutes));
  return (
    <Sheet title={t("Timer")} onClose={onClose}>
      <Choice
        label={t("Length in minutes")} fill value={LENGTHS.includes(String(now.minutes)) ? String(now.minutes) : ""}
        options={LENGTHS.map((length) => [length, t("{minutes} min", { minutes: length })] as const)} onChange={(length) => setMinutes(Number(length))}
      />
      <Row label={t("Minutes")}><Stepper label={t("minutes")} from={1} to={300} value={now.minutes} onChange={setMinutes} /></Row>
      <Row label={t("Time left")}><Clock /></Row>
      <div className={s.pair}>
        <Button onClick={() => { timer.set(null); onClose(); }}>{t("Turn off")}</Button>
        <Button onClick={() => setMinutes(now.minutes)}>{t("Reset")}</Button>
      </div>
    </Sheet>
  );
};
