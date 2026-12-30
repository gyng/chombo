/*
 * Reading a photo is over twice as fast on several cores. Browsers only allow that on a page sent with
 * certain headers, which tools/offline.ts adds from the second visit on.
 *
 * Not every phone copes, and one that doesn't may close the page without an error. So until a photo has
 * been read this way, a note is left while the reader works. If it is still there next time, one core it is.
 */
const NOTE = "chombo.cores";
type Note = "trying" | "fine" | "one";

const read = (): Note | null => { try { return localStorage.getItem(NOTE) as Note | null; } catch { return null; } };
const write = (note: Note | null) => { try { if (note) localStorage.setItem(NOTE, note); else localStorage.removeItem(NOTE); } catch { /* Then it is decided each time. */ } };

/** Memory shared between cores, as much as the reader may ask for. Some phones refuse. */
function canShare(): boolean {
  try {
    return new WebAssembly.Memory({ initial: 1, maximum: 65536, shared: true }).buffer instanceof SharedArrayBuffer;
  } catch { return false; }
}

let decided: number | null = null;

/** How many cores to read with. */
export function cores(): number {
  if (decided !== null) return decided;
  decided = 1;
  if (!globalThis.crossOriginIsolated) return decided;
  const note = read();
  if (note === "trying") write("one");
  if (note === "trying" || note === "one" || !canShare()) return decided;
  // Half, as the other half of a phone's are slow ones that would hold these up.
  decided = Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2)));
  return decided;
}

/** The reader sets to work. */
export function trying() {
  if (cores() === 1 || read() === "fine") return;
  write("trying");
  // Leaving is not failing.
  addEventListener("pagehide", untried, { once: true });
}
const untried = () => { if (read() === "trying") write(null); };

/** It is done, and it read a photo or only got ready. */
export const coped = (photo: boolean) => { if (!photo) untried(); else if (read() === "trying") write("fine"); };

/** It stopped or would not start. The next one uses one core, and `always` from then on. */
export function failed(always: boolean) {
  if (decided === null || decided === 1) return false;
  decided = 1;
  write(always ? "one" : null);
  return true;
}
