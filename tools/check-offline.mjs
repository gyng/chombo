// After one visit, everything should still work with no signal. Also that the outline shown first is in the right places.
//   npm run build && node tools/check-offline.mjs
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4418, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
const site = "http://localhost:4418/";
const checks = [
  async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    page.setDefaultTimeout(40000);
    page.on("pageerror", (error) => expect("no errors", String(error), ""));
    await page.goto(`${site}?do=hand`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    const scan = async () => {
      await page.getByRole("button", { name: "Simple" }).tap();
      await page.getByRole("button", { name: "Score", exact: true }).tap();
      const points = await page.locator("footer dd").first().innerText();
      await page.getByRole("button", { name: "Clear" }).tap();
      return points;
    };
    expect("with a signal: scans", await scan(), "5,800");
    await page.waitForFunction(async () => (await (await caches.open("chombo")).keys()).filter(({ url }) => /reader|finder|wasm/.test(url)).length === 3);
    // From the second visit on the worker sends the page, with what several cores need.
    await page.goto(`${site}?do=hand`);
    expect("second visit: may use several cores", await page.evaluate(() => crossOriginIsolated), true);
    expect("second visit: scans the same", await scan(), "5,800");
    expect("second visit: and did use them", await page.evaluate(() => localStorage.getItem("chombo.cores")), "fine");
    // As if the phone had closed the page while it was reading. Set from outside the app, which tidies up when it is left properly.
    await page.goto(`${site}manifest.webmanifest`);
    await page.evaluate(() => localStorage.setItem("chombo.cores", "trying"));
    await page.goto(`${site}?do=hand`);
    expect("after a crash: scans on one core", await scan(), "5,800");
    expect("after a crash: and keeps to it", await page.evaluate(() => localStorage.getItem("chombo.cores")), "one");
    // Stopping the server is surer than pretending: a service worker can slip past a pretended outage.
    server.httpServer.close();
    server.httpServer.closeAllConnections();
    await page.goto(`${site}?do=hand`);
    expect("no signal: opens and scans", await scan(), "5,800");
    expect("no signal: every tile is drawn", await page.locator("[data-tile] img").evaluateAll((all) => all.filter((img) => !img.naturalWidth).length), 0);
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.getByRole("menuitem", { name: "Reference" }).tap();
    // Fails here if it never opens.
    await page.getByRole("dialog", { name: "Reference" }).getByRole("table", { name: "Yaku" }).waitFor();
    await page.goto(site);
    await page.locator("[data-dragon=shown]").waitFor();
    expect("no signal: the dragon comes too", await page.locator("[data-dragon] canvas").count(), 3);
  },
];
// First, while the server is still there.
for (const [width, height] of [[390, 664], [390, 844], [320, 568], [844, 390]]) {
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" })).newPage();
  let release;
  await page.route("**/assets/index-*.js", async (route) => { await new Promise((go) => (release = go)); await route.continue(); });
  await page.goto(`${site}?do=hand`, { waitUntil: "commit" });
  await page.locator(".shell").waitFor();
  const boxes = (all) => all.map((e) => { const { x, y, width, height } = e.getBoundingClientRect(); return [x, y, width, height].map(Math.round); });
  const outline = await page.locator(".shell div i").evaluateAll(boxes);
  while (!release) await page.waitForTimeout(20);
  release();
  const scan = page.getByRole("button", { name: "Scan hand" });
  await scan.waitFor();
  expect(`outline: buttons in place at ${width} by ${height}`, outline, await scan.or(page.getByRole("button", { name: "Choose photo" })).evaluateAll(boxes));
  if (height < 740 && width >= 390 && height > width) {
    const [last, bar] = await Promise.all([page.locator("section[aria-label=Hand] button:not([aria-expanded])").last(), page.locator("footer")].map((e) => e.boundingBox()));
    expect(`every tile is above the bottom bar at ${width} by ${height}`, last.y + last.height <= bar.y || [last.y + last.height, bar.y], true);
  }
}
await Promise.all(checks.map((check, i) => check().catch((error) => expect(`check ${i}`, error.message.slice(0, 500), ""))));
await browser.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
