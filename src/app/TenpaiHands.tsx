import { warm } from "../scan/reader";
import { t } from "../i18n/i18n";
import { Picker } from "./Picker";
import { useRef, useState } from "react";
import type { Player } from "../game/game";
import { waitsOf } from "../score/discard";
import { tileName } from "../score/tiles";
import type { Tile } from "../score/tiles";
import { Button, Choice, Muted, Sheet } from "../ui";
import s from "./app.module.css";
import { pickedUp } from "../look/feel";
import { keyOf, LooseTile, TileFace, spokenName } from "../look/TileFace";

export type TenpaiHands = Readonly<Partial<Record<Player, readonly Tile[]>>>;

interface TenpaiHandsProps {
  readonly players: readonly { readonly player: Player; readonly name: string }[];
  readonly hands: TenpaiHands;
  readonly rows: readonly (readonly Tile[])[];
  /** Null if there were no tiles in the photo. */
  readonly read: (file: File) => Promise<readonly Tile[] | null>;
  /** Only this player's, because a photo may be read while somebody else's are entered. */
  readonly onChange: (player: Player, tiles: readonly Tile[]) => void;
  readonly onClose: () => void;
}

const FULL = 13;
const sorted = (tiles: readonly Tile[]) => tiles.toSorted((a, b) => a.kind - b.kind);

/** The tiles that players show after a draw, to go with them on the screen. */
export const TenpaiHandsSheet = ({ players, hands, rows, read, onChange, onClose }: TenpaiHandsProps) => {
  const [chosen, setChosen] = useState(players[0]!.player);
  const [photo, setPhoto] = useState<"reading" | "failed" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const tiles = hands[chosen] ?? [], waits = waitsOf(tiles);
  const set = (next: readonly Tile[]) => onChange(chosen, sorted(next));
  const blocked = rows.flat().filter((tile) => tiles.length >= FULL
    || tiles.filter(({ kind }) => kind === tile.kind).length >= 4 || (tile.red && tiles.some(({ kind, red }) => red && kind === tile.kind)));
  const scan = async (file: File) => {
    setPhoto("reading");
    const found = await read(file).catch((error) => { console.error(error); return null; });
    setPhoto(found ? null : "failed");
    if (found) set(found.slice(0, FULL));
  };
  return (
    <Sheet title={t("Tenpai hands")} onClose={onClose}>
      {players.length > 1 && (
        <Choice
          label={t("Player")} fill value={String(chosen)} options={players.map(({ player, name }) => [String(player), name] as const)}
          onChange={(player) => { setChosen(Number(player) as Player); setPhoto(null); }}
        />
      )}
      <div className={s.shown} data-shown>
        {tiles.map((tile) => <LooseTile key={keyOf(tile)} tile={tile} note={t("remove")} onClick={() => set(tiles.filter((other) => other !== tile))} />)}
      </div>
      <div className={s.waits} role="status">
        {photo === "reading" ? <Muted>{t("Reading the photo…")}</Muted>
          : photo === "failed" ? <Muted>{t("No hand found in that photo. Try again, or tap in the tiles.")}</Muted>
          : waits === null ? <Muted>{t("Add their tiles, leaving out called sets.")}</Muted>
          : waits.length === 0 ? <Muted>{t("These tiles are not tenpai, so they won’t be shown.")}</Muted>
          : <><span>{t("Waiting on")}</span>{waits.map((kind) => <span key={kind} role="img" aria-label={spokenName({ kind, red: false })}><TileFace tile={{ kind, red: false }} /></span>)}</>}
      </div>
      <Picker rows={rows} full={blocked.map(tileName).join(" ")} onPick={(tile, from) => { pickedUp(from); set([...tiles, { ...tile }]); }} />
      <div className={s.shownActions}>
        <Button disabled={photo === "reading"} onClick={() => { warm(false); input.current!.click(); }}>{t("Scan their hand")}</Button>
      </div>
      <input
        ref={input} type="file" accept="image/*" capture="environment" hidden aria-label={t("Photo of the hand")}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void scan(file); }}
      />
    </Sheet>
  );
};
