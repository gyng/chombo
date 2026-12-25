// The dragon lives here, away from the page, so that preparing and drawing it never holds up a tap.
import { live } from "./life.js";

let dragon = null, early = [], closed = false;
const tell = (what, ...values) => postMessage([what, ...values]);

async function start({ canvases, night, wants }) {
  // Drawn as a picture beforehand by tools/make-dragon.mjs, because a worker can't read SVG.
  const reply = await fetch(new URL("dragon/faces.webp", wants.base));
  const faces = await createImageBitmap(await reply.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  if (closed) return;
  dragon = live(canvases, faces, night, tell);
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
  else if (what === "set") dragon.set(values[0]);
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
