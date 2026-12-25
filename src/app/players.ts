import { useSyncExternalStore } from "react";
import { isPastGame } from "../game/results";
import type { PastGame } from "../game/results";
import { formatPoints } from "./words";
import { stored } from "./stored";

const names = stored("chombo.names", (saved): readonly string[] =>
  Array.isArray(saved) && saved.length === 4 ? saved.map(String) : ["Player 1", "Player 2", "Player 3", "Player 4"]);
/** The four people at the table. */
export const useNames = () => useSyncExternalStore(names.watch, names.get);
export const namesNow = names.get;
export const rename = (player: number, name: string) => names.set(names.get().map((old, i) => (i === player ? name : old)));

const past = stored("chombo.past", (saved): readonly PastGame[] => (Array.isArray(saved) ? saved.filter(isPastGame) : []));
/** Newest first. */
export const usePast = () => useSyncExternalStore(past.watch, past.get);
export const forget = (id: string) => past.set(past.get().filter((game) => game.id !== id));
/** Saving the same game again replaces it. */
export const keep = (game: PastGame) => {
  const all = past.get();
  past.set(all.some(({ id }) => id === game.id) ? all.map((old) => (old.id === game.id ? game : old)) : [game, ...all]);
};

export const PLACES = ["1st", "2nd", "3rd", "4th"];
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatPoints(Math.abs(value))}`;
