import { t } from "../i18n/i18n";
import { useSyncExternalStore } from "react";
import { isMuted, setMuted, watchMuted } from "./sound";
import { IconAction } from "../ui";

/** Silences everything at once: voices, effects, clicks and the timer. On every screen that makes a noise. */
export const Mute = ({ className }: { readonly className?: string | undefined }) => {
  const muted = useSyncExternalStore(watchMuted, isMuted);
  return (
    <IconAction
      icon={muted ? "muted" : "sound"} aria-label={t("Mute")} aria-pressed={muted} className={className ?? ""}
      // A win screen would take the tap as a skip.
      onClick={(event) => { event.stopPropagation(); setMuted(!muted); }}
    />
  );
};
