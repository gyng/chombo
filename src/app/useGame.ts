import { useState } from "react";
import { handsPlayed } from "../game/game";
import type { Game } from "../game/game";

const KEY = "chombo.game";
/** Enough for every riichi and hand of a long game, so all of it can be listed. */
const MOST_UNDO = 300;

/** The game now, then earlier versions of it, newest first. */
type History = readonly Game[];

/** Whether something saved, perhaps by an older version, can still be shown. */
function isGame(value: unknown): value is Game {
  const { points, riichi, dealer, roundWind, honba, sticks } = (value ?? {}) as Partial<Game>;
  return Array.isArray(points) && points.length === 4 && points.every(Number.isFinite)
    && Array.isArray(riichi) && riichi.length === 4
    && [dealer, roundWind, honba, sticks].every(Number.isInteger);
}

function saved(): History {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) && value.every(isGame) ? value : [];
  } catch {
    return [];
  }
}

/** The game in progress, kept through a reload, with undo. */
export function useGame() {
  const [history, setHistory] = useState(saved);
  const save = (next: History) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setHistory(next);
  };
  return {
    game: history[0] ?? null,
    hands: handsPlayed(history),
    canUndo: history.length > 1,
    start: (game: Game) => save([{ ...game, id: Date.now().toString(36) }]),
    play: (game: Game) => save([game, ...history].slice(0, MOST_UNDO)),
    undo: () => save(history.slice(1)),
    end: () => save([]),
  };
}
