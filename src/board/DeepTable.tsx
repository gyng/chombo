import { useEffect, useRef } from "react";
import type { CallStyle, TableStyle } from "../look/table-styles";
import type { TileStyle } from "../look/tile-styles";
import type { View } from "../table/table";
import { openBoard } from "./board";
import type { Blazing } from "./blaze";
import type { Board, Words } from "./board";
import type { Level } from "./light";

interface DeepTableProps {
  readonly view: View;
  readonly words: Words;
  readonly tiles: TileStyle;
  readonly level: Level;
  readonly table: TableStyle;
  readonly calls: CallStyle;
  readonly said: { readonly call: Blazing; readonly seat: number; readonly key: number; readonly sample: boolean } | null;
  /** The element whose place on the page the table takes. */
  readonly over: string;
  readonly className: string | undefined;
  readonly onReady: () => void;
  readonly onBroken: () => void;
  readonly onSlow: () => void;
  readonly onProgress: (part: number) => void;
}

/** The table drawn by the graphics chip, over the flat one. That one stays in the page for anybody who can't see this. */
export const DeepTable = ({ view, words, tiles, level, table, calls, said, over, className, onReady, onBroken, onSlow, onProgress }: DeepTableProps) => {
  const canvas = useRef<HTMLCanvasElement>(null), board = useRef<Board | null>(null), before = useRef(false);
  const latest = useRef({ view, words, tiles, table, calls, onReady, onBroken, onSlow, onProgress });
  useEffect(() => { latest.current = { view, words, tiles, table, calls, onReady, onBroken, onSlow, onProgress }; });

  useEffect(() => {
    // A new one each time, because a closed context never comes back.
    const sheet = document.createElement("canvas"), holder = canvas.current!.parentElement!;
    sheet.className = canvas.current!.className;
    sheet.setAttribute("aria-hidden", "true");
    holder.insertBefore(sheet, canvas.current);
    let opened: Board | null = null, gone = false;
    const lost = () => { if (!gone) latest.current.onBroken(); };
    try {
      opened = openBoard(sheet, {
        calm: matchMedia("(prefers-reduced-motion: reduce)").matches, style: latest.current.tiles, level, settled: before.current, onBroken: lost,
        onSlow: () => { if (!gone) latest.current.onSlow(); },
        onProgress: (part) => { if (!gone) latest.current.onProgress(part); },
        within: () => {
          const all = sheet.getBoundingClientRect(), { left, top, width, height } = holder.querySelector(over)!.getBoundingClientRect();
          return { left: left - all.left, top: top - all.top, width, height };
        },
      });
    } catch {
      lost();
    }
    const ready = opened;
    ready?.ready.then(() => {
      if (gone) return;
      board.current = ready;
      before.current = true;
      ready.lay(latest.current.table, latest.current.calls);
      ready.show(latest.current.view, latest.current.words);
      latest.current.onReady();
    }, lost);
    const resized = new ResizeObserver(() => ready?.resize());
    resized.observe(sheet);
    return () => {
      gone = true;
      resized.disconnect();
      board.current = null;
      ready?.close();
      sheet.remove();
    };
  }, [over, level]);

  useEffect(() => board.current?.show(view, words));
  useEffect(() => { void board.current?.dress(tiles); }, [tiles]);
  useEffect(() => { board.current?.lay(table, calls); }, [table, calls]);
  useEffect(() => { if (said) board.current?.called(said.call, said.seat, said.sample); }, [said?.key]);
  return <canvas ref={canvas} className={className} hidden />;
};
