import { t } from "../i18n/i18n";
import { useEffect, useRef, useState } from "react";
import type { ComponentProps, CSSProperties, PointerEvent } from "react";
import type { Voice } from "../sound/sound";
import { sound, unlockSound } from "../sound/sound";
import { ACCENTS, COLORS, ENERGIES, LOOKS, MOVES, openDragon } from "../dragon/dragon";
import type { Dragon, DragonStyle, News } from "../dragon/dragon";
import d from "../dragon/dragon.module.css";
import { Button, Dark, IconAction, Menu, Pick, Row, Tab, Title } from "../ui";
import type { MenuEntry } from "../ui";
import { rock, Wordmark } from "../ui/Wordmark";
import { clack } from "../look/feel";
import { changeLook, currentLook, TITLES, useLook } from "../look/names";
import { Mute } from "../sound/Mute";
import s from "./home.module.css";

/** What most people came for. */
export interface HomeStart {
  readonly label: string;
  readonly onSelect: () => void;
  /** Gives it a companion, for going straight to the camera. */
  readonly onCamera?: (() => void) | undefined;
  /** Mahjong against the computer, and whether a game is waiting to go on. */
  readonly onPlay: () => void;
  readonly playing: boolean;
}
export type HomeTab = { readonly label: string; readonly icon: ComponentProps<typeof Tab>["icon"] } & (
  | { readonly onSelect: () => void }
  /** Asks which first. */
  | { readonly choices: readonly MenuEntry[] }
);

interface HomeProps {
  readonly start: HomeStart;
  readonly tabs: readonly HomeTab[];
  readonly dragon: DragonStyle;
  readonly onDragon: (style: DragonStyle) => void;
  readonly voice: Voice;
  /** The dragon's options are open, in place of the menu, so it can be seen. */
  readonly taming: boolean;
  readonly onTaming: (open: boolean) => void;
  /** Something is open on top, so there is no need to draw. */
  readonly covered: boolean;
}

/** What each piece of news sounds and feels like. */
function react(news: News, home: HTMLElement, voice: Voice) {
  const title = home.querySelector("h1");
  const shake = (force: number) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const steps = Array.from({ length: 7 }, (_, i) => {
      const left = force * 7 * (1 - i / 7);
      return { translate: `${(Math.random() * 2 - 1) * left}px ${(Math.random() * 2 - 1) * left}px` };
    });
    for (const part of home.querySelectorAll("[data-shakes]")) part.animate([...steps, { translate: "0 0" }], 380);
  };
  switch (news[0]) {
    case "tile": return clack("tile", 0.6);
    case "purr": return clack("key", 0.12);
    case "held":
      home.dataset["held"] = "true";
      return clack("tile", 0.6);
    case "bite":
      // Often, so quieter than when it is fed.
      home.dataset["bites"] = String(Number(home.dataset["bites"] ?? 0) + 1);
      clack("tile", 0.3);
      return rock(title, 0.12);
    case "gulp":
      home.dataset["fed"] = String(Number(home.dataset["fed"] ?? 0) + 1);
      clack("table", 0.7);
      rock(title, 0.25);
      return shake(0.2);
    case "startle":
      clack("table", 0.5);
      return shake(0.4);
    case "rattle":
      for (let i = 0; i < news[1]; i++) clack("tile", 0.4, i * 0.04);
      return shake(0.15);
    case "burn":
      home.dataset["burnt"] = String(Number(home.dataset["burnt"] ?? 0) + news[1]);
      // Crackling.
      for (let i = 0; i < 6; i++) clack("key", 0.1 + Math.random() * 0.2, i * 0.13 + Math.random() * 0.1);
      return rock(title, 0.15);
    case "roar":
      void sound(voice, "roar", 0.3 + news[1] * 0.5);
      if (news[1] > 0.6) void sound(voice, "fire", 0.4);
      navigator.vibrate?.([20, 30, 40 + 60 * news[1]]);
      rock(title, 0.5 + news[1] * 0.6);
      return shake(0.4 + news[1] * 0.6);
  }
}

export const Home = ({ start, tabs, dragon, onDragon, voice, taming, onTaming, covered }: HomeProps) => {
  const look = useLook();
  const home = useRef<HTMLElement>(null), behind = useRef<HTMLDivElement>(null), front = useRef<HTMLDivElement>(null);
  const live = useRef<Dragon | null>(null);
  const [state, setState] = useState<"coming" | "shown" | "broken">("coming");
  // For the dragon, which reports from outside React.
  const latest = useRef({ dragon, onDragon, voice });
  useEffect(() => { latest.current = { dragon, onDragon, voice }; });

  useEffect(() => {
    const page = home.current!;
    const opened = openDragon({ behind: behind.current!, front: front.current! }, { ...latest.current.dragon, tiles: currentLook().tiles }, (...news) => {
      if (news[0] === "shown" || news[0] === "broken") setState(news[0]);
      else if (news[0] === "pace") page.dataset["pace"] = `${news[1]} ${news[2]}`;
      else if (news[0] === "grown") latest.current.onDragon({ ...latest.current.dragon, seed: news[1] });
      else react(news, page, latest.current.voice);
    });
    live.current = opened;
    let level: { beta: number; gamma: number } | null = null;
    const tilted = ({ beta, gamma }: DeviceOrientationEvent) => {
      if (beta === null || gamma === null) return;
      // However the phone is held now is straight ahead.
      level ??= { beta, gamma };
      opened.touch("tilt", gamma - level.gamma, beta - level.beta);
    };
    addEventListener("deviceorientation", tilted);
    // The bar around the page matches the night while it shows.
    const bar = Object.assign(document.createElement("meta"), { name: "theme-color", content: "#05070c" });
    document.head.prepend(bar);
    return () => {
      removeEventListener("deviceorientation", tilted);
      bar.remove();
      opened.close();
      live.current = null;
    };
  }, []);
  useEffect(() => live.current?.set({ ...dragon, tiles: look.tiles, paused: covered }), [dragon, look.tiles, covered]);

  const place = (event: PointerEvent): [number, number, number] => {
    const { left, top, width, height } = home.current!.getBoundingClientRect();
    return [(event.clientX - left) / width, (event.clientY - top) / height, event.timeStamp];
  };
  // Lists open outside the page, but their events still arrive here.
  const onControl = (event: PointerEvent) => !event.currentTarget.contains(event.target as Element) || (event.target as Element).closest("button, h1, section") !== null;

  return (
    <Dark>
      <main
        ref={home} className={s.home} data-dragon={state} data-taming={taming} data-look={dragon.look} data-pixels={dragon.look === "sprite" || dragon.look === "crt"}
        style={{ "--accent": ACCENTS[dragon.colors][0], "--on-accent": ACCENTS[dragon.colors][1] } as CSSProperties}
        onPointerDown={(event) => {
          if (onControl(event)) return live.current?.move("pulse");
          unlockSound();
          live.current?.touch("down", ...place(event));
        }}
        onPointerMove={(event) => {
          const at = place(event);
          live.current?.touch("point", at[0], at[1]);
          if (event.buttons > 0) live.current?.touch("drag", ...at);
        }}
        onPointerUp={(event) => { delete event.currentTarget.dataset["held"]; live.current?.touch("up", event.timeStamp); }}
        onPointerCancel={(event) => { delete event.currentTarget.dataset["held"]; live.current?.touch("cancel"); }}
        onPointerLeave={() => live.current?.touch("cancel")}
      >
        <div ref={behind} className={d.behind} data-still={state === "broken"} data-shakes />
        <div className={s.waking} data-waking aria-hidden="true">
          <span>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</span>
          {t("Waking the dragon")}
        </div>
        <Mute className={s.mute} />
        <div ref={front} className={d.front} data-shakes />
        <div className={s.title}>
          <Wordmark
            big shape={look.title}
            onPress={() => {
              live.current?.move("strike");
              const next = (TITLES.findIndex(([id]) => id === look.title) + 1) % TITLES.length;
              changeLook({ title: TITLES[next]![0] });
            }}
          />
          <p className={s.subtitle}>{t("MAHJONG TOOLKIT")}</p>
        </div>
        {taming ? (
          <section className={s.taming} aria-label={t("Dragon")}>
            <Title side={<Button look="primary" onClick={() => onTaming(false)}>{t("Done")}</Button>}>{t("Dragon")}</Title>
            <Row label={t("Look")}><Pick label={t("Look")} value={dragon.look} options={LOOKS} onChange={(next) => onDragon({ ...dragon, look: next })} /></Row>
            <Row label={t("Colors")}><Pick label={t("Colors")} value={dragon.colors} options={COLORS} onChange={(colors) => onDragon({ ...dragon, colors })} /></Row>
            <Row label={t("Mood")}><Pick label={t("Mood")} value={dragon.energy} options={ENERGIES} onChange={(energy) => onDragon({ ...dragon, energy })} /></Row>
            <div className={s.moves} role="group" aria-label={t("Tell it to")}>
              {MOVES.map(([move, label]) => (
                <Button key={move} disabled={state !== "shown"} onClick={() => { unlockSound(); live.current?.move(move); }}>{label}</Button>
              ))}
            </div>
          </section>
        ) : <nav className={s.menu} aria-label={t("Home")}>
          <span className={s.start} data-shakes>
            <Button big look="primary" className={s.main} onClick={start.onSelect}>{start.label}</Button>
            {start.onCamera && <IconAction icon="camera" aria-label={t("Scan with the camera")} className={s.main} data-look="primary" onClick={start.onCamera} />}
          </span>
          <Button big className={s.play} onClick={start.onPlay}>{start.playing ? t("Back to your mahjong game") : t("Play mahjong")}</Button>
          <span className={s.tabs}>
            {tabs.map((tab) => "choices" in tab
              ? <Menu key={tab.label} items={tab.choices}><Tab icon={tab.icon}>{tab.label}</Tab></Menu>
              : <Tab key={tab.label} icon={tab.icon} onClick={tab.onSelect}>{tab.label}</Tab>)}
          </span>
        </nav>}
      </main>
    </Dark>
  );
};
