import { t } from "../i18n/i18n";
import type { YakuId, YakumanId } from "../score/types";

export const VOICES = [["anime", t("Anime girl")], ["yakuza", t("Yakuza")], ["off", t("Off")]] as const;
export type Voice = (typeof VOICES)[number][0];

export type Line =
  | Exclude<YakuId, "tsumo"> | YakumanId | "menzenTsumo" | "ron" | "tsumo" | "dora" | "ura" | "red5"
  | "mangan" | "haneman" | "baiman" | "sanbaiman" | "yakuman"
  | "chi" | "pon" | "kan" | "doubleRon" | "tripleRon" | "ryuukyoku" | "tenpai" | "noten";
export type Effect =
  | "slam" | "bang" | "gong" | "brush" | "fire" | "lightning" | "sparkle" | "blast"
  | "roar" | "synth" | "murmur" | "sting" | "rolling" | "strike" | "fanfare" | "jackpot"
  | "beam" | "moo" | "quack" | "launch" | "chime" | "applause" | "howl" | "harp" | "sneak" | "vault" | "slap";

const KEY = "chombo.voice";
export const savedVoice = (): Voice => VOICES.find(([voice]) => voice === localStorage.getItem(KEY))?.[0] ?? "anime";
export const saveVoice = (voice: Voice) => localStorage.setItem(KEY, voice);

const MUTED = "chombo.muted";
// There is no storage where the unit tests run.
let muted = globalThis.localStorage?.getItem(MUTED) === "yes";
const watching = new Set<() => void>();
export const isMuted = () => muted;
export function watchMuted(changed: () => void) {
  watching.add(changed);
  return () => { watching.delete(changed); };
}
/** Takes effect at once, on whatever is playing too. Call from a tap. */
export function setMuted(next: boolean) {
  muted = next;
  localStorage.setItem(MUTED, next ? "yes" : "no");
  const { currentTime } = unlockSound();
  // A few milliseconds, as a sudden cut would click.
  master!.gain.setTargetAtTime(next ? 0 : 1, currentTime, 0.008);
  for (const changed of watching) changed();
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
/** Where every sound goes, so that one switch silences them all. */
export function speakers(): AudioNode {
  unlockSound();
  return master!;
}
/** Phones only allow sound that starts from a tap, so call this from one. */
export function unlockSound() {
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
  }
  if (context.state !== "running") void context.resume();
  return context;
}

const loaded = new Map<string, Promise<AudioBuffer | null>>();
function load(path: string) {
  const known = loaded.get(path);
  if (known) return known;
  const sound = fetch(`sounds/${path}.mp3`)
    .then((response) => response.arrayBuffer())
    .then((bytes) => context!.decodeAudioData(bytes))
    // A missing sound should never stop the show.
    .catch(() => {
      // Try again next time.
      loaded.delete(path);
      return null;
    });
  loaded.set(path, sound);
  return sound;
}

const playing = new Set<AudioBufferSourceNode>();
/** Goes up at every hush, so a sound still loading then is not played late. */
let hushes = 0;
/** Start a sound and give back how long it lasts, in seconds. */
async function start(path: string, volume: number, wait = 0): Promise<number> {
  if (!context) return 0;
  const asked = hushes, at = context.currentTime + wait;
  const sound = await load(path);
  if (!sound || asked !== hushes) return 0;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = sound;
  gain.gain.value = volume;
  source.connect(gain).connect(master!);
  source.onended = () => playing.delete(source);
  playing.add(source);
  source.start(at);
  return sound.duration;
}

export const say = (voice: Voice, line: Line, /** In seconds. */ wait = 0) => (voice === "off" ? Promise.resolve(0) : start(`${voice}/${line}`, 1, wait));
export const sound = (voice: Voice, effect: Effect, volume = 0.55, /** In seconds. */ wait = 0) =>
  voice === "off" ? Promise.resolve(0) : start(effect, volume, wait);
export function prepare(voice: Voice, lines: readonly Line[], effects: readonly Effect[]) {
  if (voice === "off" || !context) return;
  for (const line of lines) void load(`${voice}/${line}`);
  for (const effect of effects) void load(effect);
}
export function hush() {
  hushes++;
  for (const source of playing) source.stop();
  playing.clear();
}
