import { clack } from "../look/feel";
import s from "./board.module.css";

/** Points change hands as the sticks they are at a real table. */
const FLIGHT = 520;
const STEP = 70;
/** How long until the first stick lands, for counting the points. */
export const LANDS = FLIGHT;
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Slide some sticks from one place to another, one after the other. */
export function slide(from: Element, to: Element, count: number, delay = 0) {
  if (still()) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const table = document.querySelector(".radix-themes") ?? document.body;
  const x = a.left + a.width / 2, y = a.top + a.height / 2;
  const dx = b.left + b.width / 2 - x, dy = b.top + b.height / 2 - y;
  for (let i = 0; i < count; i++) {
    const stick = document.createElement("span");
    stick.className = `${s.stick} ${s.flying}`;
    stick.setAttribute("aria-hidden", "true");
    stick.style.left = `${x}px`;
    stick.style.top = `${y}px`;
    table.append(stick);
    const turn = Math.random() * 80 - 40, aside = Math.random() * 24 - 12;
    const wait = delay + i * STEP;
    const moving = stick.animate([
      { transform: `translate(-50%, -50%) rotate(${turn}deg) scale(0.6)`, opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.12}px), calc(-50% + ${dy * 0.12 - 10}px)) rotate(${turn * 0.8}deg) scale(1.15)`, opacity: 1, offset: 0.2 },
      { transform: `translate(calc(-50% + ${dx * 0.75 + aside}px), calc(-50% + ${dy * 0.75 - 14}px)) rotate(${-turn * 0.3}deg) scale(1.1)`, opacity: 1, offset: 0.75 },
      { transform: `translate(calc(-50% + ${dx + aside}px), calc(-50% + ${dy}px)) rotate(${-turn * 0.5}deg) scale(0.9)`, opacity: 0 },
    ], { duration: FLIGHT, delay: wait, easing: "cubic-bezier(.4, 0, .3, 1)", fill: "both" });
    moving.onfinish = moving.oncancel = () => stick.remove();
    clack("tile", 0.45, (wait + FLIGHT * 0.9) / 1000);
  }
}
