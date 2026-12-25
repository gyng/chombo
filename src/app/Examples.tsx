import { Muted } from "../ui";
import s from "./app.module.css";

/** Made by vision/examples.py. */
const EXAMPLES = [
  ["simple", "Simple"],
  ["called", "Called set"],
  ["yakuman", "Big win"],
  ["tricky", "Bad angle"],
] as const;

const KEY = "chombo.examples";
/** Shown until somebody has scanned tiles of their own. */
export const wantsExamples = () => localStorage.getItem(KEY) !== "off";
export const hideExamples = () => localStorage.setItem(KEY, "off");

export const Examples = ({ asked, onPick }: { readonly asked: boolean; readonly onPick: (picture: Promise<Blob>) => void }) => (
  <section className={s.examples} data-asked={asked} aria-label="Examples">
    <Muted><span>No tiles handy? Try a computer-made example.</span><span className={s.short}>Try</span></Muted>
    <div>
      {EXAMPLES.map(([name, label]) => (
        <button
          key={name}
          type="button"
          onClick={() => onPick(fetch(`examples/${name}.jpg`).then((response) => {
            if (!response.ok) throw new Error(`The example did not load: ${response.status}`);
            return response.blob();
          }))}
        >
          <img src={`examples/${name}-small.jpg`} alt="" width={320} height={200} />
          {label}
        </button>
      ))}
    </div>
  </section>
);
