import { t } from "../i18n/i18n";
import { useState } from "react";
import { givePlace, placesOf, totalsOf } from "../game/results";
import type { PastGame } from "../game/results";
import { Button, Choice, Grid, Muted, Sheet, Title } from "../ui";
import s from "./board.module.css";
import { forget, keep, namesNow, PLACES, usePast } from "./players";
import { Points } from "./Points";
import { formatPoints, signed } from "../look/words";

/** Whether to look at, or keep, points or only places. The last choice is remembered. */
const KEY = "chombo.keep";
type Kept = "points" | "places";
const savedKept = (): Kept => (localStorage.getItem(KEY) === "places" ? "places" : "points");
const saveKept = (kept: Kept) => localStorage.setItem(KEY, kept);
const dayOf = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const newId = () => Date.now().toString(36);

interface EditProps {
  readonly title: string;
  readonly game: PastGame;
  /** It is already in the list. */
  readonly old: boolean;
  readonly onClose: () => void;
}

const Edit = ({ title, game, old, onClose }: EditProps) => {
  const [names, setNames] = useState(game.names);
  const [kept, setKept] = useState<Kept>(old ? (game.points ? "points" : "places") : savedKept);
  const [points, setPoints] = useState(game.points ?? [25000, 25000, 25000, 25000]);
  const [chosenPlaces, setPlaces] = useState(game.places);
  const [chosen, setChosen] = useState(0);
  const places = kept === "points" ? placesOf(points) : chosenPlaces;
  const rename = (player: number, name: string) => setNames(names.map((was, i) => (i === player ? name : was)));
  const unique = new Set(names.map((name) => name.trim().toLowerCase()));
  const problem = names.some((name) => name.trim() === "") ? t("Everybody needs a name.") : unique.size < 4 ? t("Two players have the same name.") : null;
  return (
    <Sheet
      title={title} onClose={onClose}
      end={<>
        {old && <Button onClick={() => { forget(game.id); onClose(); }}>{t("Delete")}</Button>}
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button
          look="primary" disabled={problem !== null}
          onClick={() => {
            if (!old) saveKept(kept);
            keep({ ...game, names: names.map((name) => name.trim()), places, points: kept === "points" ? points : null });
            onClose();
          }}
        >
          {t("Save")}
        </Button>
      </>}
    >
      <Choice
        label={t("Keep")} fill value={kept} options={[["points", t("Points and places")], ["places", t("Places only")]]}
        onChange={(next) => { if (next === "places") setPlaces(places); setKept(next); }}
      />
      {kept === "points" ? (
        <Points names={names} points={points} chosen={chosen} onChoose={setChosen} onChange={setPoints} onRename={rename} noteFor={(player) => PLACES[places[player]!]!} />
      ) : (
        <ol className={s.lines} data-of="places">
          {names.map((name, player) => (
            <li key={player}>
              <input className={s.name} value={name} maxLength={16} aria-label={t("Name of player {number}", { number: player + 1 })} onChange={(event) => rename(player, event.target.value)} />
              <Choice
                label={t("Place of player {number}", { number: player + 1 })} fill value={String(places[player])} options={PLACES.map((place, i) => [String(i), place] as const)}
                onChange={(place) => setPlaces(givePlace(places, player, Number(place)))}
              />
            </li>
          ))}
        </ol>
      )}
      {problem && <Muted role="alert">{problem}</Muted>}
    </Sheet>
  );
};

interface ResultsProps {
  /** A game to save first, from the score keeper. */
  readonly saving: { readonly id: string; readonly points: readonly number[] } | null;
  readonly onClose: () => void;
}

/** Every saved game, and what they come to. */
export const Results = ({ saving, onClose }: ResultsProps) => {
  const past = usePast();
  const [view, setView] = useState(savedKept);
  const [editing, setEditing] = useState<Omit<EditProps, "onClose"> | null>(() => saving && {
    title: t("Save result"), old: false,
    game: { id: saving.id, at: Date.now(), names: namesNow(), points: saving.points, places: placesOf(saving.points) },
  });
  if (editing) return <Edit key={editing.game.id} {...editing} onClose={() => setEditing(null)} />;

  const totals = totalsOf(past), withPoints = past.filter(({ points }) => points !== null).length;
  const add = () => setEditing({
    title: t("Add a game"), old: false, game: { id: newId(), at: Date.now(), names: past[0]?.names ?? namesNow(), points: null, places: [0, 1, 2, 3] },
  });
  return (
    <Sheet title={t("Past games")} onClose={onClose}>
      {past.length === 0 ? <Muted>{t("Save a game from the score keeper, or add one by hand. Results add up here, by name.")}</Muted> : (
        <>
          <Choice label={t("Show")} fill value={view} options={[["points", t("Points")], ["places", t("Places")]]} onChange={(next) => { saveKept(next); setView(next); }} />
          <div className={s.totals}>
            {view === "points" ? (
              <Grid
                label={t("Points over all games")} columns={["", t("Games"), t("Won or lost")]}
                rows={totals.toSorted((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity)).map(({ name, places, gain }) => [
                  name, places.reduce((sum, times) => sum + times, 0), gain === null ? "–" : gain === 0 ? "0" : signed(gain),
                ])}
              />
            ) : (
              <Grid
                label={t("Places over all games")} columns={["", ...PLACES, t("Average")]}
                rows={totals.toSorted((a, b) => a.average - b.average).map(({ name, places, average }) => [name, ...places, average.toFixed(2)])}
              />
            )}
          </div>
          {view === "points" && withPoints < past.length && <Muted>{t("{some} of {all} games kept only places.", { some: past.length - withPoints, all: past.length })}</Muted>}
        </>
      )}
      <Title side={<Button onClick={add}>{t("Add a game")}</Button>}>{t("{count} games", { count: past.length, one: "{count} game" })}</Title>
      <ul className={s.past}>
        {past.map((game) => (
          <li key={game.id}>
            <Button aria-label={t("Change the game of {dayOf}", { dayOf: dayOf(game.at) })} onClick={() => setEditing({ title: t("Change a game"), game, old: true })}>
              <small>{dayOf(game.at)}</small>
              <span>
                {[0, 1, 2, 3].map((place) => {
                  const player = game.places.indexOf(place);
                  return <span key={place}>{place + 1}. {game.names[player]}{game.points && ` ${formatPoints(game.points[player]!)}`}</span>;
                })}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
};
