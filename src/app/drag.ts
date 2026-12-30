import { flushSync } from "react-dom";
import { clack } from "../look/feel";

/**
 * Lets the tiles of a hand be dragged into another order. While one is held the rest make way,
 * and only when it is dropped does the hand itself change. Sideways, or after a short hold, it lifts;
 * a swipe up or down still scrolls the page.
 */
export function dragTiles(hand: HTMLElement, onMove: (from: number, to: number) => void): () => void {
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let held: { tile: HTMLElement; id: number; x: number; y: number; hold: number } | null = null;
  let lifted: { tiles: HTMLElement[]; slots: DOMRect[]; from: number; to: number } | null = null;

  const place = (x: number, y: number) => {
    const { tiles, slots, from, to } = lifted!;
    const home = slots[from]!;
    tiles.forEach((tile, i) => {
      if (i === from) {
        tile.style.transform = `translate(${x - held!.x}px, ${y - held!.y - 6}px) scale(1.12)`;
        return;
      }
      const now = slots[i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i]!, was = slots[i]!;
      tile.style.transform = now === was ? "" : `translate(${now.left - was.left}px, ${now.top - was.top}px)`;
    });
    return { x: home.left + home.width / 2 + x - held!.x, y: home.top + home.height / 2 + y - held!.y };
  };
  const lift = () => {
    const tiles = [...hand.querySelectorAll<HTMLElement>(":scope > [data-loose]")], from = tiles.indexOf(held!.tile);
    if (from < 0 || tiles.length < 2) return;
    // Where they are now, not where a landing might have them.
    for (const tile of tiles) for (const moving of tile.getAnimations()) moving.finish();
    lifted = { tiles, slots: tiles.map((tile) => tile.getBoundingClientRect()), from, to: from };
    // Caught in the air, away from its place: bring it to the finger, which is where it will be dropped.
    const { left, right, top, bottom } = lifted.slots[from]!;
    if (held!.x < left || held!.x > right || held!.y < top || held!.y > bottom) {
      held!.x = (left + right) / 2;
      held!.y = (top + bottom) / 2;
    }
    held!.tile.setPointerCapture(held!.id);
    held!.tile.dataset["lifted"] = "";
    if (!still()) hand.dataset["dragging"] = "";
    clack("tile", 0.5);
  };
  const letGo = (drop: boolean) => {
    if (held) clearTimeout(held.hold);
    const was = held?.tile, move = lifted;
    held = lifted = null;
    if (!was || !move) return;
    const from = was.getBoundingClientRect();
    delete hand.dataset["dragging"];
    delete was.dataset["lifted"];
    for (const tile of move.tiles) tile.style.transform = "";
    if (drop && move.to !== move.from) flushSync(() => onMove(move.from, move.to));
    clack("table", 0.5);
    // The click that ends a drag isn't a tap.
    const swallow = (event: Event) => { event.stopPropagation(); event.preventDefault(); };
    addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", swallow, { capture: true }), 60);
    if (still()) return;
    const to = was.getBoundingClientRect();
    was.style.zIndex = "5";
    was.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(1.12)` }, { transform: "none" }],
      { duration: 220, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)" }).onfinish = () => { was.style.zIndex = ""; };
  };

  const down = (event: PointerEvent) => {
    const tile = (event.target as Element).closest<HTMLElement>("[data-loose]");
    if (!tile || held || event.button !== 0) return;
    held = { tile, id: event.pointerId, x: event.clientX, y: event.clientY, hold: window.setTimeout(() => { if (held && !lifted) lift(); if (lifted) place(held!.x, held!.y); }, 260) };
  };
  const moved = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.id) return;
    const { clientX: x, clientY: y } = event;
    if (!lifted) {
      if (Math.hypot(x - held.x, y - held.y) < 8) return;
      clearTimeout(held.hold);
      // A finger going up or down is scrolling.
      if (event.pointerType === "touch" && Math.abs(y - held.y) > Math.abs(x - held.x)) { held = null; return; }
      lift();
      if (!lifted) { held = null; return; }
    }
    const at = place(x, y);
    const far = ({ left, top, width, height }: DOMRect) => Math.hypot(left + width / 2 - at.x, top + height / 2 - at.y);
    const move: NonNullable<typeof lifted> = lifted!;
    const to = move.slots.reduce((best, slot, i) => (far(slot) < far(move.slots[best]!) ? i : best), 0);
    if (to === move.to) return;
    move.to = to;
    place(x, y);
    clack("tile", 0.2);
  };
  const up = (event: PointerEvent) => { if (event.pointerId === held?.id) letGo(true); };
  const cancel = (event: PointerEvent) => { if (event.pointerId === held?.id) letGo(false); };
  // Once a tile is lifted the page must not scroll under it.
  const touch = (event: TouchEvent) => { if (lifted) event.preventDefault(); };
  const menu = (event: Event) => { if (held) event.preventDefault(); };
  hand.addEventListener("pointerdown", down);
  hand.addEventListener("touchmove", touch, { passive: false });
  hand.addEventListener("contextmenu", menu);
  addEventListener("pointermove", moved);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", cancel);
  return () => {
    letGo(false);
    hand.removeEventListener("pointerdown", down);
    hand.removeEventListener("touchmove", touch);
    hand.removeEventListener("contextmenu", menu);
    removeEventListener("pointermove", moved);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", cancel);
  };
}
