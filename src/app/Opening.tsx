import type { CSSProperties } from "react";
import { t } from "../i18n/i18n";
import s from "./opening.module.css";

const TILES = 14;
/** Over the table until it is set: a hand of tiles stands up one by one. In the main app, so it is there at once. */
export const Opening = ({ part, done = false }: { readonly part: number; readonly done?: boolean }) => (
  <div className={s.opening} data-done={done} role="progressbar" aria-label={t("Setting the table")} aria-valuenow={Math.round(part * 100)} aria-hidden={done}>
    <span className={s.row}>{Array.from({ length: TILES }, (_, i) => <i key={i} data-up={i < part * TILES} style={{ "--i": i } as CSSProperties} />)}</span>
    <span>{t("Setting the table")}</span>
  </div>
);
