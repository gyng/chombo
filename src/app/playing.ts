export const PLAY_KEY = "chombo.play";

/** Whether a game against the computer is waiting. Only looks at what was saved, so the home screen needs none of the game itself. */
export function isPlaying(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAY_KEY) ?? "null") as { version?: number; table?: { game?: { over?: boolean } } } | null;
    return saved?.version === 1 && saved.table?.game?.over === false;
  } catch {
    return false;
  }
}
