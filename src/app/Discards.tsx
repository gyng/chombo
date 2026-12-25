import { t } from "../i18n/i18n";
import type { ReactNode } from "react";
import type { Discard } from "../score/discard";
import { Button, Muted, Title } from "../ui";
import s from "./app.module.css";
import { spokenName, TileFace } from "../look/TileFace";

const tiles = (count: number) => t("{count} tiles", { count, one: "{count} tile" });

function describe({ steps, left, useful, noYaku }: Discard): string {
  if (steps > 0) return `${t("{count} steps from ready", { count: steps, one: "{count} step from ready" })}, ${t("{count} tiles help", { count: left, one: "{count} tile helps" })}`;
  if (useful.length === 0) return t("Ready, but every winning tile is gone");
  return noYaku ? t("Ready, but with no yaku it can’t win") : t("Ready, {left} can win", { left: tiles(left) });
}

interface DiscardsProps {
  readonly ranked: readonly Discard[];
  readonly scholar: boolean;
  readonly side: ReactNode;
  readonly onThrow: (index: number) => void;
}

/** Which tile to throw. Scholar mode lists every choice. */
export const Discards = ({ ranked, scholar, side, onThrow }: DiscardsProps) => (
  <section aria-label={t("What to discard")}>
    <Title side={side}>{t("What to discard")}</Title>
    {ranked.slice(0, scholar ? undefined : 3).map((discard) => (
      <div key={discard.tile.kind} className={s.discard}>
        <TileFace tile={discard.tile} />
        <div>
          <span>{spokenName(discard.tile)}{discard.dora > 0 && t(", dora")}</span>
          <Muted>{describe(discard)}</Muted>
          {discard.useful.length > 0 && (
            <div className={s.useful} role="img" aria-label={discard.useful.map(({ kind, left }) => t("{tile}, {left} left", { tile: spokenName({ kind, red: false }), left })).join("; ")}>
              {discard.useful.map(({ kind }) => <TileFace key={kind} tile={{ kind, red: false }} />)}
            </div>
          )}
        </div>
        <Button aria-label={t("Throw {tile}", { tile: spokenName(discard.tile) })} onClick={() => onThrow(discard.index)}>{t("Throw")}</Button>
      </div>
    ))}
    <Muted>
      {t("The fastest way to a ready hand, from the tiles entered here. It doesn’t weigh points beyond dora, or know which discards are safe. Add dora indicators for a better count.")}
    </Muted>
  </section>
);
