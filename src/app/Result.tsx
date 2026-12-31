import { t } from "../i18n/i18n";
import { workingsOf } from "../score/points";
import type { Share } from "../score/points";
import type { Score, Situation } from "../score/types";
import type { ReactNode } from "react";
import type { Outcome } from "../rulesets";
import { Muted, Title } from "../ui";
import s from "./app.module.css";
import { amount, doraName, limitName, lineName, plainName, useLook, yakuName } from "../look/names";
import { Named, YakuNamed } from "../look/Named";
import type { RulesetId } from "../rulesets";
import { formatPoints, fuName, fuWhy, paymentLines, WAITS, YAKU } from "../look/words";

export type Mode = "assistant" | "scholar";

/** As much as the answer needs, whether the tiles are known or not. */
export type Worthy = Pick<Score, "yakuman" | "han" | "fu" | "limit" | "payment" | "total">;

function headline({ yakuman, han, fu, limit }: Worthy): string {
  const times = yakuman.reduce((sum, entry) => sum + entry.times, 0);
  const yaku = plainName(limitName("yakuman"));
  if (times > 0) return times === 1 ? yaku : `${times}× ${yaku}`;
  // From 5 han nobody counts the fu.
  if (limit && fu === 0) return plainName(limitName(limit));
  return `${limit ? `${plainName(limitName(limit))}, ` : ""}${amount(han, "han")} ${amount(fu, "fu")}`;
}

/** The answer: who pays what. */
export const Answer = ({ result, missing }: { result: { ok: true; score: Worthy } | { ok: false; message: string } | null; missing: string }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  if (result === null) return <Muted>{missing}</Muted>;
  if (!result.ok) return <p>{t(result.message)}</p>;
  const { score } = result;
  return (
    <>
      <dl className={s.payments}>
        {paymentLines(score.payment).map(([who, amount]) => (
          <div key={who}>
            <dt className={s.mute}>{who}</dt>
            <dd key={amount}>{amount}</dd>
          </div>
        ))}
      </dl>
      <p className={s.summary}>
        <span>{headline(score)}</span>
        {/* Only worth saying when it isn’t the number already shown. */}
        {!(score.payment.type === "ron" && score.payment.discarder === score.total) && (
          <span className={s.mute}>{t("Winner gets {points}", { points: formatPoints(score.total) })}</span>
        )}
      </p>
    </>
  );
};

const SHARES: Record<Share["who"], string> = { discarder: t("Discarder pays"), everyone: t("Everyone pays"), dealer: t("Dealer pays"), others: t("Others pay") };

/** What the hand scored: every yaku, every fu, and the sum that makes them points. Scholar mode adds the reasons. */
export const Breakdown = ({ score, situation, mode, side }: { score: Score; situation: Situation; mode: Mode; side: ReactNode }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const { dora, han, fu, fuItems, limit } = score;
  const scholar = mode === "scholar", isYakuman = score.yakuman.length > 0;
  const doraLines = (
    [
      ["dora", dora.dora],
      ["ura", dora.ura],
      ["red", dora.red],
    ] as const
  ).filter(([, han]) => han > 0 && !isYakuman);
  const { raw, base, shares, sticks } = workingsOf(score, situation), sum = fuItems.reduce((all, item) => all + item.fu, 0);
  const sumLine = (name: ReactNode, value: ReactNode, why: string | null = null) => (
    <li className={s.line}><div><div>{name}</div>{why && <Muted>{why}</Muted>}</div><span>{value}</span></li>
  );

  return (
    <section aria-label={t("Breakdown")}>
      <Title side={side}>{t("Yaku")}</Title>
      <ul>
        {[...score.yakuman, ...score.yaku].map((entry) => (
          <li key={entry.id} className={s.line}>
            <div>
              <div>{scholar ? <YakuNamed id={entry.id} /> : <Named name={yakuName(entry.id)} />}</div>
              {scholar && <Muted>{YAKU[entry.id][1]}</Muted>}
            </div>
            <span>{"han" in entry ? amount(entry.han, "han") : entry.times === 1 ? plainName(limitName("yakuman")) : `${entry.times}×`}</span>
          </li>
        ))}
        {doraLines.map(([name, han]) => (
          <li key={name} className={s.line}>
            <span><Named name={doraName(name)} /></span>
            <span>{amount(han, "han")}</span>
          </li>
        ))}
        {!isYakuman && <li className={`${s.line} ${s.sum}`}><span>{t("Total")}</span><span>{amount(han, "han")}</span></li>}
      </ul>
      {fuItems.length > 0 && (
        <div data-fu>
          <Title>{t("Fu")}</Title>
          <ul>
            {fuItems.map((item, index) => {
              const why = scholar ? fuWhy(item) : null;
              return (
                <li key={index} className={s.line}>
                  <div><div>{fuName(item, score.reading.wait)}</div>{why && <Muted>{why}</Muted>}</div>
                  <span>{item.fu}</span>
                </li>
              );
            })}
            <li className={`${s.line} ${s.sum}`}>
              <span>
                {fu === 25 ? t("Not rounded") : sum === fu ? t("Total") : t("{sum}, rounded up to the next 10", { sum })}
              </span>
              <span>{amount(fu, "fu")}</span>
            </li>
          </ul>
          {scholar && score.reading.shape === "standard" && !fuItems.some((i) => i.reason === "wait") && (
            <Muted>{t("{wait} adds no fu.", { wait: WAITS[score.reading.wait] })}</Muted>
          )}
        </div>
      )}
      <div data-points>
        <Title>{t("Points")}</Title>
        <ul>
          {raw !== null && sumLine(t("Base points"), <>{fu} × 2<sup>2 + {han}</sup> = {formatPoints(raw)}</>, scholar ? t("Fu, doubled once for each han and twice more") : null)}
          {limit && sumLine(plainName(limitName(limit)), formatPoints(base), !scholar ? null : isYakuman ? t("A yakuman has a fixed value, so han and fu don’t count") : raw === null ? t("From 5 han, only the han count") : t("Never more than this below 6 han"))}
          {shares.map(({ who, times, exact, rounded, honba }) => (
            <li key={who} className={s.line}>
              <div>
                <div>{SHARES[who]}</div>
                <Muted>
                  {formatPoints(base)} × {times} = {formatPoints(exact)}
                  {rounded !== exact && <>, {t("rounded up to {points}", { points: formatPoints(rounded) })}</>}
                  {honba > 0 && <> + {formatPoints(honba)} {t("honba")}</>}
                </Muted>
              </div>
              <span>{formatPoints(rounded + honba)}</span>
            </li>
          ))}
          {sticks > 0 && sumLine(t("Riichi sticks"), `+${formatPoints(sticks)}`)}
          <li className={`${s.line} ${s.sum}`}><span>{t("Winner gets")}</span><span>{formatPoints(score.total)}</span></li>
        </ul>
        {scholar && shares.some(({ rounded, exact }) => rounded !== exact) && <Muted>{t("Each payment is rounded up to the next 100.")}</Muted>}
      </div>
    </section>
  );
};

/** The answer under any other ruleset. */
export const OutcomeAnswer = ({ outcome, rules, missing }: { outcome: Outcome | null; rules: RulesetId; missing: string }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  if (outcome === null) return <Muted>{missing}</Muted>;
  if (!outcome.ok) return <p>{t(outcome.message)}</p>;
  const { pays, total, unit, capped, collected } = outcome;
  return (
    <>
      <dl className={s.payments}>
        {pays.map(([who, amount]) => (
          <div key={who}>
            <dt className={s.mute}>{t(who)}</dt>
            <dd key={amount}>{formatPoints(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className={s.summary}>
        <span>{amount(total, unit, rules)}{capped && t(", over the limit")}</span>
        {!(pays.length === 1 && pays[0]![1] === collected) && (
          <span className={s.mute}>{t("Winner gets {points}", { points: formatPoints(collected) })}</span>
        )}
      </p>
    </>
  );
};

export const OutcomeBreakdown = ({ outcome, rules, mode, side }: { outcome: Extract<Outcome, { ok: true }>; rules: RulesetId; mode: Mode; side: ReactNode }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  return (
  <section aria-label={t("Breakdown")}>
    <Title side={side}>{t("What it scored")}</Title>
    <ul>
      {outcome.lines.map(({ name, why, value }) => (
        <li key={name} className={s.line}>
          <div>
            <p><Named name={lineName(rules, name)} /></p>
            {mode === "scholar" && <Muted>{t(why)}</Muted>}
          </div>
          <span>{amount(value, outcome.unit, rules)}</span>
        </li>
      ))}
    </ul>
    {outcome.lines.length === 0 && <Muted>{t("A plain hand, worth nothing extra.")}</Muted>}
  </section>
  );
};
