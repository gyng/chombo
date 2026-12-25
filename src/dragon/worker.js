// The dragon lives here, away from the page, so that preparing and drawing it never holds up a tap.
import { live } from "./life.js";
import { sheetOf, TILE_COLORS } from "../look/tile-styles";

let dragon = null, base = "", tiles = "", early = [], closed = false;
const tell = (what, ...values) => postMessage([what, ...values]);

// Drawn as a picture beforehand by tools/make-dragon.mjs, because a worker can't read SVG.
async function facesOf(style) {
  const reply = await fetch(new URL(sheetOf(style), base));
  return createImageBitmap(await reply.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
}
/** Classic ivory is what the dragon is made of, so only the others need a color. */
const clayOf = (style) => (style === "classic" ? "#ffffff" : TILE_COLORS[style].face);
async function dress(style) {
  tiles = style;
  const faces = await facesOf(style).catch(() => null);
  // Without a signal it keeps what it wears.
  if (faces && !closed && tiles === style) dragon.dress(faces, clayOf(style));
}

async function start({ canvases, night, wants }) {
  ({ base, tiles } = wants);
  const faces = await facesOf(tiles);
  if (closed) return;
  dragon = live(canvases, faces, night, tell);
  dragon.dress(faces, clayOf(tiles));
  dragon.set(wants);
  for (const job of early) handle(job);
  early = [];
}
function handle([what, ...values]) {
  if (what === "close") {
    closed = true;
    dragon?.close();
    close();
  } else if (!dragon) early.push([what, ...values]);
  else if (what === "set") {
    if (values[0].tiles && values[0].tiles !== tiles) void dress(values[0].tiles);
    dragon.set(values[0]);
  }
  else if (what === "move") dragon.move(...values);
  else dragon.touch(what, values);
}
onmessage = ({ data }) => {
  try {
    if (data[0] === "probe") {
      // Older iPhones can't draw in 3D from here.
      tell(new OffscreenCanvas(1, 1).getContext("webgl2") ? "able" : "broken");
    } else if (data[0] === "start") void start(data[1]).catch((error) => tell("broken", String(error)));
    else handle(data);
  } catch (error) {
    tell("broken", String(error));
  }
};
