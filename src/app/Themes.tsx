import { t } from "../i18n/i18n";
import { useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { Cards, Sheet } from "../ui";
import { BASIC, changeTheme, chosenTheme, THEME_GROUPS, watchTheme } from "../ui/themes";
import type { Colors, ThemeOption } from "../ui/themes";
import { clack } from "../look/feel";
import s from "./themes.module.css";

export const useTheme = () => useSyncExternalStore(watchTheme, chosenTheme);

const look = ({ paper, ink, key, onKey }: Colors) => ({ "--paper": paper, "--ink": ink, "--key": key, "--on-key": onKey }) as CSSProperties;

/** The app in small: its title, a hand and the main button. */
const Page = ({ id, colors }: { readonly id: string; readonly colors: Colors }) => (
  <span className={s.page} data-page={id} style={look(colors)}>
    <i className={s.line} />
    <span className={s.hand}><i /><i /><i /><i /></span>
    <i className={s.key} />
  </span>
);

/** Half as it is by day, half by night, for those that follow the phone. */
const Both = ({ id, day, night }: { readonly id: string; readonly day: Colors; readonly night: Colors }) => (
  <span className={s.both}><Page id={id} colors={day} /><Page id={id} colors={night} /></span>
);
const cardOf = ({ id, name, colors, night }: ThemeOption) =>
  [id, name, night ? <Both key={id} id={id} day={colors} night={night} /> : <Page key={id} id={id} colors={colors} />] as const;

const SYSTEM = cardOf({ id: "system", name: t("System"), colors: BASIC.light.colors, night: BASIC.dark.colors });

export const Themes = ({ onClose }: { readonly onClose: () => void }) => (
  <Sheet title={t("Themes")} onClose={onClose}>
    <Cards
      label={t("Theme")}
      value={useTheme()}
      onChange={(id) => {
        // Where the card that was just picked is, whether by finger or by key.
        const box = document.activeElement?.getBoundingClientRect();
        clack("key", 0.4);
        changeTheme(id, box && box.left + box.width / 2, box && box.top + box.height / 2);
      }}
      groups={[
        [t("Basic"), [SYSTEM, cardOf(BASIC.light), cardOf(BASIC.dark)]],
        ...THEME_GROUPS.map(([group, themes]) => [group, themes.map(cardOf)] as const),
      ]}
    />
  </Sheet>
);
