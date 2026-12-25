import type { Tile } from "../score/tiles";
import type { Hand } from "../score/types";
import type { Player } from "../game/game";
import type { Show } from "./show";

/** A tenpai hand, less any called sets, and what it was waiting for. */
export interface Shown {
  readonly tiles: readonly Tile[];
  readonly waits: readonly Tile[];
}

/** The other ways a hand can end. */
export type Moment =
  | {
    readonly for: "wins";
    /** Whoever sits soonest after the discarder comes first. */
    readonly winners: readonly { readonly name: string; readonly show: Show; readonly hand: Hand | null }[];
    readonly from: string; readonly tileUrl: string | null;
  }
  | { readonly for: "draw"; readonly players: readonly { readonly player: Player; readonly name: string; readonly ready: boolean; readonly change: number; /** What they showed, if anybody entered it. */ readonly shown?: Shown | undefined }[]; readonly tileUrl: string }
  | { readonly for: "abort"; readonly tileUrl: string };

export const ENDINGS = {
  ready: ["Tenpai", "聴牌", "Tenpai"], not: ["Noten", "不聴", "Noten"],
  double: ["Double ron", "ダブロン", "Daburon"], triple: ["Triple ron", "トリプルロン", "Toripuru ron"],
  draw: ["Exhaustive draw", "流局", "Ryuukyoku"], abort: ["Aborted hand", "途中流局", "Tochuu ryuukyoku"],
} as const;
export type EndingId = keyof typeof ENDINGS;
