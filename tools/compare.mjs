// Compare two builds on a slowed-down phone, turn by turn, so a busy computer affects both alike.
//   node tools/compare.mjs runs/before/dist dist
import { chromium } from "playwright-core";
import { preview } from "vite";

const builds = process.argv.slice(2);
const servers = await Promise.all(builds.map((outDir, i) => preview({ build: { outDir }, preview: { port: 4414 + i, strictPort: true }, logLevel: "error" })));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const HAND = ["2 man", "3 man", "4 man", "5 man", "6 man", "7 man", "6 pin", "7 pin", "8 pin", "3 sou", "4 sou", "8 sou", "8 sou", "5 sou"];
const results = builds.map(() => ({}));
async function round(i) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Performance.enable");
  const busy = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value * 1000]));
  const time = async (name, act, per = 1) => {
    const before = await busy();
    await act();
    await page.waitForTimeout(350);
    const after = await busy();
    for (const [label, key] of [["", "TaskDuration"], [" script", "ScriptDuration"]]) (results[i][name + label] ??= []).push((after[key] - before[key]) / per);
  };
  await time("open", () => page.goto(`http://localhost:${4414 + i}/?do=hand`));
  // Straight in the page, because finding a button takes the test longer than tapping it.
  const tap = (names) => page.evaluate(async (all) => {
    for (const name of all) {
      [...document.querySelectorAll("section[aria-label=Hand] button:not([aria-expanded])")].find((b) => b.getAttribute("aria-label") === name).click();
      await new Promise((done) => setTimeout(done, 60));
    }
  }, names);
  await page.getByRole("button", { name: "Scan hand" }).waitFor();
  await page.waitForTimeout(300);
  results[i].paint = [...(results[i].paint ?? []), await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 9999)];
  await time("each tile", () => tap(HAND.slice(0, 13)), 13);
  await time("14th tile", () => tap(HAND.slice(13)));
  await time("clear", () => page.evaluate(() => [...document.querySelectorAll("footer button")].find((b) => b.textContent === "Clear").click()));
  await context.close();
}
for (let n = 0; n < 4; n++) for (let i = 0; i < builds.length; i++) await round(i);
// The best of each: other programs only ever make it slower.
for (const name of Object.keys(results[0])) console.log(name.padEnd(18), builds.map((_, i) => `${Math.round(Math.min(...results[i][name]))} ms`.padStart(9)).join(""));
await browser.close();
for (const server of servers) server.httpServer.close();
process.exit(0);
