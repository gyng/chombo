import { t } from "../i18n/i18n";
import { useRef } from "react";
import type { RefObject } from "react";
import type { Level } from "../scan/arrange";
import type { FoundTile } from "../scan/recognize";
import { Button, Muted } from "../ui";
import s from "./app.module.css";
import { SURE } from "./checks";

/** What became of a tile in the photo. */
export type Outcome = "used" | "unsure" | "unused";

export type Photo =
  | { readonly url: string; readonly state: "reading" | "failed"; readonly table?: boolean }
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
  /** Do this instead of asking for a file straight away. */
  readonly onOpen?: (() => void) | undefined;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
  readonly onPhoto: (file: File) => void;
}

export const PhotoButton = ({
  children, camera, primary, label, disabled, onOpen, inputRef, onPhoto,
}: PhotoButtonProps) => {
  const own = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  return (
    <>
      <Button look={primary ? "primary" : "plain"} aria-label={label} disabled={disabled} onClick={onOpen ?? (() => input.current?.click())}>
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

/** The part of the photo with the tiles in it, so they are big enough to compare. */
export function viewOf({ width, height, found, table }: Pick<Extract<Photo, { state: "done" }>, "width" | "height" | "found" | "table">) {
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

interface PhotoViewProps {
  readonly photo: Photo;
  readonly outcomeOf: (found: FoundTile) => Outcome;
  readonly onTap: (found: FoundTile) => void;
  /** Whether a tile that was left out could still be added. */
  readonly room?: boolean;
}

export const PhotoView = ({ photo, outcomeOf, onTap, room = false }: PhotoViewProps) => {
  const outcomes = photo.state !== "done" ? [] : photo.found.map((found): Outcome => (
    found.bonus ? (found.bonus.confidence < SURE ? "unsure" : "used") : photo.table && outcomeOf(found) === "unused" ? "used" : outcomeOf(found)
  ));
  const frame = photo.table ? TABLE_FRAME : FRAME;
  const view = photo.state === "done" ? fill(viewOf(photo), photo, frame) : null;
  return (
  <div className={s.photo}>
    {/* Narrower on a low screen, so the hand below it stays in view. */}
    <div style={{ aspectRatio: frame, maxWidth: `${40 * frame}dvh` }} data-reading={photo.state === "reading"}>
    {photo.state === "done" && view ? (
        <svg viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} role="img" aria-label={t("Your photo")}>
          <image href={photo.url} width={photo.width} height={photo.height} />
          {photo.found.map((found, index) => (
            <polygon
              key={index}
              data-outcome={outcomes[index]}
              points={found.quad.map((p) => p.join(",")).join(" ")}
              onClick={() => onTap(found)}
            />
          ))}
        </svg>
    ) : photo.url && <img src={photo.url} alt={t("Your photo")} />}
    </div>
    <Muted role="status">
      {message(photo)}
      {outcomes.includes("unused") && ` ${t("Dimmed tiles were left out.")}${room ? ` ${t("Tap one to add it.")}` : ""}`}
    </Muted>
  </div>
  );
};
