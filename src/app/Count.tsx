import { useLayoutEffect, useRef } from "react";
import { formatPoints } from "../look/words";
import { LANDS, still } from "./sticks";

/** Counts from the old number to the new one, as the sticks arrive. `first` is where to start when it appears. */
export const Count = ({ value, first = value }: { readonly value: number; readonly first?: number }) => {
  const place = useRef<HTMLSpanElement>(null), before = useRef(first);
  useLayoutEffect(() => {
    const from = before.current, shown = place.current!;
    before.current = value;
    if (from === value || still()) return;
    const start = performance.now() + (Math.abs(value - from) > 1000 ? LANDS * 0.7 : 0);
    let frame = 0;
    const tick = (now: number) => {
      const done = Math.min(1, Math.max(0, (now - start) / 700));
      shown.textContent = formatPoints(Math.round((from + (value - from) * (1 - (1 - done) ** 3)) / 100) * 100);
      if (done < 1) frame = requestAnimationFrame(tick);
    };
    tick(performance.now());
    return () => { cancelAnimationFrame(frame); shown.textContent = formatPoints(value); };
  }, [value]);
  return <span ref={place}>{formatPoints(value)}</span>;
};
