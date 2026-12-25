import { useEffect, useSyncExternalStore } from "react";
import { warm } from "../scan/reader";

/** The release notes. */
export const NOTES = "https://github.com/gyng/chombo/blob/main/CHANGELOG.md";

/** Chrome's own event, not in the standard types. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

interface Installing {
  /** How it can be installed here: the browser asks, or somebody has to follow steps. */
  readonly how: "ask" | "steps" | null;
  /** A newer version has been fetched and waits to be used. */
  readonly update: boolean;
}

/** Opened from the home screen, without a browser around it. */
const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPhones and iPads never offer it by themselves. An iPad says it is a Mac, but no Mac has a touch screen. */
const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

let state: Installing = { how: null, update: false };
let prompt: InstallPrompt | null = null;
let waiting: ServiceWorker | null = null;
const watching = new Set<() => void>();
function change(next: Partial<Installing>) {
  state = { ...state, ...next };
  for (const changed of watching) changed();
}
export const useInstall = () => useSyncExternalStore((changed) => {
  watching.add(changed);
  return () => watching.delete(changed);
}, () => state);

export function askToInstall() {
  void prompt?.prompt();
  // It can only be used once. Chrome sends another if the answer was no.
  prompt = null;
  change({ how: null });
}
/** Swap to the new version. The page loads again once it has taken over. */
export function updateNow() {
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  waiting?.postMessage("take over");
}
export const putOff = () => change({ update: false });

/** An installed app should be able to scan without a signal, so get the models before they are needed. */
function prepare() {
  void navigator.storage?.persist?.();
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  setTimeout(() => warm(false), 4000);
}

/** Whether this page is already the version that waits, as it is when it was just loaded. That one then takes over quietly. */
const isCurrent = (next: ServiceWorker) => new Promise<boolean>((answer) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => answer(data === true);
  next.postMessage({ script: document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src }, [port2]);
});

/** Keep the screen on, as a phone lies untouched beside the table for minutes. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const hold = async () => {
      if (document.hidden) return;
      // Refused when the battery is low.
      const got = await navigator.wakeLock.request("screen").catch(() => null);
      if (over) void got?.release();
      else lock = got;
    };
    void hold();
    // The browser lets go whenever the page is hidden.
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, [on]);
}

/** Call once, early: the browser offers to install soon after the page opens. */
export function watchInstall() {
  addEventListener("beforeinstallprompt", (event) => {
    // Keeps Chrome's own banner away. It is in the menu instead.
    event.preventDefault();
    prompt = event as InstallPrompt;
    change({ how: "ask" });
  });
  addEventListener("appinstalled", () => { change({ how: null }); prepare(); });
  if (isApple() && !installed()) change({ how: "steps" });
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  addEventListener("load", async () => {
    const registration = await navigator.serviceWorker.register("sw.js").catch(console.warn);
    if (!registration) return;
    const ready = async () => {
      const next = registration.waiting;
      // Without a controller this is the first visit, not an update.
      if (!next || !navigator.serviceWorker.controller || (await isCurrent(next))) return;
      waiting = next;
      change({ update: true });
    };
    void ready();
    registration.addEventListener("updatefound", () => registration.installing?.addEventListener("statechange", () => void ready()));
    // An installed app can stay open for days.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void registration.update().catch(() => { /* No signal. */ }); });
    if (installed()) void navigator.serviceWorker.ready.then(prepare);
  });
}

/** What the app was opened to do, by a link, a home screen shortcut or a shared photo. Forgotten once read. docs/links.md lists them. */
export function openedFor(): string | null {
  const wanted = new URLSearchParams(location.search).get("do");
  if (wanted) history.replaceState(null, "", location.pathname);
  // The back button then leads home, as it does from a game opened there.
  if (wanted === "play") history.pushState({ play: true }, "");
  return wanted;
}
/** A photo shared from another app, left here by the service worker. */
export async function sharedPhoto(): Promise<Blob | null> {
  const kept = await caches.open("chombo-shared");
  const photo = await kept.match("photo");
  await kept.delete("photo");
  return photo ? photo.blob() : null;
}
