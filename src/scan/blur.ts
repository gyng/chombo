import type { FoundTile } from "./recognize";

/**
 * What `edges` come to for each kind on a clear photo of real tiles. They differ a lot: bamboo is
 * nearly all upright strokes, so it always looks soft downwards. White has nothing to go by.
 */
const CLEAR: readonly (readonly number[] | null)[] = [
  [0.28, 0.47, 0.53, 0.52], [0.32, 0.54, 0.62, 0.59], [0.34, 0.59, 0.66, 0.63],
  [0.4, 0.51, 0.59, 0.62], [0.4, 0.55, 0.67, 0.61], [0.37, 0.53, 0.6, 0.62],
  [0.34, 0.5, 0.59, 0.56], [0.33, 0.47, 0.49, 0.57], [0.35, 0.47, 0.57, 0.54],
  [0.54, 0.67, 0.69, 0.67], [0.5, 0.55, 0.6, 0.58], [0.46, 0.51, 0.53, 0.52],
  [0.52, 0.58, 0.61, 0.61], [0.62, 0.69, 0.73, 0.74], [0.57, 0.63, 0.64, 0.65],
  [0.59, 0.69, 0.68, 0.72], [0.68, 0.64, 0.69, 0.69], [0.59, 0.88, 0.86, 0.86],
  [0.59, 0.64, 0.7, 0.69], [0.35, 0.21, 0.41, 0.39], [0.45, 0.26, 0.51, 0.5],
  [0.57, 0.33, 0.63, 0.65], [0.66, 0.42, 0.77, 0.78], [0.8, 0.47, 0.91, 0.9],
  [0.56, 0.47, 0.71, 0.69], [0.64, 0.57, 0.81, 0.79], [0.66, 0.53, 0.82, 0.8],
  [0.33, 0.4, 0.45, 0.52], [0.33, 0.36, 0.44, 0.45], [0.35, 0.39, 0.53, 0.51],
  [0.35, 0.3, 0.46, 0.42], null, [0.43, 0.47, 0.58, 0.51],
  [0.31, 0.26, 0.38, 0.42],
];

/** Below this share of what is normal, tiles start to be misread. Clear photos stay above 0.6 in every suit. */
const CRISP = 0.5;

/** Whether the tiles as a whole are too blurred to trust. */
export function blurry(found: readonly FoundTile[]): boolean {
  const all = found.flatMap(({ edges, guesses, bonus }) => {
    const clear = bonus ? null : CLEAR[guesses[0]!.tile.kind];
    return edges && clear ? [edges.map((edge, way) => edge / clear[way]!)] : [];
  });
  if (all.length === 0) return false;
  return [0, 1, 2, 3].some((way) => all.map((edges) => edges[way]!).sort((a, b) => a - b)[Math.floor(all.length / 2)]! < CRISP);
}
