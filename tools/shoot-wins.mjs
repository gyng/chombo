// Draws the pictures in the win gallery: build first, then node tools/shoot-wins.mjs [style ...]
// The pictures go to runs/wins as PNG. tools/shrink-wins.py then makes public/wins from them.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4436, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
mkdirSync("runs/wins", { recursive: true });
// Some look best smaller, or at another moment: [size, milliseconds after the points land].
const BEST = {
  dragon: ["Yakuman", 4500], bowling: ["16,000", 100], duck: ["16,000", 1800], inferno: ["16,000", 900], neon: ["16,000", 1800],
  heist: ["16,000", 900], kaiju: ["16,000", 420], soap: ["16,000", 1100], draw: ["Yakuman", 1500],
};
const tries = process.env.TRIES?.split(",").map(Number);
const shoot = async (index) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => localStorage.setItem("chombo.names", '["Aki","Ben","Chie","Dan"]'));
  await page.goto("http://localhost:4436/?do=hand");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Win gallery" }).click();
  const button = page.getByRole("button", { name: /^Play / }).nth(index);
  const name = (await button.locator("img").getAttribute("src")).match(/(\w+)\.webp/)[1];
  if (process.argv.length > 2 && !process.argv.includes(name)) return page.close();
  const [size, moment] = BEST[name] ?? ["Yakuman", 2300];
  await page.getByRole("radio", { name: process.env.SIZE ?? size }).click();
  await button.click();
  const ending = name === "double" || name === "draw";
  if (!ending) await page.addStyleTag({ content: "[data-tier] > :not(canvas, [aria-hidden]) { display: none !important; }" });
  await page.locator("[data-tier], [data-moment]").waitFor();
  await page.waitForTimeout(900);
  await page.locator("[data-tier], [data-moment]").click({ position: { x: 5, y: 5 } });
  await page.locator("[data-part=end]").waitFor();
  const from = Date.now();
  for (const at of tries ?? [moment]) {
  await page.waitForTimeout(Math.max(0, at - (Date.now() - from)));
  await page.screenshot({ path: tries ? `runs/vids/try-${name}-${at}.png` : `runs/wins/${name}.png`, clip: { x: 0, y: ending ? 70 : 0, width: 390, height: 520 } });
  }
  await page.close();
};
const count = 18;
for (let i = 0; i < count; i += 3) await Promise.all([0, 1, 2].map((k) => shoot(i + k)));
await browser.close();
server.httpServer.close();
process.exit(0);
