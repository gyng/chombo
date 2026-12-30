import { t } from "../i18n/i18n";
import { useLayoutEffect, useRef } from "react";
import type { CSSProperties, RefObject } from "react";
import type { Level } from "../scan/arrange";
import type { Quad } from "../scan/geometry";
import type { FoundTile } from "../scan/recognize";
import type { Seen } from "../scan/scan";
import { tileName } from "../score/tiles";
import { useLook } from "../look/names";
import { artOf, TILE_COLORS } from "../look/tile-styles";
import { Button, Muted } from "../ui";
import s from "./app.module.css";
import { SURE } from "./checks";
import { outlineOf, UNDER } from "./outline";
import m from "./scanning.module.css";

/** What became of a tile in the photo. */
export type Outcome = "used" | "unsure" | "unused";

export type Photo =
  | { readonly url: string; readonly state: "reading" | "failed"; readonly table?: boolean; readonly seen?: Seen }
  | {
      readonly url: string;
      readonly state: "done";
      readonly width: number;
      readonly height: number;
      readonly found: readonly FoundTile[];
      /** Turns the photo so the hand runs across. */
      readonly level: Level;
      readonly message: string;
      /** Most tiles on a table are discards, not tiles left out of the hand. */
      readonly table: boolean;
    };

interface PhotoButtonProps {
  readonly children: string;
  /** Opens the camera on a phone, instead of the photo library. */
  readonly camera?: boolean;
  readonly primary?: boolean;
  readonly label?: string;
  readonly disabled: boolean;
  /** Choosing has begun. */
  readonly onStart?: (() => void) | undefined;
  /** Do this instead of asking for a file straight away. */
  readonly onOpen?: (() => void) | undefined;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly onPhoto: (file: File) => void;
}

export const PhotoButton = ({
  children, camera, primary, label, disabled, onStart, onOpen, inputRef, onPhoto,
}: PhotoButtonProps) => {
  const own = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  return (
    <>
      <Button look={primary ? "primary" : "plain"} aria-label={label} disabled={disabled} onClick={() => { onStart?.(); if (onOpen) onOpen(); else input.current?.click(); }}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-photo={label ?? children}
        {...(camera && { capture: "environment" as const })}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Clearing it lets the same photo be chosen again.
          event.target.value = "";
          if (file) onPhoto(file);
        }}
      />
    </>
  );
};

const message = (photo: Photo): string => {
  if (photo.state === "reading") return t("Reading tiles…");
  if (photo.state !== "done") return t("The photo could not be read. Try again, or tap the tiles in.");
  return photo.message;
};

interface Framed {
  readonly width: number;
  readonly height: number;
  readonly found: readonly { readonly quad: Quad }[];
  readonly table: boolean;
}

/** The part of the photo with the tiles in it, so they are big enough to compare. */
export function viewOf({ width, height, found, table }: Framed) {
  const whole = { x: 0, y: 0, width, height };
  if (table || found.length === 0) return whole;
  const xs = found.flatMap(({ quad }) => quad.map(([x]) => x)), ys = found.flatMap(({ quad }) => quad.map(([, y]) => y));
  const [first] = found;
  const edge = Math.max(...first!.quad.map(([, y]) => y)) - Math.min(...first!.quad.map(([, y]) => y));
  const x = Math.max(0, Math.min(...xs) - edge * 0.5), y = Math.max(0, Math.min(...ys) - edge * 0.5);
  return { x, y, width: Math.min(width, Math.max(...xs) + edge * 0.5) - x, height: Math.min(height, Math.max(...ys) + edge * 0.5) - y };
}

/** How wide the frame is for its height. It never changes, so nothing below it moves when the tiles are found. */
const FRAME = 12 / 5, TABLE_FRAME = 1;

/** Show more of the photo around the tiles, until it fills the frame. */
export function fill(view: ReturnType<typeof viewOf>, { width, height }: { readonly width: number; readonly height: number }, frame: number) {
  const w = Math.min(width, Math.max(view.width, view.height * frame)), h = Math.min(height, Math.max(view.height, view.width / frame));
  const fit = (start: number, from: number, to: number, whole: number) => Math.max(0, Math.min(whole - to, start - (to - from) / 2));
  return { x: fit(view.x, view.width, w, width), y: fit(view.y, view.height, h, height), width: w, height: h };
}

/** The tile's two directions in the photo and its size, the same way round as the hand. */
export function lyingOf(quad: Quad, level: Level) {
  const from = (corner: number) => {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => quad[(corner + i) % 4]!) as unknown as Quad;
    const across = [(b[0] - a[0] + c[0] - d[0]) / 2, (b[1] - a[1] + c[1] - d[1]) / 2] as const;
    const down = [(d[0] - a[0] + c[0] - b[0]) / 2, (d[1] - a[1] + c[1] - b[1]) / 2] as const;
    const [start, end] = [level(a), level(b)];
    return { across, down, w: Math.hypot(...across), h: Math.hypot(...down), rightwards: (end[0] - start[0]) / Math.hypot(end[0] - start[0], end[1] - start[1]) };
  };
  // From a low angle the long side is not always longer, so go by which way the row runs.
  return [0, 1, 2, 3].map(from).reduce((best, one) => (one.rightwards > best.rightwards ? one : best));
}

type View = ReturnType<typeof viewOf>;
/** Move over the photo from what was shown to what is shown now, instead of jumping. */
function useGlide(view: View | null) {
  const picture = useRef<SVGSVGElement>(null), shown = useRef<View | null>(null);
  const { x, y, width, height } = view ?? { x: 0, y: 0, width: 0, height: 0 };
  useLayoutEffect(() => {
    const before = shown.current, now = { x, y, width, height };
    shown.current = width > 0 ? now : null;
    if (!before || width === 0 || (before.x === x && before.y === y && before.width === width)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const size = picture.current!.getBoundingClientRect().width / before.width;
    picture.current!.animate(
      [{ transformOrigin: "0 0", transform: `translate(${(x - before.x) * size}px, ${(y - before.y) * size}px) scale(${width / before.width})` }, { transformOrigin: "0 0", transform: "none" }],
      { duration: 620, easing: "cubic-bezier(0.3, 0.9, 0.3, 1)" },
    );
  }, [x, y, width, height]);
  return picture;
}

/** How many of the thinnest lines fit across the photo. It is about 360 wide on a phone. */
const THINNEST = 280;

/** The border around a tile in the photo. */
const Border = ({ quad, className = "", state, outcome, onTap, least, index = 0 }: {
  readonly quad: Quad; readonly className?: string | undefined; readonly state?: string; readonly outcome?: Outcome | undefined; readonly onTap?: () => void; readonly index?: number;
  /** The thinnest line that can be seen, in the photo's pixels. */
  readonly least: number;
}) => {
  const { line, thick } = outlineOf(quad, least);
  return (
    <g className={`${m.border} ${className}`} data-border data-state={state} data-outcome={outcome} onClick={onTap} style={{ "--i": index, "--thick": thick, "--under": UNDER } as CSSProperties}>
      <path className={m.under} d={line} />
      <path className={m.line} d={line} />
    </g>
  );
};

/** Each tile as it is found, and then what it was read as, stamped on top of it. */
const Spots = ({ seen: { tiles, level }, least }: { readonly seen: Seen; readonly least: number }) => {
  const { tiles: style } = useLook();
  let stamped = 0;
  return tiles.map(({ quad, read }, index) => {
    const { across, down } = lyingOf(quad, level);
    const x = quad.reduce((sum, p) => sum + p[0], 0) / 4, y = quad.reduce((sum, p) => sum + p[1], 0) / 4;
    // Only the last few are new. The rest have been stamped already.
    const at = read ? stamped++ % 4 : 0;
    return (
      <g key={index}>
        <Border quad={quad} className={`${m.spot} ${m.pop}`} state={read === null ? "none" : read ? "read" : "found"} index={Math.min(index, 24)} least={least} />
        {read && !read.bonus && (
          <g className={m.stamp} data-stamp transform={`matrix(${[...across, ...down, x, y].join(" ")})`}>
            <g className={m.pop} style={{ "--i": at } as CSSProperties}>
              <rect x={-0.5} y={-0.5} width={1} height={1} rx={0.09} ry={0.07} fill={TILE_COLORS[style].face} />
              <image href={artOf(style, tileName(read.guesses[0]!.tile))} x={-0.43} y={-0.44} width={0.86} height={0.88} preserveAspectRatio="none" />
            </g>
          </g>
        )}
      </g>
    );
  });
};

/** Where tiles are on the screen, by name, for those about to fly out of the photo. */
export function placesIn(type: string, photo: { readonly width: number; readonly height: number; readonly table: boolean; readonly found: readonly FoundTile[] }) {
  const quads = new Map<string, Quad[]>();
  for (const { quad, guesses } of photo.found) {
    const name = tileName(guesses[0]!.tile);
    quads.set(name, [...(quads.get(name) ?? []), quad]);
  }
  return (name: string): DOMRect | null => {
    const quad = quads.get(name)?.shift(), box = document.querySelector(`[data-shot=${type}]`)?.getBoundingClientRect();
    if (!quad || !box) return null;
    const view = fill(viewOf(photo), photo, photo.table ? TABLE_FRAME : FRAME);
    const size = Math.min(box.width / view.width, box.height / view.height);
    const left = box.left + (box.width - view.width * size) / 2, top = box.top + (box.height - view.height * size) / 2;
    const x = quad.reduce((sum, p) => sum + p[0], 0) / 4, y = quad.reduce((sum, p) => sum + p[1], 0) / 4;
    const wide = Math.min(Math.hypot(quad[0][0] - quad[1][0], quad[0][1] - quad[1][1]), Math.hypot(quad[1][0] - quad[2][0], quad[1][1] - quad[2][1])) * size;
    return new DOMRect(left + (x - view.x) * size - wide / 2, top + (y - view.y) * size - wide * 0.67, wide, wide * 1.34);
  };
}

interface PhotoViewProps {
  /** What the photo is of, to find it on the page. */
  readonly type: string;
  /** The tile that is open for a swap. */
  readonly pointed?: Quad | null;
  readonly photo: Photo;
  readonly outcomeOf: (found: FoundTile) => Outcome;
  readonly onTap: (found: FoundTile) => void;
  /** Whether a tile that was left out could still be added. */
  readonly room?: boolean;
}

export const PhotoView = ({ type, pointed = null, photo, outcomeOf, onTap, room = false }: PhotoViewProps) => {
  const outcomes = photo.state !== "done" ? [] : photo.found.map((found): Outcome => (
    found.bonus ? (found.bonus.confidence < SURE ? "unsure" : "used") : photo.table && outcomeOf(found) === "unused" ? "used" : outcomeOf(found)
  ));
  const frame = photo.table ? TABLE_FRAME : FRAME;
  const seen = photo.state === "reading" && photo.seen && photo.seen.tiles.length > 0 ? photo.seen : null;
  const framed: Framed | null = photo.state === "done" ? photo
    : seen && { ...seen, table: photo.table ?? false, found: seen.tiles.filter(({ read }) => read !== null) };
  const view = framed && fill(viewOf(framed), framed, frame);
  const picture = useGlide(view ?? (photo.state === "reading" && photo.seen ? fill({ x: 0, y: 0, width: photo.seen.width, height: photo.seen.height }, photo.seen, frame) : null));
  return (
  <div className={s.photo}>
    {/* Narrower on a low screen, so the hand below it stays in view. */}
    <div style={{ aspectRatio: frame, maxWidth: `${40 * frame}dvh` }} data-shot={type} data-reading={photo.state === "reading"} data-found={seen !== null}>
    {framed && view ? (
        <svg ref={picture} className={m.reading} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} role="img" aria-label={t("Your photo")}>
          <image href={photo.url} width={framed.width} height={framed.height} />
          {seen && <Spots seen={seen} least={view.width / THINNEST} />}
          {photo.state === "done" && photo.found.map((found, index) => (
            <Border key={index} quad={found.quad} outcome={outcomes[index]!} className={found.quad === pointed ? m.pointed : undefined} onTap={() => onTap(found)} least={view.width / THINNEST} />
          ))}
        </svg>
    ) : photo.url && <img src={photo.url} alt={t("Your photo")} />}
    </div>
    {/* The bar below says it is being read, so that is only for those who cannot see it. */}
    <Muted role="status" data-quiet={photo.state === "reading"}>
      {[message(photo), ...(outcomes.includes("unused") ? [t("Dimmed tiles were left out."), ...(room ? [t("Tap one to add it.")] : [])] : [])].filter(Boolean).join(" ")}
    </Muted>
  </div>
  );
};
