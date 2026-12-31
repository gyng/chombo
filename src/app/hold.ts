/** Longer than it takes to lift a tile for dragging, so holding still is what opens the menu. */
const HELD = 600;
/** A finger is never quite still. */
const STILL = 10;

/** Calls back when a tile is held still, or clicked with the other mouse button, or when its menu is asked for by keyboard. */
export function holdTiles(area: HTMLElement, onHold: (tile: HTMLElement) => void): () => void {
  let held: { tile: HTMLElement; id: number; x: number; y: number; timer: number } | null = null;
  /** The menu is open, and the finger that opened it still down. */
  let opened = false;
  const tileAt = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-loose]");
  const drop = () => { if (held) clearTimeout(held.timer); held = null; };
  const open = () => {
    const { tile, id } = held!;
    drop();
    opened = true;
    // It may have been lifted by now, so put it down first.
    tile.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, bubbles: true }));
    navigator.vibrate?.(15);
    onHold(tile);
  };
  const down = (event: PointerEvent) => {
    drop();
    opened = false;
    const tile = tileAt(event);
    if (tile && event.button === 0 && event.isPrimary) held = { tile, id: event.pointerId, x: event.clientX, y: event.clientY, timer: window.setTimeout(open, HELD) };
  };
  const moved = (event: PointerEvent) => { if (held?.id === event.pointerId && Math.hypot(event.clientX - held.x, event.clientY - held.y) > STILL) drop(); };
  // Letting go is no tap, which would open the tile for a swap.
  const click = (event: Event) => { if (opened) { opened = false; event.stopPropagation(); event.preventDefault(); } };
  // Nor may the tile under the finger take the focus, which would close the menu.
  const lifted = (event: TouchEvent) => { if (opened) { opened = false; if (event.cancelable) event.preventDefault(); } };
  const menu = (event: Event) => {
    const tile = tileAt(event);
    if (!tile) return;
    event.preventDefault();
    // Some phones send this for a long press as well.
    if (opened || held) return;
    onHold(tile);
  };
  area.addEventListener("pointerdown", down);
  area.addEventListener("contextmenu", menu);
  area.addEventListener("click", click, { capture: true });
  area.addEventListener("touchend", lifted, { passive: false });
  addEventListener("pointermove", moved);
  addEventListener("pointerup", drop);
  addEventListener("pointercancel", drop);
  addEventListener("scroll", drop, { passive: true });
  return () => {
    drop();
    area.removeEventListener("pointerdown", down);
    area.removeEventListener("contextmenu", menu);
    area.removeEventListener("click", click, { capture: true });
    area.removeEventListener("touchend", lifted);
    removeEventListener("pointermove", moved);
    removeEventListener("pointerup", drop);
    removeEventListener("pointercancel", drop);
    removeEventListener("scroll", drop);
  };
}
