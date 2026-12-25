import { useEffect, useState } from "react";
import { clack } from "../look/feel";

export const BUSY_KEY = "chombo.busy";
/** Straight to the table when there is something on it, or when that is what the app was opened for. index.html decides the same way. */
const startsAtHome = () => !/[?&](do|hand)=/.test(location.search) && !sessionStorage.getItem(BUSY_KEY)
  && (localStorage.getItem("chombo.game") ?? "[]") === "[]";
type Place = "home" | "table" | "play";
/** What this step of the browser's history shows. */
const here = (): Place => {
  const { table, play } = (history.state ?? {}) as { table?: boolean; play?: boolean };
  return table ? "table" : play ? "play" : "home";
};

/** Which screen is open. The phone's own back button leads home from any other. */
export function usePlace() {
  const [place, setPlace] = useState<Place>(() => (here() === "play" || /[?&]do=play\b/.test(location.search) ? "play" : startsAtHome() ? "home" : "table"));
  useEffect(() => {
    const moved = () => { setPlace(here()); window.scrollTo({ top: 0 }); };
    addEventListener("popstate", moved);
    return () => removeEventListener("popstate", moved);
  }, []);
  const leaveHome = (to: "table" | "play") => {
    if (place !== "home") return;
    // The tiles riffle into place.
    for (let i = 0; i < 6; i++) clack("tile", 0.12 + i * 0.03, i * 0.045);
    history.pushState({ [to]: true }, "");
    setPlace(to);
    window.scrollTo({ top: 0 });
  };
  const goHome = () => {
    if (here() !== "home") return history.back();
    setPlace("home");
    window.scrollTo({ top: 0 });
  };
  return { atHome: place === "home", atPlay: place === "play", toTable: () => leaveHome("table"), toPlay: () => leaveHome("play"), goHome };
}
