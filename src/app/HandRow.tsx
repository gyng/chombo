import { useEffect, useEffectEvent, useRef } from "react";
import type { ReactNode } from "react";
import s from "./app.module.css";
import { dragTiles } from "./drag";

/** The tiles of the hand, which can be dragged into another order. */
export const HandRow = ({ onMove, children }: { onMove: (from: number, to: number) => void; children: ReactNode }) => {
  const row = useRef<HTMLDivElement>(null);
  const move = useEffectEvent(onMove);
  useEffect(() => dragTiles(row.current!, (from, to) => move(from, to)), []);
  return <div ref={row} className={s.hand} data-hand>{children}</div>;
};
