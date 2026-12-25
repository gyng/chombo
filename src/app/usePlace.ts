import { useEffect, useState } from "react";
import { clack } from "../look/feel";

export const BUSY_KEY = "chombo.busy";
/** Straight to the table when there is something on it, or when that is what the app was opened for. index.html decides the same way. */
const startsAtHome = () => !/[?&]do=/.test(location.search) && !sessionStorage.getItem(BUSY_KEY)
  && (localStorage.getItem("chombo.game") ?? "[]") === "[]";
/** Whether this step of the browser's history is the table. */
const atTable = () => (history.state as { table?: boolean } | null)?.table === true;

/** Which screen is open. The phone's own back button leads home from any other. */
export function usePlace() {
  const [atHome, setAtHome] = useState(startsAtHome);
  useEffect(() => {
    const moved = () => { setAtHome(!atTable()); window.scrollTo({ top: 0 }); };
    addEventListener("popstate", moved);
    return () => removeEventListener("popstate", moved);
  }, []);
  const toTable = () => {
    if (!atHome) return;
    // The tiles riffle into place.
    for (let i = 0; i < 6; i++) clack("tile", 0.12 + i * 0.03, i * 0.045);
    history.pushState({ table: true }, "");
    setAtHome(false);
    window.scrollTo({ top: 0 });
  };
  const goHome = () => {
    if (atTable()) return history.back();
    setAtHome(true);
    window.scrollTo({ top: 0 });
  };
  return { atHome, toTable, goHome };
}
