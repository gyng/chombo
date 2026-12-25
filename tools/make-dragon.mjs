// Draw the pictures the dragon needs: every tile face on one sheet, and a still of it for browsers that can't draw it live.
//   node tools/make-dragon.mjs faces      after changing the tile art
//   npm run build && node tools/make-dragon.mjs still      after changing the dragon
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { preview } from "vite";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11"] });
const save = (name, address) => writeFileSync(`public/dragon/${name}.webp`, Buffer.from(address.split(",")[1], "base64"));
mkdirSync("public/dragon", { recursive: true });
if (process.argv[2] === "faces") {
  const names = ["m", "p", "s"].flatMap((suit) => Array.from({ length: 9 }, (_, i) => `${i + 1}${suit}`)).concat(Array.from({ length: 7 }, (_, i) => `${i + 1}z`));
  const page = await browser.newPage();
  save("faces", await page.evaluate(async (faces) => {
    const w = 128, h = 170, sheet = Object.assign(document.createElement("canvas"), { width: w * 8, height: h * 5 }), pen = sheet.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, sheet.width, sheet.height);
    for (const [i, face] of faces.entries()) {
      const picture = Object.assign(new Image(), { src: `data:image/svg+xml;base64,${face}` });
      await picture.decode();
      pen.drawImage(picture, (i % 8) * w + 10, Math.floor(i / 8) * h + 12, w - 20, h - 24);
    }
    return sheet.toDataURL("image/webp", 0.8);
  }, names.map((name) => readFileSync(`public/tiles/${name}.svg`).toString("base64"))));
} else {
  const server = await preview({ preview: { port: 4431, strictPort: true }, logLevel: "error" });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto("http://localhost:4431/");
  await page.locator("[data-dragon=shown]").waitFor();
  await page.addStyleTag({ content: "[data-dragon] :not(canvas, :has(canvas)) { visibility: hidden !important }" });
  await page.waitForTimeout(500);
  const shot = (await page.screenshot()).toString("base64");
  save("still", await page.evaluate(async (shot) => {
    const picture = Object.assign(new Image(), { src: `data:image/png;base64,${shot}` });
    await picture.decode();
    // One dot for each of its pixels.
    const small = Object.assign(document.createElement("canvas"), { width: 195, height: 422 }), pen = small.getContext("2d");
    pen.imageSmoothingEnabled = false;
    pen.drawImage(picture, 0, 0, 195, 422);
    return small.toDataURL("image/webp", 1);
  }, shot));
  server.httpServer.close();
}
await browser.close();
process.exit(0);
