import type { Kind, Tile, Wind } from "./tiles";

export type MeldType = "chi" | "pon" | "openKan" | "closedKan";

export interface Meld {
  readonly type: MeldType;
  readonly tiles: readonly Tile[];
}

export interface Hand {
  /** Every tile not in a called set, including the winning tile. */
  readonly concealed: readonly Tile[];
  readonly melds: readonly Meld[];
  /** Must also appear in `concealed`. */
  readonly winningTile: Tile;
}

export interface Situation {
  readonly win: "tsumo" | "ron";
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  readonly riichi?: "single" | "double";
  readonly ippatsu?: boolean;
  /** Won on the last tile of the wall, or the discard after it. */
  readonly lastTile?: boolean;
  /** Won on the replacement tile after a kan. */
  readonly afterKan?: boolean;
  /** Won on a tile another player was adding to a pon. */
  readonly robbedKan?: boolean;
  /** Won by self-draw on the first uninterrupted turn: tenhou or chiihou. */
  readonly firstTurn?: boolean;
  readonly doraIndicators?: readonly Tile[];
  /** Only read when the hand declared riichi. */
  readonly uraIndicators?: readonly Tile[];
  readonly honba?: number;
  /** Riichi sticks on the table, including the winner's own. */
  readonly riichiSticks?: number;
}

export interface Rules {
  /** Allow all-simples with called sets. */
  readonly openTanyao: boolean;
  readonly redDora: boolean;
  readonly uraDora: boolean;
  /** Round 4 han 30 fu and 3 han 60 fu up to mangan. */
  readonly roundUpMangan: boolean;
  /** What 13 or more ordinary han is worth. */
  readonly countedLimit: "yakuman" | "sanbaiman";
  /** Pay double for the four rare waits and big four winds. */
  readonly doubleYakuman: boolean;
  /** Add separate yakuman together. */
  readonly stackYakuman: boolean;
  /** Fu for a pair that is both seat and round wind. */
  readonly doubleWindPairFu: 2 | 4;
}

export const TENHOU: Rules = {
  openTanyao: true,
  redDora: true,
  uraDora: true,
  roundUpMangan: false,
  countedLimit: "yakuman",
  doubleYakuman: false,
  stackYakuman: true,
  doubleWindPairFu: 4,
};

export type Wait = "ryanmen" | "kanchan" | "penchan" | "shanpon" | "tanki";

export interface Group {
  readonly type: "run" | "triplet" | "kan" | "pair";
  /** The lowest tile. */
  readonly kind: Kind;
  /** Called from another player, or a triplet finished by ron. */
  readonly open: boolean;
}

/** One way of reading the winning tiles. */
export interface Reading {
  readonly shape: "standard" | "sevenPairs" | "thirteenOrphans";
  readonly groups: readonly Group[];
  readonly wait: Wait;
}

export type YakuId =
  | "riichi" | "doubleRiichi" | "ippatsu" | "tsumo" | "pinfu" | "tanyao" | "iipeikou"
  | "seatWind" | "roundWind" | "white" | "green" | "red"
  | "haitei" | "houtei" | "rinshan" | "chankan"
  | "sanshoku" | "ittsu" | "chanta" | "chiitoitsu" | "toitoi" | "sanankou" | "sankantsu"
  | "sanshokuDoukou" | "honroutou" | "shousangen"
  | "ryanpeikou" | "junchan" | "honitsu" | "chinitsu";

export type YakumanId =
  | "tenhou" | "chiihou" | "kokushi" | "kokushi13" | "suuankou" | "suuankouTanki"
  | "daisangen" | "shousuushii" | "daisuushii" | "tsuuiisou" | "chinroutou" | "ryuuiisou"
  | "chuuren" | "chuuren9" | "suukantsu";

export interface Yaku {
  readonly id: YakuId;
  readonly han: number;
}

export interface Yakuman {
  readonly id: YakumanId;
  /** 1, or 2 when the rules pay it double. */
  readonly times: number;
}

export type FuReason =
  | "base" | "sevenPairs" | "closedRon" | "tsumo" | "openPinfu" | "wait" | "pair" | "group";

export interface FuItem {
  readonly reason: FuReason;
  readonly fu: number;
  /** The set or pair the fu is for. */
  readonly group?: Group;
}

export interface Dora {
  readonly dora: number;
  readonly ura: number;
  readonly red: number;
}

export type Limit = "mangan" | "haneman" | "baiman" | "sanbaiman" | "yakuman";

export type Payment =
  | { readonly type: "ron"; readonly discarder: number }
  | { readonly type: "dealerTsumo"; readonly each: number }
  | { readonly type: "tsumo"; readonly dealer: number; readonly others: number };

export interface Score {
  readonly reading: Reading;
  readonly yaku: readonly Yaku[];
  readonly yakuman: readonly Yakuman[];
  readonly dora: Dora;
  /** Yaku and dora together. 0 for a yakuman. */
  readonly han: number;
  /** Rounded. 0 for a yakuman. */
  readonly fu: number;
  /** Before rounding. Empty for a yakuman. */
  readonly fuItems: readonly FuItem[];
  readonly limit: Limit | null;
  /** What each player hands over, honba included. */
  readonly payment: Payment;
  /** Everything the winner collects, riichi sticks included. */
  readonly total: number;
}

export type Problem =
  | "tileCount" | "badMeld" | "tooManyCopies" | "badRedFive" | "winningTileMissing"
  | "badSituation" | "notWinningShape" | "noYaku";

export type ScoreResult =
  | { readonly ok: true; readonly score: Score }
  | { readonly ok: false; readonly problem: Problem; readonly message: string };
