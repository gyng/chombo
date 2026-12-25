import { t } from "../i18n/i18n";
import { useSyncExternalStore } from "react";
import { isPastGame } from "../game/results";
import type { PastGame } from "../game/results";
import { stored } from "./stored";

const names = stored("chombo.names", (saved): readonly string[] =>
  Array.isArray(saved) && saved.length === 4 ? saved.map(String) : [t("Player 1"), t("Player 2"), t("Player 3"), t("Player 4")]);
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

export const PLACES = [t("1st"), t("2nd"), t("3rd"), t("4th")];
