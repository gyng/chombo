import type { CSSProperties } from "react";
import s from "./Wordmark.module.css";

const NAME = "Chombo";
const STEPS = 16;
const SHAPES = [1, 20, 40, 60, 80];

const between = (from: number, to: number) => from + Math.random() * (to - from);

/** Throw every letter about, differently each time, and let them settle. */
function spike(title: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const letter of title.children) {
    const frames = Array.from({ length: STEPS }, (_, step): Keyframe => {
      const force = (1 - step / STEPS) ** 1.4;
      const split = between(2, 9) * force;
      return {
        easing: "step-end",
        opacity: Math.random() < 0.18 * force ? 0 : 1,
        translate: `${between(-22, 22) * force}px ${between(-13, 13) * force}px`,
        transform: `skewX(${between(-50, 50) * force}deg) scale(${1 + between(-0.4, 0.9) * force}, ${1 + between(-0.6, 1.1) * force})`,
        textShadow: `${split}px 0 #ff0050, ${-split}px 0 #00e5ff`,
        fontVariationSettings: `"ELSH" ${SHAPES[Math.floor(between(0, SHAPES.length))]}`,
      };
    });
    // The last frame is left open, so each letter returns to whatever it was doing.
    letter.animate([...frames, {}], { duration: between(750, 1050), id: "spike" });
  }
}

/** The app name. Its letters glitch in on load, keep at it under the mouse, and go wild when pressed. */
export const Wordmark = () => (
  <h1 className={s.wordmark} aria-label={NAME} onPointerDown={(event) => spike(event.currentTarget)}>
    {[...NAME].map((letter, index) => (
      <span key={index} aria-hidden="true" style={{ "--i": index } as CSSProperties}>
        {letter}
      </span>
    ))}
  </h1>
);
