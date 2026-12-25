import { language, languageName, t } from "../i18n/i18n";
import { useSyncExternalStore } from "react";
import { RULESETS } from "../rulesets";
import type { RulesetId } from "../rulesets";
import type { Limit, MeldType, YakuId, YakumanId } from "../score/types";
import { keepArt, TILE_STYLES } from "./tile-styles";
import type { TileStyle } from "./tile-styles";
import regional from "./regional-names.txt?raw";

export const NAMES = [
  ["both", t("Native and English")], ["english", t("English")], ["roman", t("Transliterated")], ["native", t("Native")],
] as const;
export type Names = (typeof NAMES)[number][0];

/** The shapes the title's pixels can take, with what the font calls them. */
export const TITLES = [["square", t("Square")], ["circle", t("Circle")], ["grid", t("Grid")], ["triangle", t("Triangle")], ["line", t("Line")], ["mixed", t("Mixed")]] as const;
export type Title = (typeof TITLES)[number][0];

/** How names and tiles are shown. Kept outside React, because the win callout is planned outside it too. */
import { CALL_STYLES, TABLES } from "./table-styles";
import type { CallStyle, TableStyle } from "./table-styles";

export interface Look {
  readonly names: Names;
  /** Numbers and letters in the corners of the tiles. */
  readonly marks: boolean;
  readonly title: Title;
  readonly tiles: TileStyle;
  /** Tiles as real blocks, rather than flat ones drawn to look like it. */
  readonly solid: boolean;
  readonly table: TableStyle;
  readonly calls: CallStyle;
}

const stored = (key: string) => (typeof localStorage === "undefined" ? null : localStorage.getItem(key));
let look: Look = {
  names: NAMES.find(([id]) => id === stored("chombo.language"))?.[0] ?? "both", marks: stored("chombo.marks") === "on",
  title: TITLES.find(([id]) => id === stored("chombo.title"))?.[0] ?? "square",
  tiles: TILE_STYLES.find(([id]) => id === stored("chombo.tiles"))?.[0] ?? "classic", solid: stored("chombo.solid") !== "off",
  table: TABLES.find(([id]) => id === stored("chombo.table"))?.[0] ?? "green", calls: CALL_STYLES.find(([id]) => id === stored("chombo.calls"))?.[0] ?? "fire",
};
const dress = () => { if (typeof document !== "undefined") document.documentElement.dataset["tiles"] = look.tiles; };
dress();
const watching = new Set<() => void>();
export const currentLook = () => look;
export function changeLook(change: Partial<Look>) {
  look = { ...look, ...change };
  dress();
  if (change.tiles) keepArt(change.tiles);
  localStorage.setItem("chombo.language", look.names);
  localStorage.setItem("chombo.marks", look.marks ? "on" : "off");
  localStorage.setItem("chombo.title", look.title);
  localStorage.setItem("chombo.tiles", look.tiles);
  localStorage.setItem("chombo.table", look.table);
  localStorage.setItem("chombo.calls", look.calls);
  localStorage.setItem("chombo.solid", look.solid ? "on" : "off");
  for (const changed of watching) changed();
}
export const useLook = () => useSyncExternalStore((changed) => {
  watching.add(changed);
  return () => watching.delete(changed);
}, currentLook);

/** A name as it will be shown. The native part keeps its language, so it is drawn and read out properly. */
export interface Name {
  readonly native: string | null;
  readonly text: string | null;
  readonly lang: string;
}

type Entry = readonly [english: string, native: string, roman: string];

/** Japanese and Chinese readers already see the names in their own characters, so twice would be once too many. */
const OWN_CHARACTERS = /^(ja|zh)/.test(language);
/** What there is to choose between. */
export const nameChoices = (): readonly (readonly [Names, string])[] =>
  OWN_CHARACTERS ? [["both", languageName(language)], ["roman", t("Transliterated")], ["native", t("Native")]] : NAMES;
export const chosenNames = ({ names }: Look): Names => (OWN_CHARACTERS && names === "english" ? "both" : names);

function show([english, native, roman]: Entry, lang: string): Name {
  const names = OWN_CHARACTERS && look.names === "both" ? "english" : look.names;
  return {
    lang,
    native: names === "native" || names === "both" ? native : null,
    text: names === "native" ? null : names === "roman" ? roman : t(english),
  };
}

const YAKU: Record<YakuId | YakumanId, Entry> = {
  riichi: ["Riichi", "立直", "Riichi"],
  doubleRiichi: ["Double riichi", "ダブル立直", "Daburu riichi"],
  ippatsu: ["One shot", "一発", "Ippatsu"],
  tsumo: ["Concealed self-draw", "門前清自摸和", "Menzen tsumo"],
  pinfu: ["All runs", "平和", "Pinfu"],
  tanyao: ["All simples", "断幺九", "Tanyao"],
  iipeikou: ["Twin runs", "一盃口", "Iipeikou"],
  seatWind: ["Seat wind", "自風", "Jikaze"],
  roundWind: ["Round wind", "場風", "Bakaze"],
  white: ["White dragon", "白", "Haku"],
  green: ["Green dragon", "發", "Hatsu"],
  red: ["Red dragon", "中", "Chun"],
  haitei: ["Last draw", "海底摸月", "Haitei"],
  houtei: ["Last discard", "河底撈魚", "Houtei"],
  rinshan: ["After a kan", "嶺上開花", "Rinshan kaihou"],
  chankan: ["Robbing a kan", "槍槓", "Chankan"],
  sanshoku: ["Three-color runs", "三色同順", "Sanshoku doujun"],
  ittsu: ["Full straight", "一気通貫", "Ittsu"],
  chanta: ["Outside hand", "混全帯幺九", "Chanta"],
  chiitoitsu: ["Seven pairs", "七対子", "Chiitoitsu"],
  toitoi: ["All triplets", "対々和", "Toitoi"],
  sanankou: ["Three concealed triplets", "三暗刻", "Sanankou"],
  sankantsu: ["Three kans", "三槓子", "Sankantsu"],
  sanshokuDoukou: ["Three-color triplets", "三色同刻", "Sanshoku doukou"],
  honroutou: ["Terminals and honors", "混老頭", "Honroutou"],
  shousangen: ["Little three dragons", "小三元", "Shousangen"],
  ryanpeikou: ["Two twin runs", "二盃口", "Ryanpeikou"],
  junchan: ["Terminals in every set", "純全帯幺九", "Junchan"],
  honitsu: ["Half flush", "混一色", "Honitsu"],
  chinitsu: ["Full flush", "清一色", "Chinitsu"],
  tenhou: ["Heavenly hand", "天和", "Tenhou"],
  chiihou: ["Earthly hand", "地和", "Chiihou"],
  kokushi: ["Thirteen orphans", "国士無双", "Kokushi musou"],
  kokushi13: ["Thirteen orphans, 13-sided wait", "国士無双十三面待ち", "Kokushi juusanmen"],
  suuankou: ["Four concealed triplets", "四暗刻", "Suuankou"],
  suuankouTanki: ["Four concealed triplets, pair wait", "四暗刻単騎", "Suuankou tanki"],
  daisangen: ["Big three dragons", "大三元", "Daisangen"],
  shousuushii: ["Little four winds", "小四喜", "Shousuushii"],
  daisuushii: ["Big four winds", "大四喜", "Daisuushii"],
  tsuuiisou: ["All honors", "字一色", "Tsuuiisou"],
  chinroutou: ["All terminals", "清老頭", "Chinroutou"],
  ryuuiisou: ["All green", "緑一色", "Ryuuiisou"],
  chuuren: ["Nine gates", "九蓮宝燈", "Chuuren poutou"],
  chuuren9: ["Nine gates, 9-sided wait", "純正九蓮宝燈", "Junsei chuuren poutou"],
  suukantsu: ["Four kans", "四槓子", "Suukantsu"],
};

const LIMITS: Record<Limit, Entry> = {
  mangan: ["Mangan", "満貫", "Mangan"], haneman: ["Haneman", "跳満", "Haneman"], baiman: ["Baiman", "倍満", "Baiman"],
  sanbaiman: ["Sanbaiman", "三倍満", "Sanbaiman"], yakuman: ["Yakuman", "役満", "Yakuman"],
};

const DORA = { dora: ["Dora", "ドラ", "Dora"], ura: ["Ura dora", "裏ドラ", "Ura dora"], red: ["Red fives", "赤ドラ", "Aka dora"] } as const;

export const ENDINGS = {
  ready: ["Tenpai", "聴牌", "Tenpai"], not: ["Noten", "不聴", "Noten"],
  double: ["Double ron", "ダブロン", "Daburon"], triple: ["Triple ron", "トリプルロン", "Toripuru ron"],
  draw: ["Exhaustive draw", "流局", "Ryuukyoku"], abort: ["Aborted hand", "途中流局", "Tochuu ryuukyoku"],
} as const;
export type EndingId = keyof typeof ENDINGS;

const MELDS: Record<MeldType, Entry> = {
  chi: ["Run", "チー", "Chi"], pon: ["Triplet", "ポン", "Pon"], openKan: ["Open quad", "明槓", "Minkan"], closedKan: ["Closed quad", "暗槓", "Ankan"],
};
const CHINESE_MELDS: Record<MeldType, Entry> = {
  chi: ["Chow", "吃", "Chi"], pon: ["Pong", "碰", "Peng"], openKan: ["Kong", "槓", "Gang"], closedKan: ["Closed kong", "暗槓", "An gang"],
};

/** For choosing between. */
export const RULESET_NAMES = RULESETS.map(([id, name]) => [id, t(name)] as const);

export const yakuName = (id: YakuId | YakumanId) => show(YAKU[id], "ja");
export const romaji = (id: YakuId | YakumanId): string => YAKU[id][2];
export const limitName = (id: Limit) => show(LIMITS[id], "ja");
export const doraName = (id: keyof typeof DORA) => show(DORA[id], "ja");
export const endingName = (id: EndingId) => show(ENDINGS[id], "ja");
export const meldName = (type: MeldType, rules: RulesetId) =>
  rules === "riichi" ? show(MELDS[type], "ja") : show(CHINESE_MELDS[type], LANGUAGES[rules]);

const LANGUAGES: Record<RulesetId, string> = {
  riichi: "ja", hongkong: "zh-Hant", singapore: "zh-Hans", taiwan: "zh-Hant", china: "zh-Hans", american: "en",
};

/** From sections headed [ruleset], with a line for each name. */
const REGIONAL = new Map<string, Entry>();
{
  let section = "";
  for (const line of regional.split(/\r?\n/)) {
    if (line.startsWith("[")) section = line.slice(1, -1);
    else if (line) {
      const [english, native, roman] = line.split("|") as [string, string, string];
      REGIONAL.set(`${section}/${english}`, [english, native, roman]);
    }
  }
}

/** Something a hand scored for under other rules. "Dragon pong ×2" is named as a dragon pong. */
export function lineName(rules: RulesetId, line: string): Name {
  const [, english = line, times = ""] = /^(.*?)( ×\d+)?$/.exec(line) ?? [];
  const entry = REGIONAL.get(`${rules}/${english}`);
  if (!entry) return { native: null, text: t(english) + times, lang: language };
  const name = show(entry, LANGUAGES[rules]);
  return name.text === null ? { ...name, native: name.native + times } : { ...name, text: name.text + times };
}
export const hasNames = (rules: RulesetId, line: string) => REGIONAL.has(`${rules}/${line}`);

const UNITS: Record<string, readonly [native: string, roman: string]> = {
  han: ["翻", "han"], fu: ["符", "fu"], faan: ["番", "faan"], tai: ["台", "tai"], points: ["分", "fen"],
};
const AMOUNTS: Record<string, (count: number) => string> = {
  han: (count) => t("{count} han", { count }), fu: (count) => t("{count} fu", { count }),
  faan: (count) => t("{count} faan", { count }), tai: (count) => t("{count} tai", { count }),
  points: (count) => t("{count} points", { count, one: "{count} point" }),
};
/** "2 han", or "2翻" when everything is native. */
export function amount(value: number, unit: string, rules: RulesetId = "riichi"): string {
  const words = rules === "american" ? undefined : UNITS[unit];
  if (words && look.names === "native") return `${value}${words[0]}`;
  if (words && look.names === "roman") return `${value} ${words[1]}`;
  return AMOUNTS[unit]?.(value) ?? `${value} ${unit}`;
}

/** East to North. Short enough for buttons, so never two languages at once. */
export const windName = (wind: number): string =>
  look.names === "native" ? "東南西北"[wind]! : t(["East", "South", "West", "North"][wind]!);

export const plainName = ({ native, text }: Name): string => [native, text].filter(Boolean).join(" ");
