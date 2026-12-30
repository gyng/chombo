// Scan a hand photographed badly in many ways, and say how each was read.
//   python tools/make_hard_photos.py && npm run build && node tools/check-scanner.mjs [folder of the build]
import { readdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const port = 4431, folder = "data/hard";
const server = await preview({ build: { outDir: process.argv[2] ?? "dist" }, preview: { port, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const names = readdirSync(folder).filter((name) => name.endsWith(".jpg")).map((name) => name.slice(0, -4));
const results = {};

async function scan(name) {
  const context = await browser.newContext({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await context.newPage();
  page.setDefaultTimeout(40000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`http://localhost:${port}/?do=hand`);
  const began = Date.now();
  await page.locator("input[type=file]:not([capture])").first().setInputFiles(`${folder}/${name}.jpg`);
  await page.waitForFunction(() => {
    const all = [...document.querySelectorAll("p[role=status]")];
    return all.length > 0 && all.every((p) => !p.textContent.includes("Reading"));
  });
  await page.waitForTimeout(200);
  const tiles = await page.locator("section[aria-label=Hand] button[aria-expanded]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
  results[name] = { tiles, seconds: (Date.now() - began) / 1000, win: (await page.locator("section[aria-label=Win] button[aria-expanded]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")))).join("; "), says: await page.locator("p[role=status]").first().innerText(), errors };
  await context.close();
}
// Three at a time, as each keeps one processor core busy.
const queue = [...names];
await Promise.all([0, 1, 2].map(async () => { while (queue.length > 0) { const name = queue.shift(); await scan(name).catch((error) => { results[name] = { tiles: [], says: error.message.slice(0, 120), errors: [] }; }); } }));
await browser.close();
server.httpServer.close();

const bare = (label) => label.replace(", check this", "").replace(", winning tile", "");
const PLAIN = { want: "2 man; 3 man; 4 man; 3 pin; 4 pin; Red 5 pin; 6 pin; 7 pin; 8 pin; 3 sou; 4 sou; 8 sou; 8 sou; 5 sou".split("; "), dora: "" };
const CALLED = { want: "4 pin; 5 pin; 6 pin; 2 sou; 3 sou; 4 sou; 9 man; 9 man; 7 pin; 8 pin; 9 pin; Red; Red; Red".split("; "), dora: "3 sou" };
/** How many of these tiles belong in the hand. */
const right = (tiles, want) => { const left = [...want]; return tiles.filter((tile) => { const at = left.indexOf(tile); if (at < 0) return false; left.splice(at, 1); return true; }).length; };
let failed = false;
for (const name of names) {
  const { tiles, says, seconds, errors } = results[name];
  const { want, dora } = name.startsWith("called") ? CALLED : PLAIN;
  const count = right(tiles.map(bare), want), certain = tiles.filter((tile) => !tile.includes("check this")).map(bare);
  const wrong = certain.length - right(certain, want), warned = says.includes("blurry");
  // Too blurred to read is fine, as long as the app says so and claims nothing. The rest should be perfect, without a warning.
  const ok = errors.length === 0 && bare(results[name].win ?? "") === dora && (/blurred|shaken/.test(name) ? warned && certain.length === 0 : !warned) && (warned || count === 14 && tiles.length === 14);
  if (!ok) failed = true;
  console.log(ok ? "ok  " : "FAIL", name.padEnd(18), `${count}/14 right of ${tiles.length}, ${tiles.length - certain.length} doubtful, ${wrong} wrong but sure, ${seconds?.toFixed(1)} s${warned ? ", says it is blurry" : ""}, dora ${results[name].win || "none"}`, ok ? "" : `\n     ${says}\n     ${errors.join()}`);
}
process.exit(failed ? 1 : 0);
