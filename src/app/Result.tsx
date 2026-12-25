import { t } from "../i18n/i18n";
import type { Score } from "../score/types";
import type { ReactNode } from "react";
import type { Outcome } from "../rulesets";
import { Muted, Title } from "../ui";
import s from "./app.module.css";
import { amount, doraName, limitName, lineName, plainName, useLook, yakuName } from "../look/names";
import { Named, YakuNamed } from "../look/Named";
import type { RulesetId } from "../rulesets";
import { formatPoints, fuName, paymentLines, WAITS, YAKU } from "../look/words";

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

/** What the hand scored, with the reasons in Scholar mode. */
export const Breakdown = ({ score, mode, side }: { score: Score; mode: Mode; side: ReactNode }) => {
  "use no memo"; // The names depend on a setting the compiler cannot see.
  useLook();
  const { dora } = score;
  const scholar = mode === "scholar";
  const doraLines = (
    [
      ["dora", dora.dora],
      ["ura", dora.ura],
      ["red", dora.red],
    ] as const
  ).filter(([, han]) => han > 0 && score.yakuman.length === 0);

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
      </ul>
      {scholar && score.fuItems.length > 0 && (
        <>
          <Title>{t("Fu")}</Title>
          <ul>
            {score.fuItems.map((item, index) => (
              <li key={index} className={s.line}>
                <span>{fuName(item, score.reading.wait)}</span>
                <span>{item.fu}</span>
              </li>
            ))}
            <li className={s.line}>
              <span className={s.mute}>
                {score.fu === 25 ? t("Not rounded") : t("Rounded up to the next 10")}
              </span>
              <span>{amount(score.fu, "fu")}</span>
            </li>
          </ul>
          {score.reading.shape === "standard" && !score.fuItems.some((i) => i.reason === "wait") && (
            <Muted>{t("{wait} adds no fu.", { wait: WAITS[score.reading.wait] })}</Muted>
          )}
        </>
      )}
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
