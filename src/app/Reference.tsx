import { t } from "../i18n/i18n";
import { useState } from "react";
import { basePoints, canBe, groupFu, payments } from "../score/points";
import { TENHOU } from "../score/types";
import type { Situation } from "../score/types";
import { Choice, Grid, Muted, Sheet, Title } from "../ui";
import s from "./app.module.css";
import { Guide } from "./Guide";
import { RIICHI_GUIDE } from "./guide-hands";
import { Named, YakuNamed } from "../look/Named";
import { amount, limitName, plainName, useLook } from "../look/names";
import { formatPoints } from "../look/words";

const TABS = [["yaku", t("Yaku")], ["hands", t("Hands")], ["points", t("Points")], ["fu", t("Fu")]] as const;

const YakuTable = () => (
  <>
  <Muted>{t("Han for a closed hand (menzen: nothing called) and an open one.")}</Muted>
  <Grid
    label={t("Yaku")} columns={["", t("If closed"), t("If open")]}
    rows={RIICHI_GUIDE.flatMap(([, entries]) => entries).map(({ id, closed, open }) => [
      <YakuNamed key={id} id={id} />,
      // A yakuman is one whether or not anything is called, if it can be made that way at all.
      ...(closed === undefined ? [plainName(limitName("yakuman")), ""] : [closed, open ?? "–"]),
    ])}
  />
  </>
);

const FU = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
const HAN = [1, 2, 3, 4];

const PointsTable = () => {
  const [seat, setSeat] = useState<"dealer" | "other">("other");
  const [win, setWin] = useState<Situation["win"]>("ron");
  const paid = (han: number, fu: number) => {
    const { base } = basePoints(han, fu, TENHOU);
    const { payment } = payments(base, { win, seatWind: seat === "dealer" ? 0 : 1, roundWind: 0 } as Situation);
    if (payment.type === "ron") return formatPoints(payment.discarder);
    if (payment.type === "dealerTsumo") return <>{formatPoints(payment.each)}<br />{t("each")}</>;
    return <>{formatPoints(payment.others)}<br />{formatPoints(payment.dealer)}</>;
  };
  const limits = [["5", 5], ["6–7", 6], ["8–10", 8], ["11–12", 11], ["13+", 13]] as const;
  return (
    <>
      <div className={s.lookUp}>
        <Choice label={t("Winner")} value={seat} onChange={setSeat} options={[["other", t("Non-dealer")], ["dealer", t("Dealer")]]} />
        <Choice label={t("Win")} value={win} onChange={setWin} options={[["ron", t("Ron")], ["tsumo", t("Tsumo")]]} />
      </div>
      {win === "tsumo" && seat === "other" && <Muted>{t("The top number is from each non-dealer, the one below from the dealer.")}</Muted>}
      <Grid
        label={t("Points by han and fu")} columns={["", ...HAN.map((han) => amount(han, "han"))]}
        rows={FU.map((fu) => [amount(fu, "fu"), ...HAN.map((han) => (canBe(han, fu, win) ? paid(han, fu) : "–"))])}
      />
      <Title>{t("From 5 han, fu no longer matters")}</Title>
      <Grid
        label={t("Points for limit hands")} columns={["", t("Limit"), t("Points")]}
        rows={limits.map(([label, han]) => [`${label} ${plainHan()}`, <Named key={label} name={limitName(basePoints(han, 30, TENHOU).limit!)} />, paid(han, 30)])}
      />
    </>
  );
};
/** The word for han by itself. */
const plainHan = () => amount(1, "han").replace(/^1\s*/, "");

const NORTH = { win: "ron", seatWind: 0, roundWind: 0 } as Situation;
const FuTable = () => {
  const set = (type: "triplet" | "kan", open: boolean, kind: number) => groupFu({ type, kind, open } as Parameters<typeof groupFu>[0], NORTH, TENHOU);
  // A 2 of man, then a 1.
  const row = (type: "triplet" | "kan", open: boolean) => [type === "triplet" ? (open ? t("Called triplet") : t("Closed triplet")) : open ? t("Called quad") : t("Closed quad"), set(type, open, 1), set(type, open, 0)];
  return (
    <>
      <Muted>{t("Add these up, then round up to the next 10.")}</Muted>
      <Grid
        label={t("Fu for the hand")} columns={["", amount(1, "fu").replace(/^1\s*/, "")]}
        rows={[
          [t("Every hand"), 20],
          [t("Closed hand won by ron"), "+10"],
          [t("Tsumo, except with pinfu"), "+2"],
          [t("Waiting on one tile: edge, middle or pair"), "+2"],
          [t("Pair of dragons, your wind or the round’s"), "+2"],
          [t("Pair of a wind that is both"), `+${TENHOU.doubleWindPairFu}`],
        ]}
      />
      <Title>{t("Triplets and quads")}</Title>
      <Grid label={t("Fu for sets")} columns={["", t("2 to 8"), t("1, 9, honors")]} rows={[row("triplet", true), row("triplet", false), row("kan", true), row("kan", false)]} />
      <Muted>{t("Runs add nothing. A triplet finished by ron counts as called.")}</Muted>
      <Title>{t("Always the same")}</Title>
      <Grid label={t("Fixed fu")} columns={["", ""]} rows={[[t("Seven pairs"), 25], [t("Tsumo with pinfu"), 20], [t("Called hand with nothing to add, by ron"), 30]]} />
    </>
  );
};

/** What riichi players look up: the yaku, what they are worth, and how fu are counted. */
export type ReferenceTab = (typeof TABS)[number][0];
export const Reference = ({ first, onClose }: { readonly first: ReferenceTab; readonly onClose: () => void }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const [tab, setTab] = useState(first);
  return (
    <Sheet title={t("Reference")} onClose={onClose}>
      <div className={s.reference}>
        <Choice fill label={t("Show")} value={tab} onChange={setTab} options={TABS} />
        {tab === "yaku" ? <YakuTable /> : tab === "hands" ? <Guide /> : tab === "points" ? <PointsTable /> : <FuTable />}
      </div>
    </Sheet>
  );
};
