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
import { SURE } from "./checks";
import { pickedUp } from "../look/feel";
import { keyOf, LooseTile, TileFace, spokenName } from "../look/TileFace";

export type TenpaiHands = Readonly<Partial<Record<Player, readonly Tile[]>>>;

interface TenpaiHandsProps {
  readonly players: readonly { readonly player: Player; readonly name: string }[];
  readonly hands: TenpaiHands;
  readonly rows: readonly (readonly Tile[])[];
  /** Null if there were no tiles in the photo. */
  readonly read: (file: File) => Promise<readonly { readonly tile: Tile; readonly sureness: number }[] | null>;
  /** Only this player's, because a photo may be read while somebody else's are entered. */
  readonly onChange: (player: Player, tiles: readonly Tile[], unsure?: readonly Tile[]) => void;
  /** Tiles that were hard to read in their photo. They stay so until replaced or checked, and until then the hand is not shown. */
  readonly unsure: ReadonlySet<Tile>;
  readonly onChecked: (tiles: readonly Tile[]) => void;
  readonly onClose: () => void;
}

const FULL = 13;
const sorted = (tiles: readonly Tile[]) => tiles.toSorted((a, b) => a.kind - b.kind);

/** The tiles that players show after a draw, to go with them on the screen. */
export const TenpaiHandsSheet = ({ players, hands, rows, read, unsure, onChange, onChecked, onClose }: TenpaiHandsProps) => {
  const [chosen, setChosen] = useState(players[0]!.player);
  const [photo, setPhoto] = useState<{ readonly player: Player; readonly state: "reading" | "failed" } | null>(null);
  const state = photo?.player === chosen ? photo.state : null;
  const input = useRef<HTMLInputElement>(null);
  const tiles = hands[chosen] ?? [], waits = waitsOf(tiles);
  const set = (next: readonly Tile[], doubted?: readonly Tile[]) => onChange(chosen, sorted(next), doubted);
  const blocked = rows.flat().filter((tile) => tiles.length >= FULL
    || tiles.filter(({ kind }) => kind === tile.kind).length >= 4 || (tile.red && tiles.some(({ kind, red }) => red && kind === tile.kind)));
  const scan = async (file: File) => {
    setPhoto({ player: chosen, state: "reading" });
    const found = await read(file).catch((error) => { console.error(error); return null; });
    if (!found) return setPhoto({ player: chosen, state: "failed" });
    // With too many, the least certain are the likeliest not to be tiles.
    const surest = found.toSorted((a, b) => b.sureness - a.sureness), kept = new Set(surest.slice(0, FULL));
    setPhoto(null);
    set(found.filter((one) => kept.has(one)).map(({ tile }) => tile), [...kept].filter((one, i) => one.sureness < SURE || (i === FULL - 1 && found.length > FULL)).map(({ tile }) => tile));
  };
  return (
    <Sheet title={t("Tenpai hands")} onClose={onClose}>
      {players.length > 1 && (
        <Choice
          label={t("Player")} fill value={String(chosen)} options={players.map(({ player, name }) => [String(player), name] as const)}
          onChange={(player) => setChosen(Number(player) as Player)}
        />
      )}
      <div className={s.shown} data-shown>
        {tiles.map((tile) => <LooseTile key={keyOf(tile)} tile={tile} data-unsure={unsure.has(tile) || undefined} note={unsure.has(tile) ? `${t("check this")}, ${t("remove")}` : t("remove")} onClick={() => set(tiles.filter((other) => other !== tile))} />)}
      </div>
      <div className={s.waits} role="status">
        {state === "reading" ? <Muted>{t("Reading the photo…")}</Muted>
          : state === "failed" ? <Muted>{t("No hand found in that photo. Try again, or tap in the tiles.")}</Muted>
          : waits === null ? <Muted>{t("Add their tiles, leaving out called sets.")}</Muted>
          : waits.length === 0 ? <Muted>{t("These tiles are not tenpai, so they won’t be shown.")}</Muted>
          : <><span>{t("Waiting on")}</span>{waits.map((kind) => <span key={kind} role="img" aria-label={spokenName({ kind, red: false })}><TileFace tile={{ kind, red: false }} /></span>)}</>}
      </div>
      <div role="status">
        {tiles.some((tile) => unsure.has(tile)) && <Muted>{t("Some tiles were hard to read, so check them against the photo.")}</Muted>}
      </div>
      {tiles.some((tile) => unsure.has(tile)) && <div className={s.shownActions}><Button onClick={() => onChecked(tiles)}>{t("Looks right")}</Button></div>}
      <Picker rows={rows} full={blocked.map(tileName).join(" ")} onPick={(tile, from) => { pickedUp(from); set([...tiles, { ...tile }]); }} />
      <div className={s.shownActions}>
        <Button disabled={photo?.state === "reading"} onClick={() => { warm(false); input.current!.click(); }}>{t("Scan their hand")}</Button>
      </div>
      <input
        ref={input} type="file" accept="image/*" capture="environment" hidden aria-label={t("Photo of the hand")}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void scan(file); }}
      />
    </Sheet>
  );
};
