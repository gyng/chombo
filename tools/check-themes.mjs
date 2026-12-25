// Every theme on the scoring screen, Settings and a game: readable, kept, and right from the first moment.
//   npm run build && node tools/check-themes.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4471, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
mkdirSync("runs/screens/themes", { recursive: true });
const axe = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
const open = async (how = {}, seed = {}, where = "?do=hand") => {
  const context = await browser.newContext({ viewport: { width: 393, height: 659 }, deviceScaleFactor: 2, serviceWorkers: "block", ...how });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => expect("no errors", String(error), ""));
  await page.addInitScript((seed) => { if (!sessionStorage.seeded) { sessionStorage.seeded = "yes"; Object.assign(localStorage, seed); } }, seed);
  await page.goto(`http://localhost:4471/${where}`);
  return page;
};
const openThemes = async (page) => {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Themes" }).click();
  await page.getByRole("dialog", { name: "Themes" }).waitFor();
};
const readable = async (page) => {
  await page.evaluate(axe);
  return page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations
    .flatMap(({ id, nodes }) => nodes.slice(0, 2).map(({ html, any }) => `${id}: ${any[0]?.message.slice(0, 120)} ${html.slice(0, 80)}`)));
};
const background = (page) => page.evaluate(() => getComputedStyle(document.querySelector("[data-is-root-theme=true]")).backgroundColor);

const checks = {
  async picking() {
    const page = await open();
    await openThemes(page);
    expect("System to begin with", await page.getByRole("radio", { name: "System" }).isChecked(), true);
    await page.waitForTimeout(500);
    await page.screenshot({ path: "runs/screens/themes/picker.png" });
    await page.getByRole("radio", { name: "Green felt" }).click();
    await page.waitForTimeout(600);
    expect("changes at once", await background(page), "rgb(12, 68, 48)");
    await page.screenshot({ path: "runs/screens/themes/picker-felt.png" });
    await page.getByRole("button", { name: "Done" }).click();
    await page.goto("http://localhost:4471/?do=hand");
    expect("kept", await background(page), "rgb(12, 68, 48)");
    await openThemes(page);
    for (const name of ["Sakura", "Dark", "Light"]) await page.getByRole("radio", { name, exact: true }).click(); // Faster than they can spread.
    await page.waitForTimeout(600);
    expect("quick changes end on the last", await background(page), "rgb(255, 255, 255)");
    // Changing again while the colors were still spreading used to crash the page.
    const lasted = await page.evaluate(async () => {
      const all = [...document.querySelectorAll("[role=dialog] [role=radio]")];
      for (let i = 0; i < 160; i++) { all[(i * 7) % all.length].click(); await new Promise((next) => setTimeout(next, 25)); }
      all.find((one) => /^Light/.test(one.textContent) || one.ariaLabel === "Light")?.click();
      return true;
    }).catch((error) => error.message);
    expect("survives restless fingers", lasted, true);
    await page.waitForTimeout(600);
    await page.getByRole("radio", { name: "Light", exact: true }).click();
    await page.waitForTimeout(600);
    await page.keyboard.press("ArrowRight", { delay: 80 });
    await page.waitForTimeout(600);
    expect("arrow keys work", await background(page), "rgb(17, 17, 17)");
    await page.context().close();
  },
  async system() {
    const page = await open({ colorScheme: "dark" });
    await page.getByRole("button", { name: "Scan hand" }).waitFor();
    expect("follows a dark phone", await background(page), "rgb(17, 17, 17)");
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForTimeout(200);
    expect("and changes with it", await background(page), "rgb(255, 255, 255)");
    await page.context().close();
    const light = await open({ colorScheme: "dark" }, { "chombo.theme": JSON.stringify({ id: "light", dark: false, paper: "#ffffff" }) });
    await light.getByRole("button", { name: "Scan hand" }).waitFor();
    expect("Light stays light on a dark phone", await background(light), "rgb(255, 255, 255)");
    await light.context().close();
    const broken = await open({}, { "chombo.theme": "oops" });
    await broken.getByRole("button", { name: "Scan hand" }).waitFor();
    expect("nonsense means System", await background(broken), "rgb(255, 255, 255)");
    await broken.context().close();
  },
  async early() {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("chombo.theme", JSON.stringify({ id: "felt", dark: true, paper: "#0c4430" })));
    await page.route("**/assets/index-*.js", () => {});
    await page.goto("http://localhost:4471/?do=hand", { waitUntil: "commit" });
    await page.locator(".shell").waitFor();
    expect("the right color before the script", await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), "rgb(12, 68, 48)");
    await context.close();
  },
};
const THEMES = { ios: "iPhone", android: "Android", paper: "Paper", sky: "Sky", mint: "Mint", midnight: "Midnight", plum: "Plum", coffee: "Coffee", felt: "Green felt", gate: "Red gate", sakura: "Sakura", arcade: "Arcade", kopitiam: "Kopitiam", pocket: "Pocket game", terminal: "Terminal" };
const each = async ([id, name, colorScheme = "light"]) => {
  const page = await open({ reducedMotion: "reduce", colorScheme });
  const file = colorScheme === "dark" ? `${id}-night` : id;
  await openThemes(page);
  await page.getByRole("radio", { name, exact: true }).click();
  await page.waitForTimeout(200);
  expect(`${name}: the picker is readable`, await readable(page), []);
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Simple" }).click();
  const score = page.getByRole("button", { name: "Score", exact: true });
  await score.waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `runs/screens/themes/${file}-check.png` });
  await score.click();
  await page.waitForTimeout(400);
  expect(`${name}: a score is readable`, await readable(page), []);
  await page.screenshot({ path: `runs/screens/themes/${file}.png` });
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("dialog", { name: "Settings" }).waitFor();
  await page.waitForTimeout(200);
  expect(`${name}: Settings are readable`, await readable(page), []);
  await page.screenshot({ path: `runs/screens/themes/${file}-settings.png` });
  await page.context().close();
};
const run = (name, work) => work().catch((error) => expect(name, String(error).slice(0, 400), ""));
const rest = [["ios", "iPhone", "dark"], ["android", "Android", "dark"], ...Object.entries(THEMES)];
await Promise.all([
  (async () => { for (const [name, check] of Object.entries(checks)) await run(name, check); })(),
  // Three at a time.
  ...[0, 1, 2].map(async () => { for (let next; (next = rest.shift()); ) await run(next[1], () => each(next)); }),
]);
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
