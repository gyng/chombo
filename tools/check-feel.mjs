// How it feels: nothing jumps, tiles land and clean up after themselves, and the settings are respected.
//   npm run build && node tools/check-feel.mjs
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4416, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
async function open({ height = 844, ...options } = {}, before = "") {
  const page = await (await browser.newContext({ viewport: { width: 390, height }, isMobile: true, hasTouch: true, ...options })).newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => expect("no errors", String(error), ""));
  page.on("console", (m) => m.type() === "error" && expect("no errors", m.text(), ""));
  await page.addInitScript(`${before};
    window.shifts = []; window.knocks = 0; window.moves = 0; window.buzzes = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.shifts.push([e.value, e.hadRecentInput]); }).observe({ type: "layout-shift", buffered: true });
    const { start } = AudioBufferSourceNode.prototype; AudioBufferSourceNode.prototype.start = function (...a) { window.knocks++; return start.apply(this, a); };
    const { animate } = Element.prototype; Element.prototype.animate = function (...a) { if (this.closest("[data-loose]") || this.matches("[data-tile]") || this.inert) window.moves++; return animate.apply(this, a); };
    navigator.vibrate = () => { window.buzzes++; return true; };`);
  await page.goto("http://localhost:4416/?do=hand");
  await page.getByRole("button", { name: "Scan hand" }).waitFor();
  await page.waitForTimeout(500);
  return page;
}
const picker = (page) => page.locator("section[aria-label=Hand] button:not([aria-expanded])");
const type = async (page, names) => { for (const name of names) await picker(page).and(page.getByRole("button", { name, exact: true })).tap(); };
const shifted = (page, all = true) => page.evaluate((every) => { const sum = window.shifts.filter(([, own]) => every || !own).reduce((s, [v]) => s + v, 0); window.shifts = []; return sum; }, all);
const counts = (page) => page.evaluate(() => [window.moves > 0, window.knocks > 0, window.buzzes > 0]);

const checks = [
  async () => {
    const page = await open();
    const before = await shifted(page);
    expect("opening: nothing moves", before < 0.005 || before, true);
    const place = async () => Math.round((await picker(page).first().boundingBox()).y);
    const at = await place();
    await type(page, ["2 man", "3 man", "4 man", "5 man", "6 man", "7 man", "6 pin", "7 pin"]);
    expect("typing: the tiles to tap stay put", await place(), at);
    const typing = await shifted(page);
    expect("typing: nothing else moves", typing < 0.01 || typing, true);
    expect("typing: lands, clicks and buzzes", await counts(page), [true, true, true]);
    await page.waitForTimeout(900);
    expect("typing: every tile ends up flat", await page.locator("[data-loose]").evaluateAll((all) => all.filter((e) => e.style.zIndex !== "" || getComputedStyle(e).transform !== "none").length), 0);
    await page.getByRole("button", { name: "Clear" }).tap();
    expect("clear: tiles tumble off", await page.locator("[inert]").count() > 0, true);
    await page.waitForTimeout(1100);
    expect("clear: and leave nothing behind", await page.locator("[inert]").count(), 0);
  },
  async () => {
    const page = await open();
    await shifted(page);
    await page.getByRole("button", { name: "Simple" }).tap();
    await page.getByRole("button", { name: "Score", exact: true }).waitFor();
    await page.waitForTimeout(300);
    const late = await shifted(page, false);
    expect("scan: the page holds still when the tiles are found", late < 0.02 || late, true);
  },
  async () => {
    // As much as an iPhone shows between its browser's bars.
    const page = await open({ height: 664 });
    await page.getByRole("button", { name: "Called set" }).tap();
    await page.getByRole("button", { name: "Score", exact: true }).waitFor();
    await page.waitForTimeout(600);
    for (const from of [0, 120, 240]) {
      await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), from);
      // Directly, as from the top it is partly under the bottom bar.
      await page.locator("[data-hand] button").nth(3).evaluate((tile) => tile.click());
      await page.waitForTimeout(900);
      const [likely, bar, tile] = await Promise.all([page.getByRole("group", { name: "Likely tiles" }), page.locator("footer"), page.locator("[data-hand] button").nth(3)].map((e) => e.boundingBox()));
      expect(`swap from ${from}: likely tiles are clear of the bottom bar`, likely.y + likely.height <= bar.y, true);
      expect(`swap from ${from}: with the tapped tile still in view`, tile.y >= 0, true);
      await page.locator("[data-hand] button").nth(3).click();
    }
  },
  async () => {
    const page = await open({ reducedMotion: "reduce" });
    await type(page, ["2 man", "3 man"]);
    await page.getByRole("button", { name: "Clear" }).tap();
    expect("reduced motion: no movement, still clicks", await counts(page), [false, true, true]);
  },
  async () => {
    const page = await open();
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.getByRole("menuitem", { name: "Settings" }).tap();
    await page.getByRole("switch", { name: "Tile clicks and buzzes" }).tap();
    await page.getByRole("button", { name: "Done" }).tap();
    await page.goto("http://localhost:4416/?do=hand");
    await page.waitForTimeout(500);
    await type(page, ["2 man", "3 man"]);
    expect("switched off: silent, and still moves", await counts(page), [true, false, false]);
  },
];
await Promise.all(checks.map((check, i) => check().catch((error) => expect(`check ${i}`, error.message.slice(0, 400), ""))));
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
