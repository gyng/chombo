import { currentLook } from "../look/names";
import { TILE_COLORS } from "../look/tile-styles";
import { openDragon, savedDragon } from "../dragon/dragon";
import look from "../dragon/dragon.module.css";
import { hitAt, lettersOf, powerOf, writingOf } from "./lettering";
import type { Letter } from "./lettering";
import { ROOM, writer } from "./strokes";
import s from "./callout.module.css";
import type { Tier } from "./show";
import type { Stage } from "./stage";

/** How many dots tall a letter is, and the room around it for strokes that fly out. */
const TALL = 44, AROUND = TALL * ROOM;
/** From top to bottom. A hot word is gold on fire, others are cold steel. */
const HOT = ["#fffbd6", "#ffe58a", "#ffb52e", "#ff7a1c", "#c92a12"], COLD = ["#ffffff", "#e4f6ff", "#a9d4ee", "#6d9cc4", "#40608f"];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A letter in dots, dithered from one color to the next, with a dark edge and a side below. It can be drawn part of the way. */
function dotted({ outline, strokes }: Letter, hot: boolean) {
  const canvas = Object.assign(document.createElement("canvas"), { width: TALL + AROUND * 2, height: TALL + AROUND * 2 });
  const { width, height } = canvas, pen = canvas.getContext("2d", { willReadFrequently: true })!;
  const write = writer(canvas, outline, strokes, "#fff", false);
  const draw = (share: number) => {
    write(share);
    const picture = pen.getImageData(0, 0, width, height), { data } = picture;
    const inside = Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]! > 110);
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && inside[y * width + x]!;
    const colors = (hot ? HOT : COLD).map((color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));
    const set = (i: number, [r, g, b]: readonly number[]) => data.set([r!, g!, b!, 255], i * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      data[i * 4 + 3] = 0;
      if (at(x, y)) {
        const step = Math.max(0, Math.min(1, (y - AROUND) / TALL)) * (colors.length - 1) + (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16 - 0.5;
        set(i, at(x, y - 1) ? colors[Math.max(0, Math.min(colors.length - 1, Math.round(step)))]! : [255, 255, 255]);
      } else if (at(x, y - 1) || at(x, y - 2) || at(x, y - 3)) set(i, hot ? [94, 14, 22] : [27, 36, 70]);
      else if ([[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -4], [1, -3], [-1, -3]].some(([a, b]) => at(x + a!, y + b!))) set(i, [7, 6, 15]);
    }
    pen.putImageData(picture, 0, 0);
  };
  return { canvas, draw };
}

/** The winning tile in dots. */
function drawTile(url: string): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: 38, height: 53 }), pen = canvas.getContext("2d")!;
  const { face, side, back } = TILE_COLORS[currentLook().tiles];
  for (const [color, x, y, w, h] of [["#07060f", 1, 0, 36, 53], ["#07060f", 0, 1, 38, 51], [back, 1, 44, 36, 8], [side, 1, 40, 36, 6], [face, 1, 1, 36, 42]] as const) {
    pen.fillStyle = color;
    pen.fillRect(x, y, w, h);
  }
  const picture = new Image();
  picture.onload = () => pen.drawImage(picture, 5, 4, 28, 36);
  picture.src = url;
  return canvas;
}

/** The dragon of the home screen, in the look chosen for it, with everything else in dots to match. */
export function openDragonStage(host: HTMLElement, { tier, tileUrl, calm }: { readonly tier: Tier; readonly tileUrl: string | null; readonly calm: boolean }): Stage {
  const layer = (name: string) => host.appendChild(Object.assign(document.createElement("div"), { className: name }));
  const behind = layer(look["behind"]!), front = layer(look["front"]!), words = layer(s["dots"]!);
  const style = savedDragon();
  host.dataset["pixels"] = String(style.look === "sprite" || style.look === "crt");
  const dragon = openDragon({ behind, front }, { ...style, tiles: currentLook().tiles, energy: tier >= 4 ? "wild" : "lively" }, (...news) => {
    if (news[0] === "broken") behind.dataset["still"] = "true";
    if (news[0] === "shown") host.dataset["shown"] = "true";
  }, true);
  // One frame at a time, like the dragon itself.
  const slam = (what: HTMLElement, from: number, delay = 0) => {
    if (calm) what.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay * 1000 });
    else what.animate([{ scale: from, opacity: 0 }, { scale: 1, opacity: 1, offset: 0.7 }, { scale: 0.9, offset: 0.85 }, { scale: 1 }], { duration: 300, delay: delay * 1000, fill: "backwards", easing: "steps(6)" });
  };
  const shake = (force: number) => {
    if (calm) return;
    const frames = Array.from({ length: 8 }, (_, i) => ({ translate: `${Math.round((Math.random() * 2 - 1) * force * (8 - i))}px ${Math.round((Math.random() * 2 - 1) * force * (8 - i))}px` }));
    host.animate([...frames, { translate: "0 0" }], { duration: 420, easing: "step-end" });
  };
  let word: HTMLElement[] = [], tile: HTMLElement | null = null, again = 0;
  return {
    ready: Promise.resolve(),
    word(letters, heat, gap) {
      const first = word.length === 0;
      for (const letter of word) letter.remove();
      tile?.remove();
      const writing = writingOf(gap), mine: HTMLElement[] = lettersOf(letters, powerOf(tier)).map((one, index) => {
        const { canvas: letter, draw } = dotted(one, heat === 1), began = performance.now() + index * gap * 1000;
        letter.className = s["dotWord"]!;
        letter.style.setProperty("--letters", String(letters.length));
        letter.style.setProperty("--at", String(index - letters.length / 2));
        // Written at the pace of a sprite, then the finished one comes down.
        const next = () => {
          if (word !== mine) return;
          const share = (performance.now() - began) / 1000 / writing;
          if (share < 1) {
            if (share > 0 && !calm) draw(share);
            setTimeout(next, 45);
            return;
          }
          draw(1);
          slam(letter, 3 + tier * 0.4);
        };
        setTimeout(next, index * gap * 1000);
        setTimeout(() => { if (word === mine) { shake(0.4 + heat + tier * 0.25); dragon.move("strike"); } }, hitAt(index, gap) * 1000);
        return letter;
      });
      word = mine;
      words.append(...word);
      if (tileUrl && first) {
        tile = drawTile(tileUrl);
        tile.className = s["dotTile"]!;
        words.append(tile);
        slam(tile, 3);
      }
      dragon.move("roar", heat < 1 ? 0.35 : Math.min(1, 0.5 + tier * 0.1));
    },
    shrink() {
      for (const letter of word) letter.setAttribute("data-small", "true");
      tile?.remove();
    },
    tap(strength) {
      dragon.move("pulse");
      if (strength > 0.7) dragon.move("strike");
      shake(strength * 0.4);
    },
    end() {
      if (tier >= 2) dragon.move("loop");
      if (tier >= 3) dragon.move("scatter");
      // The grandest wins keep going until they are closed.
      if (tier >= 4 && !calm) again = window.setInterval(() => {
        dragon.move("strike");
        dragon.move("roar", 0.8);
        if (tier >= 6) dragon.move("loop");
      }, 3200);
    },
    close() {
      clearInterval(again);
      dragon.close();
      host.replaceChildren();
    },
  };
}
