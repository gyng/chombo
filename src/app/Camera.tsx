import { t } from "../i18n/i18n";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { areaOf, countTiles, liveArea, looseHand, steady, zonesFor } from "../scan/guide";
import type { Deal, Layout, Zone } from "../scan/guide";
import { centerOf } from "../scan/geometry";
import type { Quad } from "../scan/geometry";
import { tileName } from "../score/tiles";
import { find } from "../scan/reader";
import { chime, clack } from "../look/feel";
import { brackets, follow, knownOf, nameOf } from "./live";
import type { Followed } from "./live";
import m from "./scanning.module.css";
import type { Wind } from "../score/tiles";
import { tableZones } from "../scan/table";
import type { TableZone } from "../scan/table";
import { Button, Choice, FullScreen, Muted } from "../ui";
import s from "./app.module.css";
import { useLook, windName } from "../look/names";
import { artOf, TILE_COLORS } from "../look/tile-styles";

const LABELS = {
  dora: t("Dora"), ura: t("Ura dora"), hand: t("Hand"), winning: t("Win"), called: t("Called sets"), discards: t("Discards"), flowers: t("Flowers"),
};

/** What the outlines were for, and with a whole table, where the winner sat. */
export interface Shot {
  /** Nothing if the hand was somewhere else, so where each tile lay says nothing about it. */
  readonly layout: Layout | undefined;
  readonly seatWind: Wind;
}

const AUTO_KEY = "chombo.autoPhoto";
/** How long a full hand has to stay put before the photo takes itself, and one that something may be missing from. */
const HOLD = 1200, HOLD_LONGER = 3000;
/** Every so many looks, look at the whole picture instead of around the tiles that were found. */
const LOOK_AROUND = 5;

const rest = (time: number) => new Promise((done) => setTimeout(done, Math.max(180, time)));

/** Torch is in every Android browser, but not yet in the standard types. */
type Torch = MediaTrackConstraintSet & { torch?: boolean };

/** Above a row. Inside a larger outline, on the side its player's tiles reach last. */
function labelAt(zone: Zone | TableZone, row: number) {
  if (zone.height < row * 1.5) return { x: zone.x, y: zone.y - row * 0.14 };
  const nearest = "seat" in zone && zone.seat === 0;
  return { x: zone.x + row * 0.14, y: nearest ? zone.y + zone.height - row * 0.14 : zone.y + row * 0.4 };
}

interface CameraProps {
  readonly deal: Deal;
  readonly seatWind: Wind;
  readonly onPhoto: (photo: Blob, shot: Shot) => void;
  readonly onClose: () => void;
  /** Take the photo with the phone's own camera instead. */
  readonly onFallBack: () => void;
}

export const Camera = ({ deal, seatWind: start, onPhoto, onClose, onFallBack }: CameraProps) => {
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<ReturnType<typeof brackets> | null>(null);
  const [shot, setShot] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [layout, setLayout] = useState<Layout>("hand");
  const [seatWind, setSeatWind] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const [quads, setQuads] = useState<readonly Quad[] | null>(null);
  /** The same tiles followed over time, with what they were read as. */
  const [followed, setFollowed] = useState<readonly Followed[]>([]);
  const { tiles: style } = useLook();
  /** How often the picture has moved, which starts the wait for a photo again. */
  const [moves, setMoves] = useState(0);
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) !== "off");
  const track = useRef<MediaStreamTrack | null>(null);
  const [light, setLight] = useState<boolean | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let closed = false;
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      })
      .then((opened) => {
        stream = opened;
        // The screen may have been closed while the browser was asking for permission.
        if (closed) return opened.getTracks().forEach((track) => track.stop());
        if (video.current) video.current.srcObject = opened;
        track.current = opened.getVideoTracks()[0] ?? null;
        // The phone can take the camera away, for a call or when it locks. Closing it here does not count.
        track.current?.addEventListener("ended", () => setProblem(t("The camera stopped.")));
        const can = track.current?.getCapabilities?.() as { torch?: boolean } | undefined;
        if (can?.torch) setLight(false);
      })
      .catch((error: unknown) => {
        const refused = error instanceof DOMException && error.name === "NotAllowedError";
        setProblem(refused ? t("The browser is not allowed to use the camera.") : t("The camera could not be opened."));
      });
    return () => {
      closed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // Also runs when the phone is turned, because the picture changes shape.
  const measure = () => {
    const { videoWidth: width, videoHeight: height } = video.current!;
    if (width > 0) setSize({ width, height });
  };

  const taken = useRef(false);
  const capture = () => {
    if (taken.current) return;
    taken.current = true;
    // Hold the picture that was taken, with the click of a shutter.
    clack("key", 0.9);
    clack("tile", 0.5, 0.045);
    setShot(true);
    const canvas = document.createElement("canvas");
    canvas.width = video.current!.videoWidth;
    canvas.height = video.current!.videoHeight;
    canvas.getContext("2d")!.drawImage(video.current!, 0, 0);
    video.current!.pause();
    canvas.toBlob((photo) => {
      if (photo) onPhoto(photo, { layout: astray ? undefined : layout, seatWind });
      else { taken.current = false; setShot(false); setProblem(t("The photo could not be saved.")); }
    }, "image/jpeg", 0.95);
  };

  // Keep looking for tiles, one picture at a time, for as long as the camera is open.
  useEffect(() => {
    if (!size) return;
    let closed = false;
    const marks = brackets(overlay.current!, size.width, size.height, { urlOf: (name) => artOf(style, name), face: TILE_COLORS[style].face });
    drawing.current = marks;
    let followed: Followed[] = [], keys = 0;
    const look = async () => {
      let failures = 0, before: readonly Quad[] = [], looks = 0;
      while (!closed) {
        const began = performance.now();
        if (!document.hidden && video.current && video.current.readyState >= 2) {
          try {
            // A whole table has too many tiles to read them all in time.
            const area = layout === "table" ? areaOf(layout, size.width, size.height, deal) : liveArea(before, size.width, size.height, deal, looks++ % LOOK_AROUND === 0);
            const glimpses = await find(video.current, area, layout === "table" ? null : knownOf(followed));
            const found = glimpses.map(({ quad }) => quad);
            failures = 0;
            if (!closed && !taken.current) {
              followed = follow(followed, glimpses, area.tile, () => ++keys);
              const fresh = marks.show(followed);
              for (let i = 0; i < Math.min(5, fresh); i++) clack("tile", 0.28, i * 0.03);
              if (!steady(before, found, area.tile)) setMoves((count) => count + 1);
              before = found;
              setQuads(found);
              setFollowed(followed);
            }
          } catch (error) {
            // One bad picture is no reason to stop. The photo can be taken without the live view too.
            if (++failures < 5) { await rest(500); continue; }
            console.warn("No live view.", error);
            return;
          }
        }
        // Rest as long as it worked, so the phone stays cool.
        await rest(performance.now() - began);
      }
    };
    void look();
    return () => {
      closed = true;
      marks.stop();
      drawing.current = null;
      setQuads(null);
      setFollowed([]);
    };
  }, [size, layout, deal, style]);

  const count = quads && size && layout === "hand" ? countTiles(quads, size.width, size.height, deal) : null;
  const lined = count?.complete ?? false, noDora = lined && deal.dora && count?.tiles.dora === 0;
  // Not in the outlines, how the tiles lie together and what they are says as much.
  const loose = count && !lined ? looseHand(followed.map((one) => ({ quad: one.quad, tile: nameOf(one) })), deal) : null;
  const complete = lined || loose !== null;
  const hold = (lined && !noDora) || loose === "winning" ? HOLD : HOLD_LONGER;
  const holding = auto && complete;
  const reach = size && areaOf("hand", size.width, size.height, deal).region;
  const outside = reach !== null && !lined && (quads ?? []).some((quad) => { const [x, y] = centerOf(quad); return x < reach.x || y < reach.y || x > reach.x + reach.width || y > reach.y + reach.height; });
  /** The photo is better read as if there had been no outlines. */
  const astray = layout === "hand" && (loose !== null || outside);
  // Changes when a tile is added or taken away, which starts the wait again.
  const seen = !count ? "" : loose ? String(followed.length) : Object.values(count.tiles).join();
  const shoot = useRef(capture);
  useEffect(() => { shoot.current = capture; });
  // Said once each time the hand is all there, not at every tremble of the picture.
  useEffect(() => {
    if (!complete) return;
    drawing.current?.glint();
    chime([659, 880, 1319], 0.2);
  }, [complete]);
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => {
      navigator.vibrate?.(40);
      shoot.current();
    }, hold);
    return () => clearTimeout(timer);
  }, [holding, hold, seen, moves]);

  const zones = !size ? [] : layout === "table" ? tableZones(size.width, size.height) : zonesFor(size.width, size.height, deal);
  // Labels as tall as the hand outline allows, whatever the shape of the others.
  const text = zones.find((zone) => zone.name === "hand")?.height ?? 0;
  return (
    <FullScreen title={t("Scan hand")} onClose={onClose}>
      <div className={s.camera}>
      <div className={s.viewfinder}>
        <video ref={video} autoPlay playsInline muted onLoadedMetadata={measure} onResize={measure} />
        {size && (
          <svg className={m.zones} viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true" data-complete={lined} data-astray={loose !== null}>
            {zones.map((zone, index) => (
              <g key={index} data-lit={count !== null && zone.name in count.tiles && count.tiles[zone.name as keyof typeof count.tiles] > 0} data-empty={count !== null && zone.name in count.tiles && count.tiles[zone.name as keyof typeof count.tiles] === 0}>
                <rect x={zone.x} y={zone.y} width={zone.width} height={zone.height} rx={text * 0.08} />
                <text
                  key={count?.tiles[zone.name as keyof typeof count.tiles] ?? 0} className={count ? m.count : undefined}
                  {...labelAt(zone, text)}
                  fontSize={text * 0.36}
                >
                  {LABELS[zone.name]}
                  {count && count.tiles[zone.name as keyof typeof count.tiles] > 0 && ` ${count.tiles[zone.name as keyof typeof count.tiles]}`}
                </text>
              </g>
            ))}
          </svg>
        )}
        <canvas ref={overlay} className={m.brackets} data-followed={quads?.length ?? 0} data-named={followed.map((one) => nameOf(one)).filter((tile) => tile !== null).map(tileName).join(" ")} aria-hidden="true" />
        {shot && <div className={m.flash} />}
        {problem && (
          <div className={s.problem} role="alert">
            <p>{problem}</p>
            <Button look="primary" onClick={onFallBack}>{t("Use phone camera")}</Button>
          </div>
        )}
      </div>
      {!problem && (
        <div className={s.cameraOptions}>
          {/* A whole table is read as a riichi game. */}
          {deal.dora && (
            <Choice
              label={t("Photo of")}
              value={layout}
              onChange={setLayout}
              options={[["hand", t("Hand")], ["table", t("Whole table")]]}
            />
          )}
          {layout === "table" && (
            <Choice
              label={t("Winner’s seat")}
              value={String(seatWind)}
              onChange={(wind) => setSeatWind(Number(wind) as Wind)}
              options={[0, 1, 2, 3].map((wind) => [String(wind), windName(wind)] as const)}
            />
          )}
          <Muted className={s.guide} role="status">
            {layout === "table"
              ? t("Pick the winner’s seat. Stand behind them, with the dora in the middle and sets to each player’s right.")
              : complete && auto ? noDora ? t("Full hand. Add the dora indicator, or hold still.") : t("Full hand. Hold still.")
              : complete ? noDora ? count!.message : t("Full hand. Take the photo.")
              : quads && quads.length > 0 && !outside ? count!.message : t("Show the whole hand. The outlines help, but aren’t needed.")}
          </Muted>
        </div>
      )}
      <div className={s.shutter}>
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <button
          type="button" aria-label={t("Take photo")} disabled={size === null} data-holding={holding}
          style={{ "--hold": `${hold}ms` } as CSSProperties} onClick={capture}
        />
        <span className={s.cameraExtras}>
          {light !== null && (
            <Button
              look={light ? "primary" : "plain"} aria-pressed={light}
              onClick={() => {
                track.current?.applyConstraints({ advanced: [{ torch: !light } as Torch] })
                  .then(() => setLight(!light), () => setLight(null));
              }}
            >
              {t("Light")}
            </Button>
          )}
          {layout === "hand" && !problem && (
            <Button
              look={auto ? "primary" : "plain"} aria-pressed={auto}
              onClick={() => { localStorage.setItem(AUTO_KEY, auto ? "off" : "on"); setAuto(!auto); }}
            >
              {t("Auto")}
            </Button>
          )}
        </span>
      </div>
      </div>
    </FullScreen>
  );
};
