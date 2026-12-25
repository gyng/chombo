import type { YakuId, YakumanId } from "../score/types";

export const VOICES = [["anime", "Anime girl"], ["yakuza", "Yakuza"], ["off", "Off"]] as const;
export type Voice = (typeof VOICES)[number][0];

export type Line =
  | Exclude<YakuId, "tsumo"> | YakumanId | "menzenTsumo" | "ron" | "tsumo" | "dora" | "ura" | "red5"
  | "mangan" | "haneman" | "baiman" | "sanbaiman" | "yakuman"
  | "doubleRon" | "tripleRon" | "ryuukyoku" | "tenpai" | "noten";
export type Effect =
  | "slam" | "fire" | "lightning" | "sparkle" | "blast"
  | "roar" | "synth" | "murmur" | "sting" | "rolling" | "strike" | "fanfare" | "jackpot"
  | "beam" | "moo" | "quack" | "launch" | "chime" | "applause" | "howl" | "harp" | "sneak" | "vault" | "slap";

const KEY = "chombo.voice";
export const savedVoice = (): Voice => VOICES.find(([voice]) => voice === localStorage.getItem(KEY))?.[0] ?? "anime";
export const saveVoice = (voice: Voice) => localStorage.setItem(KEY, voice);

let context: AudioContext | null = null;
/** Phones only allow sound that starts from a tap, so call this from one. */
export function unlockSound() {
  context ??= new AudioContext();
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
async function start(path: string, volume: number): Promise<number> {
  if (!context) return 0;
  const asked = hushes;
  const sound = await load(path);
  if (!sound || asked !== hushes) return 0;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = sound;
  gain.gain.value = volume;
  source.connect(gain).connect(context.destination);
  source.onended = () => playing.delete(source);
  playing.add(source);
  source.start();
  return sound.duration;
}

export const say = (voice: Voice, line: Line) => (voice === "off" ? Promise.resolve(0) : start(`${voice}/${line}`, 1));
export const sound = (voice: Voice, effect: Effect, volume = 0.55) =>
  voice === "off" ? Promise.resolve(0) : start(effect, volume);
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
