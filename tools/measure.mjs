// How the app feels on a mid-range phone: layout shift, loading and slow moments. Prints numbers, judges nothing.
//   npm run build && node tools/measure.mjs
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4410, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
async function open(slowNetwork) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(50000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  // Roughly 4G.
  if (slowNetwork) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 80, downloadThroughput: 10e6 / 8, uploadThroughput: 3e6 / 8 });
  page.bytes = 0;
  cdp.on("Network.loadingFinished", (e) => { page.bytes += e.encodedDataLength; });
  await page.addInitScript(() => {
    window.shifts = []; window.long = []; window.paints = {};
    const name = (node) => node ? `${node.nodeName?.toLowerCase()}.${String(node.className?.baseVal ?? node.className ?? "").split(" ").slice(-1)}` : "?";
    // Every shift counts here, also those right after a tap, which the usual score forgives.
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.shifts.push([+e.value.toFixed(4), e.hadRecentInput, ...e.sources.slice(0, 3).map((x) => `${name(x.node)} ${Math.round(x.previousRect.y)}>${Math.round(x.currentRect.y)}`)]); }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true });
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.paints[e.name || "largest"] = Math.round(e.startTime); }).observe({ type: "paint", buffered: true });
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.paints.largest = Math.round(e.startTime); }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  return page;
}
const report = async (page, label) => {
  const got = await page.evaluate(() => { const out = { shifts: window.shifts, long: window.long, paints: window.paints }; window.shifts = []; window.long = []; return out; });
  console.log(`\n${label}: ${Math.round(page.bytes / 1024)} KB so far, slow tasks ${got.long.join(" ") || "none"} ms`, label === "start" ? JSON.stringify(got.paints) : "");
  for (const shift of got.shifts) console.log("  shift", ...shift);
};
await Promise.all([(async () => {
  const page = await open(true);
  await page.goto("http://localhost:4410/?do=hand");
  await page.waitForTimeout(5000);
  await report(page, "start");
})(), (async () => {
  const page = await open(false);
  await page.goto("http://localhost:4410/?do=hand");
  await page.waitForTimeout(2500);
  await page.evaluate(() => { window.shifts = []; window.long = []; });
  const began = Date.now();
  await page.getByRole("button", { name: "Called set" }).click();
  await page.getByRole("button", { name: "Score", exact: true }).waitFor();
  console.log(`\nscan took ${Date.now() - began} ms`);
  await page.waitForTimeout(500);
  await report(page, "scan");
  await page.locator("section[aria-label=Hand] button[aria-expanded]").nth(3).click();
  await page.waitForTimeout(400);
  await report(page, "tap a tile");
  await page.locator("section[aria-label=Hand] button[aria-expanded]").nth(3).click();
  await page.getByRole("button", { name: "Score", exact: true }).click();
  await page.waitForTimeout(400);
  await report(page, "score");
  await page.getByRole("button", { name: "Clear" }).click();
  await page.waitForTimeout(400);
  await report(page, "clear");
  const picker = page.locator("section[aria-label=Hand] > div").last();
  for (const tile of ["2 man", "3 man", "4 man", "5 man", "6 man", "7 man", "6 pin", "7 pin", "8 pin", "3 sou", "4 sou", "8 sou", "8 sou"]) {
    await picker.getByRole("button", { name: tile, exact: true }).click();
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(300);
  await report(page, "13 tiles tapped in");
  await picker.getByRole("button", { name: "5 sou", exact: true }).click();
  await page.waitForTimeout(400);
  await report(page, "the 14th");
})()]);
await browser.close();
server.httpServer.close();
process.exit(0);
