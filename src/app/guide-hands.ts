import { t } from "../i18n/i18n";
import { parseTiles } from "../score/tiles";
import type { Tile } from "../score/tiles";
import type { Hand, MeldType, YakuId, YakumanId } from "../score/types";

/** An example hand, with the winning tile last. Called sets come after it. */
type Example = readonly [concealed: string, ...melds: (readonly [MeldType, string])[]];

export interface Entry {
  readonly id: YakuId | YakumanId;
  /** Han with nothing called. A yakuman has none. */
  readonly closed?: number;
  /** Han with a called set, or null when that rules it out. */
  readonly open?: number | null;
  /** Missing when it depends on how the hand was won, not on its tiles. */
  readonly example?: Example;
}

const yaku = (id: YakuId, closed: number, open: number | null, ...example: Example | []): Entry =>
  ({ id, closed, open, ...(example.length > 0 && { example: example as Example }) });
const yakuman = (id: YakumanId, ...example: Example | []): Entry =>
  ({ id, ...(example.length > 0 && { example: example as Example }) });

/** Every example is scored in guide-hands.test.ts, for a South player in the East round. */
export const RIICHI_GUIDE: readonly (readonly [heading: string, entries: readonly Entry[]])[] = [
  [t("{han} han", { han: 1 }), [
    yaku("riichi", 1, null),
    yaku("ippatsu", 1, null),
    yaku("tsumo", 1, null),
    yaku("pinfu", 1, null, "234567m34522p67s8s"),
    yaku("tanyao", 1, 1, "234678m444p6782s2s"),
    yaku("iipeikou", 1, null, "223344m567p9978s9s"),
    yaku("seatWind", 1, 1, "222z345m678p1145s6s"),
    yaku("roundWind", 1, 1, "111z345m678p1145s6s"),
    yaku("white", 1, 1, "555z345m678p1145s6s"),
    yaku("green", 1, 1, "666z345m678p1145s6s"),
    yaku("red", 1, 1, "777z345m678p1145s6s"),
    yaku("haitei", 1, 1),
    yaku("houtei", 1, 1),
    yaku("rinshan", 1, 1),
    yaku("chankan", 1, 1),
  ]],
  [t("{han} han", { han: 2 }), [
    yaku("doubleRiichi", 2, null),
    yaku("sanshoku", 2, 1, "23488m234s23467p8p"),
    yaku("ittsu", 2, 1, "123456789p55m23s4s"),
    yaku("chanta", 2, 1, "123m789p111z99s78m9m"),
    yaku("chiitoitsu", 2, null, "1133m5588p2277s4z4z"),
    yaku("toitoi", 2, 2, "222s66p44z4z", ["pon", "333m"], ["pon", "888p"]),
    yaku("sanankou", 2, 2, "222m555p888s11z67s5s"),
    yaku("sankantsu", 2, 2, "99p45m6m", ["openKan", "2222p"], ["closedKan", "7777s"], ["openKan", "3333z"]),
    yaku("sanshokuDoukou", 2, 2, "333p333s11z33378m6m"),
    yaku("honroutou", 2, 2, "11199s44z4z", ["pon", "111m"], ["pon", "999p"]),
    yaku("shousangen", 2, 2, "55566677z234m78p9p"),
  ]],
  [t("{han} han", { han: 3 }), [
    yaku("ryanpeikou", 3, null, "223344m667788p5s5s"),
    yaku("junchan", 3, 2, "123789m123p9978s9s"),
    yaku("honitsu", 3, 2, "12356799m444z22z2z"),
  ]],
  [t("{han} han", { han: 6 }), [yaku("chinitsu", 6, 5, "1233456785599m9m")]],
  [t("Yakuman"), [
    yakuman("tenhou"),
    yakuman("chiihou"),
    yakuman("kokushi", "119m19p19s123456z7z"),
    yakuman("kokushi13", "19m19p19s1234567z1z"),
    yakuman("suuankou", "222m555p888s1144z4z"),
    yakuman("suuankouTanki", "222m555p888s4441z1z"),
    yakuman("daisangen", "555666777z99p23m4m"),
    yakuman("shousuushii", "11122233344z67p8p"),
    yakuman("daisuushii", "111222333444z5p5p"),
    yakuman("tsuuiisou", "1112223335566z6z"),
    yakuman("chinroutou", "111999m111p99s99p9p"),
    yakuman("ryuuiisou", "223344666888s6z6z"),
    yakuman("chuuren", "1123455678999m1m"),
    yakuman("chuuren9", "1112345678999m5m"),
    yakuman("suukantsu", "6p6p", ["closedKan", "2222m"], ["openKan", "5555p"], ["openKan", "8888s"], ["closedKan", "3333z"]),
  ]],
];

export function handOf([tiles, ...melds]: Example): Hand {
  const concealed: readonly Tile[] = parseTiles(tiles);
  return {
    concealed, winningTile: concealed.at(-1)!,
    melds: melds.map(([type, all]) => ({ type, tiles: parseTiles(all) })),
  };
}
