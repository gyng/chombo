import { useState } from "react";
import { SAMPLE_HANDS, sampleShow, savedStyle, saveStyle } from "../callout/show";
import type { Show, Size, StyleName } from "../callout/show";
import type { Moment, Shown } from "../callout/moment";
import { drawPayments, PLAYERS } from "../game/game";
import type { Player } from "../game/game";
import { waitsOf } from "../score/discard";
import { parseTiles, tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import type { Hand } from "../score/types";
import { useLook } from "../look/names";
import { artOf } from "../look/tile-styles";
import { savedVoice, saveVoice, say, unlockSound } from "../sound/sound";
import type { Voice } from "../sound/sound";
import { namesNow } from "./players";

const SAMPLE_TENPAI: Partial<Record<Player, string>> = { 0: "234567m33567p78s", 2: "111222333m4455z" };
/** Only a finished tenpai hand is worth showing. */
export function shownOf(tiles: readonly Tile[]): Shown | undefined {
  const waits = waitsOf(tiles);
  return waits?.length ? { tiles, waits: waits.map((kind) => ({ kind, red: false })) } : undefined;
}
const winning = (tiles: string): Hand => {
  const concealed = parseTiles(tiles);
  return { concealed, melds: [], winningTile: concealed.at(-1)! };
};

/** The full screens for the end of a hand, whoever or whatever is keeping score. Endings.tsx draws them. */
export function useEndings() {
  const look = useLook();
  const [voice, setVoice] = useState(savedVoice);
  const [style, setStyle] = useState(savedStyle);
  const [won, setWon] = useState<{ show: Show; tileUrl: string | null; hand: Hand | null } | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  const tileArt = (tile: string) => artOf(look.tiles, tile);

  /** One winner. Call this and `show` from a tap, or the phone will not allow the sound. */
  const celebrate = (next: Show, hand: Hand | null) => {
    unlockSound();
    setWon({ show: next, tileUrl: hand ? tileArt(tileName(hand.winningTile)) : null, hand });
  };
  /** Any other ending. */
  const show = (next: Moment) => { unlockSound(); setMoment(next); };
  /** Show off a style with a made-up win. */
  const preview = (next: StyleName, size: Size) => celebrate(sampleShow(next, size), winning(SAMPLE_HANDS[size]));
  /** The same for the other endings, with made-up players. */
  const previewEnding = (ending: "double" | "draw") => {
    if (ending === "draw") {
      const change = drawPayments([0, 2]);
      return show({ for: "draw", tileUrl: tileArt("1z"), players: PLAYERS.map((player) => ({ player, name: namesNow()[player]!, ready: change[player] > 0, change: change[player], shown: shownOf(parseTiles(SAMPLE_TENPAI[player] ?? "")) })) });
    }
    const first = sampleShow(style, "huge");
    show({
      for: "wins", from: namesNow()[3]!, tileUrl: tileArt("8s"),
      winners: [
        { name: namesNow()[0]!, show: first, hand: winning(SAMPLE_HANDS.huge) },
        { name: namesNow()[1]!, show: sampleShow(first.style, "big"), hand: winning(SAMPLE_HANDS.big) },
      ],
    });
  };
  const changeStyle = (next: StyleName) => { saveStyle(next); setStyle(next); };
  const changeVoice = (next: Voice) => {
    unlockSound();
    saveVoice(next);
    setVoice(next);
    void say(next, "ron");
  };
  const close = () => { setWon(null); setMoment(null); };
  return { voice, style, won, moment, tileArt, celebrate, show, preview, previewEnding, changeStyle, changeVoice, close };
}
