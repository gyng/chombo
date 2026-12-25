import type { CSSProperties } from "react";
import s from "./Wordmark.module.css";

const NAME = "Chombo";
const STEPS = 16;
const SHAPES = { square: 1, circle: 20, grid: 40, triangle: 60, line: 80 };
const ALL = Object.values(SHAPES);
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const between = (from: number, to: number) => from + Math.random() * (to - from);

/** Throw every letter about, differently each time, and let them settle. */
function spike(title: HTMLElement) {
  if (still()) return;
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
        fontVariationSettings: `"ELSH" ${ALL[Math.floor(between(0, ALL.length))]}`,
      };
    });
    // The last frame is left open, so each letter returns to whatever it was doing.
    letter.animate([...frames, {}], { duration: between(750, 1050), id: "spike" });
  }
}

/** The letters are things too: they hop one after another when something big happens. */
export function rock(title: Element | null, force: number) {
  if (still()) return;
  [...(title?.children ?? [])].forEach((letter, index) => letter.animate([
    { transform: "none" },
    { transform: `translate(${between(-3, 3) * force}px, ${-20 * force}px) rotate(${between(-9, 9) * force}deg) scale(1.04, 0.94)`, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
    { transform: "translateY(3px) scale(1.05, 0.9)", offset: 0.55 },
    { transform: `translateY(${-5 * force}px) scale(0.98, 1.03)`, offset: 0.75 },
    { transform: "none" },
  ], { duration: 520, delay: index * 38, easing: "cubic-bezier(0.2, 0.8, 0.4, 1)", id: "rock" }));
}

interface WordmarkProps {
  /** What the pixels look like. "mixed" gives every letter its own. */
  readonly shape: keyof typeof SHAPES | "mixed";
  /** As the title of the home screen. */
  readonly big?: boolean;
  readonly onPress?: () => void;
}

/** The app name. Its letters glitch in on load, keep at it under the mouse, and go wild when pressed. */
export const Wordmark = ({ shape, big = false, onPress }: WordmarkProps) => (
  <h1
    className={s.wordmark} data-big={big} aria-label={NAME}
    onPointerDown={(event) => {
      spike(event.currentTarget);
      onPress?.();
    }}
  >
    {[...NAME].map((letter, index) => (
      <span
        key={index} aria-hidden="true"
        style={{ "--i": index, "--shape": shape === "mixed" ? ALL[index % ALL.length] : SHAPES[shape] } as CSSProperties}
      >
        {letter}
      </span>
    ))}
  </h1>
);
