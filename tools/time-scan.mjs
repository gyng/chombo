// Time each part of a scan on its own, with nothing else running.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
const server = await preview({ preview: { port: Number(process.argv[2] ?? 4394), strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
for (const [name, table] of [["guide-portrait", false], ["table-portrait", true], ["table-4k", true]]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("console", (m) => console.log("  log", m.type(), m.text().slice(0, 300)));
  await page.addInitScript((source) => {
    window.times = [];
    const Real = Worker;
    window.Worker = class extends Real {
      constructor(...all) { super(...all); this.sent = {}; this.addEventListener("message", ({ data }) => window.times.push([this.sent[data.id][1], Math.round(performance.now() - this.sent[data.id][0])])); }
      postMessage(data, ...rest) { this.sent[data.id] = [performance.now(), data.job]; super.postMessage(data, ...rest); }
    };
    localStorage.setItem("chombo.autoPhoto", "off");
    navigator.mediaDevices.getUserMedia = async () => {
      const image = new Image(); image.src = source; await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
      const context = canvas.getContext("2d"); setInterval(() => context.drawImage(image, 0, 0), 100); context.drawImage(image, 0, 0);
      return canvas.captureStream(10);
    };
  }, `data:image/jpeg;base64,${readFileSync(`data/${name}.jpg`, "base64")}`);
  await page.goto(`http://localhost:${process.argv[2] ?? 4394}/?do=hand`);
  await page.getByRole("button", { name: "Scan hand" }).click();
  if (table) await page.getByRole("radio", { name: "Whole table" }).click();
  await page.waitForFunction(() => window.times.length >= 5, null, { timeout: 9000 }).catch(async () => console.log("  stalled", await page.evaluate(() => [window.times, document.querySelector("video").readyState, document.querySelector("video").videoWidth, document.hidden])));
  await page.getByRole("button", { name: "Take photo" }).click();
  await page.waitForFunction(() => window.times.some(([job]) => job === "recognize"));
  console.log(name, (await page.evaluate(() => window.times)).map((t) => t.join(" ")).join(", "), "ms");
  await page.close();
}
await browser.close(); await server.close(); process.exit(0);
