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
  const problem = names.some((name) => name.trim() === "") ? "Everybody needs a name." : unique.size < 4 ? "Two players have the same name." : null;
  return (
    <Sheet
      title={title} onClose={onClose}
      end={<>
        {old && <Button onClick={() => { forget(game.id); onClose(); }}>Delete</Button>}
        <Button onClick={onClose}>Cancel</Button>
        <Button
          look="primary" disabled={problem !== null}
          onClick={() => {
            if (!old) saveKept(kept);
            keep({ ...game, names: names.map((name) => name.trim()), places, points: kept === "points" ? points : null });
            onClose();
          }}
        >
          Save
        </Button>
      </>}
    >
      <Choice
        label="Keep" fill value={kept} options={[["points", "Points and places"], ["places", "Places only"]]}
        onChange={(next) => { if (next === "places") setPlaces(places); setKept(next); }}
      />
      {kept === "points" ? (
        <Points names={names} points={points} chosen={chosen} onChoose={setChosen} onChange={setPoints} onRename={rename} noteFor={(player) => PLACES[places[player]!]!} />
      ) : (
        <ol className={s.lines} data-of="places">
          {names.map((name, player) => (
            <li key={player}>
              <input className={s.name} value={name} maxLength={16} aria-label={`Name of player ${player + 1}`} onChange={(event) => rename(player, event.target.value)} />
              <Choice
                label={`Place of player ${player + 1}`} fill value={String(places[player])} options={PLACES.map((place, i) => [String(i), place] as const)}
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
    title: "Save result", old: false,
    game: { id: saving.id, at: Date.now(), names: namesNow(), points: saving.points, places: placesOf(saving.points) },
  });
  if (editing) return <Edit key={editing.game.id} {...editing} onClose={() => setEditing(null)} />;

  const totals = totalsOf(past), withPoints = past.filter(({ points }) => points !== null).length;
  const add = () => setEditing({
    title: "Add a game", old: false, game: { id: newId(), at: Date.now(), names: past[0]?.names ?? namesNow(), points: null, places: [0, 1, 2, 3] },
  });
  return (
    <Sheet title="Past games" onClose={onClose}>
      {past.length === 0 ? <Muted>Save a game from the score keeper, or add one by hand. Results add up here, by name.</Muted> : (
        <>
          <Choice label="Show" fill value={view} options={[["points", "Points"], ["places", "Places"]]} onChange={(next) => { saveKept(next); setView(next); }} />
          <div className={s.totals}>
            {view === "points" ? (
              <Grid
                label="Points over all games" columns={["", "Games", "Won or lost"]}
                rows={totals.toSorted((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity)).map(({ name, places, gain }) => [
                  name, places.reduce((sum, times) => sum + times, 0), gain === null ? "–" : gain === 0 ? "0" : signed(gain),
                ])}
              />
            ) : (
              <Grid
                label="Places over all games" columns={["", ...PLACES, "Average"]}
                rows={totals.toSorted((a, b) => a.average - b.average).map(({ name, places, average }) => [name, ...places, average.toFixed(2)])}
              />
            )}
          </div>
          {view === "points" && withPoints < past.length && <Muted>{past.length - withPoints} of {past.length} games kept only places.</Muted>}
        </>
      )}
      <Title side={<Button onClick={add}>Add a game</Button>}>{past.length === 1 ? "1 game" : `${past.length} games`}</Title>
      <ul className={s.past}>
        {past.map((game) => (
          <li key={game.id}>
            <Button aria-label={`Change the game of ${dayOf(game.at)}`} onClick={() => setEditing({ title: "Change a game", game, old: true })}>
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
