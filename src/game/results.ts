/** A finished game, kept to add up over many. */
export interface PastGame {
  readonly id: string;
  /** When it was saved, in milliseconds. */
  readonly at: number;
  readonly names: readonly string[];
  /** 0 for first place, in the order of the names. */
  readonly places: readonly number[];
  /** Null when only the places are kept. */
  readonly points: readonly number[] | null;
}

const four = (value: unknown, each: (item: unknown) => boolean) => Array.isArray(value) && value.length === 4 && value.every(each);
export function isPastGame(value: unknown): value is PastGame {
  const { id, at, names, places, points } = (value ?? {}) as Partial<PastGame>;
  return typeof id === "string" && Number.isFinite(at) && four(names, (name) => typeof name === "string")
    && four(places, Number.isInteger) && [0, 1, 2, 3].every((place) => places!.includes(place))
    && (points === null || four(points, Number.isFinite));
}

/** 0 for first place. A tie goes to whoever is listed first. */
export const placesOf = (points: readonly number[]): number[] =>
  points.map((own, i) => points.filter((other, j) => other > own || (other === own && j < i)).length);

/** Give someone a place, and whoever had it theirs. */
export const givePlace = (places: readonly number[], player: number, place: number): number[] =>
  places.map((old, i) => (i === player ? place : old === place ? places[player]! : old));

export interface Total {
  readonly name: string;
  /** How often they came first, second, third and fourth. */
  readonly places: readonly number[];
  /** From 1 to 4. */
  readonly average: number;
  /** Won or lost over the games with points, or null if there are none. */
  readonly gain: number | null;
}

/** Everybody's results together. Players are told apart by name, so it doesn't matter where they sat. */
export function totalsOf(games: readonly PastGame[]): Total[] {
  const totals = new Map<string, { name: string; places: number[]; gain: number | null }>();
  for (const { names, places, points } of games) {
    const even = points && points.reduce((sum, value) => sum + value, 0) / 4;
    names.forEach((written, i) => {
      const name = written.trim(), key = name.toLowerCase();
      const total = totals.get(key) ?? { name, places: [0, 0, 0, 0], gain: null };
      totals.set(key, total);
      total.places[places[i]!]!++;
      if (points) total.gain = (total.gain ?? 0) + points[i]! - even!;
    });
  }
  return [...totals.values()].map((total) => {
    const games = total.places.reduce((sum, times) => sum + times, 0);
    return { ...total, average: total.places.reduce((sum, times, place) => sum + times * (place + 1), 0) / games };
  });
}
