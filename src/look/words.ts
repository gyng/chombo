import { rankOf, suitOf } from "../score/tiles";
import type { Kind } from "../score/tiles";
import type {
  FuItem, FuReason, Group, Payment, Wait, YakuId, YakumanId,
} from "../score/types";

export const WINDS = ["East", "South", "West", "North"] as const;

/** Name, then why it counts. */
export const YAKU: Record<YakuId | YakumanId, readonly [name: string, why: string]> = {
  riichi: ["Riichi", "Declared ready with no called sets."],
  doubleRiichi: ["Double riichi", "Declared riichi on the first turn, before any calls."],
  ippatsu: ["Ippatsu", "Won within one turn of riichi, with no calls in between."],
  tsumo: ["Menzen tsumo", "Drew the winning tile yourself with no open sets."],
  pinfu: ["Pinfu", "All runs, a pair with no value, and a wait on both ends of a run."],
  tanyao: ["Tanyao", "No ones, nines, winds or dragons."],
  iipeikou: ["Iipeikou", "The same run twice in one suit, in a closed hand."],
  seatWind: ["Seat wind", "A triplet of your own wind."],
  roundWind: ["Round wind", "A triplet of the round's wind."],
  white: ["White dragon", "A triplet of white dragons."],
  green: ["Green dragon", "A triplet of green dragons."],
  red: ["Red dragon", "A triplet of red dragons."],
  haitei: ["Haitei", "Drew the last tile of the wall."],
  houtei: ["Houtei", "Won on the final discard."],
  rinshan: ["Rinshan kaihou", "Won on the replacement tile after a kan."],
  chankan: ["Chankan", "Won on a tile another player was adding to a pon."],
  sanshoku: ["Sanshoku doujun", "The same run in all three suits."],
  ittsu: ["Ittsu", "1-2-3, 4-5-6 and 7-8-9 in one suit."],
  chanta: ["Chanta", "Every set and the pair has a one, nine or honor."],
  chiitoitsu: ["Chiitoitsu", "Seven different pairs."],
  toitoi: ["Toitoi", "Four triplets or kans."],
  sanankou: ["Sanankou", "Three triplets completed without another player's tile."],
  sankantsu: ["Sankantsu", "Three kans."],
  sanshokuDoukou: ["Sanshoku doukou", "The same triplet in all three suits."],
  honroutou: ["Honroutou", "Only ones, nines and honors."],
  shousangen: ["Shousangen", "Two dragon triplets and a pair of the third."],
  ryanpeikou: ["Ryanpeikou", "Two different pairs of identical runs, in a closed hand."],
  junchan: ["Junchan", "Every set and the pair has a one or nine."],
  honitsu: ["Honitsu", "One suit plus honors."],
  chinitsu: ["Chinitsu", "One suit and nothing else."],
  tenhou: ["Tenhou", "The dealer's starting hand was already complete."],
  chiihou: ["Chiihou", "Won on your first draw, before any calls."],
  kokushi: ["Kokushi musou", "One of every one, nine and honor, plus a pair."],
  kokushi13: ["Kokushi, 13-sided wait", "One of each, waiting on any of the thirteen."],
  suuankou: ["Suuankou", "Four concealed triplets."],
  suuankouTanki: ["Suuankou tanki", "Four concealed triplets, waiting on the pair."],
  daisangen: ["Daisangen", "Triplets of all three dragons."],
  shousuushii: ["Shousuushii", "Three wind triplets and a pair of the fourth."],
  daisuushii: ["Daisuushii", "Triplets of all four winds."],
  tsuuiisou: ["Tsuuiisou", "Only winds and dragons."],
  chinroutou: ["Chinroutou", "Only ones and nines."],
  ryuuiisou: ["Ryuuiisou", "Only the all-green tiles."],
  chuuren: ["Chuuren poutou", "1112345678999 in one suit, plus any tile of it."],
  chuuren9: ["Chuuren, 9-sided wait", "1112345678999 in one suit, waiting on all nine."],
  suukantsu: ["Suukantsu", "Four kans."],
};

export const WAITS: Record<Wait, string> = {
  ryanmen: "Two-sided wait (ryanmen)",
  kanchan: "Middle wait (kanchan)",
  penchan: "Edge wait (penchan)",
  shanpon: "Two-pair wait (shanpon)",
  tanki: "Pair wait (tanki)",
};

const HONORS = [...WINDS, "White", "Green", "Red"];

const kindName = (kind: Kind): string =>
  suitOf(kind) === 3 ? HONORS[kind - 27]! : `${rankOf(kind)} ${["man", "pin", "sou"][suitOf(kind)]}`;

function groupName({ type, kind, open }: Group): string {
  if (type === "pair") return `Pair of ${kindName(kind)}`;
  return `${open ? "Open" : "Concealed"} ${type} of ${kindName(kind)}`;
}

const FU: Record<Exclude<FuReason, "wait" | "pair" | "group">, string> = {
  base: "Every hand",
  sevenPairs: "Seven pairs, always 25",
  closedRon: "Closed hand won by ron",
  tsumo: "Self-draw",
  openPinfu: "Open hand with no other fu",
};

export function fuName({ reason, group }: FuItem, wait: Wait): string {
  if (reason === "wait") return WAITS[wait];
  if (reason === "pair" || reason === "group") return groupName(group!);
  return FU[reason];
}

/** toLocaleString does the same, but takes a slow phone a tenth of a second the first time. */
const points = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, ",");

/** Who pays what, largest first. */
export function paymentLines(payment: Payment): readonly (readonly [who: string, amount: string])[] {
  if (payment.type === "ron") return [["Discarder pays", points(payment.discarder)]];
  if (payment.type === "dealerTsumo") return [["Everyone pays", points(payment.each)]];
  return [
    ["Dealer pays", points(payment.dealer)],
    ["Others pay", points(payment.others)],
  ];
}

export const formatPoints = points;
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatPoints(Math.abs(value))}`;
