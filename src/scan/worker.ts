import { find, recognize, warm } from "./recognize";
import type { Area, Known } from "./recognize";

/** Reading a photo takes a second or more of solid work, so it happens here, off the screen's thread. */
export interface Ask {
  readonly id: number;
  readonly job: "find" | "recognize" | "warm";
  /** Not needed to warm up. */
  readonly photo: ImageBitmap | null;
  readonly area: Area | undefined;
  readonly base: string;
  readonly flowers: boolean;
  /** For the live picture: how much smaller to look for tiles than to read them, and what is known of them already. */
  readonly live?: { readonly scale: number; readonly known: readonly Known[] | null } | undefined;
  /** How many processor cores to use. Only the first ask decides. */
  readonly cores: number;
}

const scope = self as unknown as { onmessage: (event: MessageEvent<Ask>) => void; postMessage: (reply: unknown) => void };
// One at a time: the models cannot run twice at once.
let last: Promise<unknown> = Promise.resolve();
scope.onmessage = ({ data: { id, job, photo, area, base, flowers, live, cores } }) => {
  last = last.then(async () => {
    try {
      // Fetching the models may take minutes. Reading should not, so say when it starts.
      if (photo) { await warm(base, flowers, cores); scope.postMessage({ id, begun: true }); }
      scope.postMessage({ id, result: !photo ? await warm(base, flowers, cores) : job === "find" ? await find(photo, base, live!.scale, live!.known) : await recognize(photo, area, base, flowers, (progress) => scope.postMessage({ id, progress })) });
    } catch (error) {
      scope.postMessage({ id, error: String(error) });
    } finally {
      photo?.close();
    }
  });
};
