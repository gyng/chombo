import { t } from "../i18n/i18n";
import { isDragon, isTerminalOrHonor, rankOf, suitOf } from "../score/tiles";
import type { Kind } from "../score/tiles";
import type {
  FuItem, FuReason, Group, Payment, Wait, YakuId, YakumanId,
} from "../score/types";

export const WINDS = [t("East"), t("South"), t("West"), t("North")] as const;

/** Name, then why it counts. */
export const YAKU: Record<YakuId | YakumanId, readonly [name: string, why: string]> = {
  riichi: [t("Riichi"), t("Declared ready with no called sets.")],
  doubleRiichi: [t("Double riichi"), t("Declared riichi on the first turn, before any calls.")],
  ippatsu: [t("Ippatsu"), t("Won within one turn of riichi, with no calls in between.")],
  tsumo: [t("Menzen tsumo"), t("Drew the winning tile yourself with no open sets.")],
  pinfu: [t("Pinfu"), t("All runs, a pair with no value, and a wait on both ends of a run.")],
  tanyao: [t("Tanyao"), t("No ones, nines, winds or dragons.")],
  iipeikou: [t("Iipeikou"), t("The same run twice in one suit, in a closed hand.")],
  seatWind: [t("Seat wind"), t("A triplet of your own wind.")],
  roundWind: [t("Round wind"), t("A triplet of the round's wind.")],
  white: [t("White dragon"), t("A triplet of white dragons.")],
  green: [t("Green dragon"), t("A triplet of green dragons.")],
  red: [t("Red dragon"), t("A triplet of red dragons.")],
  haitei: [t("Haitei"), t("Drew the last tile of the wall.")],
  houtei: [t("Houtei"), t("Won on the final discard.")],
  rinshan: [t("Rinshan kaihou"), t("Won on the replacement tile after a kan.")],
  chankan: [t("Chankan"), t("Won on a tile another player was adding to a pon.")],
  sanshoku: [t("Sanshoku doujun"), t("The same run in all three suits.")],
  ittsu: [t("Ittsu"), t("1-2-3, 4-5-6 and 7-8-9 in one suit.")],
  chanta: [t("Chanta"), t("Every set and the pair has a one, nine or honor.")],
  chiitoitsu: [t("Chiitoitsu"), t("Seven different pairs.")],
  toitoi: [t("Toitoi"), t("Four triplets or kans.")],
  sanankou: [t("Sanankou"), t("Three triplets completed without another player's tile.")],
  sankantsu: [t("Sankantsu"), t("Three kans.")],
  sanshokuDoukou: [t("Sanshoku doukou"), t("The same triplet in all three suits.")],
  honroutou: [t("Honroutou"), t("Only ones, nines and honors.")],
  shousangen: [t("Shousangen"), t("Two dragon triplets and a pair of the third.")],
  ryanpeikou: [t("Ryanpeikou"), t("Two different pairs of identical runs, in a closed hand.")],
  junchan: [t("Junchan"), t("Every set and the pair has a one or nine.")],
  honitsu: [t("Honitsu"), t("One suit plus honors.")],
  chinitsu: [t("Chinitsu"), t("One suit and nothing else.")],
  tenhou: [t("Tenhou"), t("The dealer's starting hand was already complete.")],
  chiihou: [t("Chiihou"), t("Won on your first draw, before any calls.")],
  kokushi: [t("Kokushi musou"), t("One of every one, nine and honor, plus a pair.")],
  kokushi13: [t("Kokushi, 13-sided wait"), t("One of each, waiting on any of the thirteen.")],
  suuankou: [t("Suuankou"), t("Four concealed triplets.")],
  suuankouTanki: [t("Suuankou tanki"), t("Four concealed triplets, waiting on the pair.")],
  daisangen: [t("Daisangen"), t("Triplets of all three dragons.")],
  shousuushii: [t("Shousuushii"), t("Three wind triplets and a pair of the fourth.")],
  daisuushii: [t("Daisuushii"), t("Triplets of all four winds.")],
  tsuuiisou: [t("Tsuuiisou"), t("Only winds and dragons.")],
  chinroutou: [t("Chinroutou"), t("Only ones and nines.")],
  ryuuiisou: [t("Ryuuiisou"), t("Only the all-green tiles.")],
  chuuren: [t("Chuuren poutou"), t("1112345678999 in one suit, plus any tile of it.")],
  chuuren9: [t("Chuuren, 9-sided wait"), t("1112345678999 in one suit, waiting on all nine.")],
  suukantsu: [t("Suukantsu"), t("Four kans.")],
};

export const WAITS: Record<Wait, string> = {
  ryanmen: t("Two-sided wait (ryanmen)"),
  kanchan: t("Middle wait (kanchan)"),
  penchan: t("Edge wait (penchan)"),
  shanpon: t("Two-pair wait (shanpon)"),
  tanki: t("Pair wait (tanki)"),
};

const HONORS = [...WINDS, t("White"), t("Green"), t("Red")];

const kindName = (kind: Kind): string =>
  suitOf(kind) === 3 ? HONORS[kind - 27]! : `${rankOf(kind)} ${["man", "pin", "sou"][suitOf(kind)]}`;

function groupName({ type, kind, open }: Group): string {
  if (type === "pair") return t("Pair of {tile}", { tile: kindName(kind) });
  const tile = kindName(kind);
  if (type === "run") return open ? t("Open run of {tile}", { tile }) : t("Concealed run of {tile}", { tile });
  if (type === "kan") return open ? t("Open kan of {tile}", { tile }) : t("Concealed kan of {tile}", { tile });
  return open ? t("Open triplet of {tile}", { tile }) : t("Concealed triplet of {tile}", { tile });
}

const FU: Record<Exclude<FuReason, "wait" | "pair" | "group">, string> = {
  base: t("Every hand"),
  sevenPairs: t("Seven pairs, always 25"),
  closedRon: t("Closed hand won by ron"),
  tsumo: t("Self-draw"),
  openPinfu: t("Open hand with no other fu"),
};

export function fuName({ reason, group }: FuItem, wait: Wait): string {
  if (reason === "wait") return WAITS[wait];
  if (reason === "pair" || reason === "group") return groupName(group!);
  return FU[reason];
}

/** Why a set, pair or wait is worth what it is. Null where the name says it all. */
export function fuWhy({ reason, group, fu }: FuItem): string | null {
  if (reason === "pair") return fu === 4 ? t("Both your wind and the round’s: 2 + 2") : isDragon(group!.kind) ? t("A pair of dragons") : t("A pair of a wind that counts");
  if (reason === "wait") return t("Only one kind of tile could win");
  if (reason !== "group") return null;
  const steps = ["2", ...(group!.open ? [] : [t("concealed ×2")]), ...(isTerminalOrHonor(group!.kind) ? [t("one, nine or honor ×2")] : []), ...(group!.type === "kan" ? [t("kan ×4")] : [])];
  return steps.length > 1 ? steps.join(" · ") : null;
}

/** toLocaleString does the same, but takes a slow phone a tenth of a second the first time. */
const points = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, ",");

/** Who pays what, largest first. */
export function paymentLines(payment: Payment): readonly (readonly [who: string, amount: string])[] {
  if (payment.type === "ron") return [[t("Discarder pays"), points(payment.discarder)]];
  if (payment.type === "dealerTsumo") return [[t("Everyone pays"), points(payment.each)]];
  return [
    [t("Dealer pays"), points(payment.dealer)],
    [t("Others pay"), points(payment.others)],
  ];
}

export const formatPoints = points;
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatPoints(Math.abs(value))}`;
