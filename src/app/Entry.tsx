import { useEffect, useEffectEvent, useRef } from "react";
import type { ReactNode } from "react";
import { holdTiles } from "./hold";
import s from "./app.module.css";

/** Everything about the hand being entered. Any tile in it can be held for its menu. */
export const Entry = ({ onHold, children }: { onHold: (key: number, tile: HTMLElement) => void; children: ReactNode }) => {
  const area = useRef<HTMLDivElement>(null);
  const held = useEffectEvent((tile: HTMLElement) => onHold(Number(tile.dataset["key"]), tile));
  useEffect(() => holdTiles(area.current!, (tile) => held(tile)), []);
  return <div ref={area} className={s.main} data-entry>{children}</div>;
};
