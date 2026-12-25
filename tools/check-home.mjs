// The home screen: every button leads where it says, the dragon never holds anything up, and it still works without one.
//   npm run build && node tools/check-home.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

mkdirSync("runs/screens/home", { recursive: true });
const server = await preview({ preview: { port: 4430, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11"] });
let failed = false;
const expect = (name, got, want = true) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
const open = async ({ width = 390, height = 664, saved = {}, before, ...options } = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: "block", ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.problems = [];
  page.on("pageerror", (error) => page.problems.push(String(error)));
  page.on("console", (m) => m.type() === "error" && page.problems.push(m.text()));
  await page.addInitScript((saved) => { if (!localStorage.length) for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value); }, saved);
  if (before) await page.addInitScript(before);
  await page.goto("http://localhost:4430/", { waitUntil: "commit" });
  return page;
};
const home = (page) => page.getByRole("navigation", { name: "Home" });
const entry = (page, name) => home(page).getByRole("button", { name });
const dragon = (page) => page.locator("[data-dragon=shown]");
const more = async (page, ...names) => {
  await entry(page, "More").tap();
  for (const name of names) await page.getByRole("menuitem", { name, exact: true }).tap();
};
const settings = (page) => more(page, "Settings");
const fancy = async (page) => { await settings(page); await page.getByRole("button", { name: "Change" }).tap(); };
const done = (page) => page.getByRole("button", { name: "Done" }).tap();
const buttons = (page) => home(page).getByRole("button").allInnerTexts();
const pick = async (page, label, option) => {
  await page.getByRole("combobox", { name: label, exact: true }).tap();
  await page.getByRole("option", { name: option, exact: true }).tap();
};
const table = (page) => page.getByRole("button", { name: "Scan hand" });

const checks = {
  async neverHeldUp() {
    const page = await open({ before: () => {
      window.long = [];
      new PerformanceObserver((list) => list.getEntries().forEach((e) => window.long.push(Math.round(e.duration)))).observe({ type: "longtask", buffered: true });
    } });
    await home(page).waitFor();
    expect("the menu does not wait for the dragon", await dragon(page).count(), 0);
    await dragon(page).waitFor();
    await page.waitForTimeout(1500);
    const longest = await page.evaluate(() => Math.max(0, ...window.long));
    expect("nothing holds the page up for a quarter of a second", longest < 250 || longest);
    expect("no errors on opening", page.problems, []);
  },
  async leadsSomewhere() {
    const page = await open({ before: () => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; } });
    await entry(page, "Score a hand").tap();
    await table(page).waitFor();
    await page.goBack();
    await home(page).waitFor();
    await more(page, "Yaku guide");
    await page.getByRole("dialog", { name: "Yaku guide" }).waitFor();
    await page.getByRole("button", { name: "Done" }).tap();
    await entry(page, "Scan with the camera").tap();
    await page.getByRole("dialog", { name: "Scan hand" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    expect("closing the camera leads back home", await home(page).count(), 1);
    await entry(page, "Keep score").tap();
    await page.getByRole("menuitem", { name: "East only" }).tap();
    await page.getByText("East 1").waitFor();
    await page.reload();
    await page.getByText("East 1").waitFor();
    expect("a game is still there after a reload", await home(page).count(), 0);
    await page.getByRole("button", { name: "Home" }).tap();
    await entry(page, "Back to the game").tap();
    await page.getByText("East 1").waitFor();
    expect("no errors on the way", page.problems, []);
  },
  async rules() {
    const page = await open();
    await settings(page);
    await pick(page, "Rules", "Hong Kong");
    await page.getByRole("button", { name: "Done" }).tap();
    expect("Hong Kong has no scoreboard or guide yet", await buttons(page), ["Score a hand", "", "More"]);
    await settings(page);
    await pick(page, "Rules", "American");
    await page.getByRole("button", { name: "Done" }).tap();
    expect("American hands come from a card", await buttons(page), ["Score a win", "More"]);
  },
  async looks() {
    const page = await open({ height: 844 });
    await dragon(page).waitFor();
    await fancy(page);
    for (const look of ["Realistic", "Vector tube", "Black glass", "CRT", "Pixel art"]) {
      await pick(page, "Dragon", look);
      await page.waitForTimeout(900);
    }
    for (const color of ["Crimson", "Ocean"]) await pick(page, "Dragon colors", color);
    await pick(page, "Dragon mood", "Wild");
    const shape = () => page.locator("h1 span").evaluateAll((all) => [...new Set(all.map((e) => getComputedStyle(e).getPropertyValue("--shape")))].join(" "));
    const shapes = [];
    for (const title of ["Circle", "Grid", "Triangle", "Line", "Mixed", "Square"]) { await pick(page, "Title pixels", title); shapes.push(await shape()); }
    expect("every title shape", shapes, ["20", "40", "60", "80", "1 20 40 60 80", "1"]);
    await done(page);
    await done(page);
    await page.getByRole("heading", { name: "Chombo" }).tap();
    expect("pressing the title changes its shape", await shape(), "20");
    await page.reload();
    await dragon(page).waitFor();
    expect("remembered", await page.evaluate(() => { const { look, colors, energy } = JSON.parse(localStorage["chombo.dragon"]); return [look, colors, energy, localStorage["chombo.title"]]; }), ["sprite", "ocean", "wild", "circle"]);
    expect("no errors in any look", page.problems, []);
  },
  async plays() {
    const page = await open({ height: 844 });
    await dragon(page).waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "runs/screens/home/portrait.png" });
    const seed = () => page.evaluate(() => JSON.parse(localStorage["chombo.dragon"] ?? "{}").seed);
    for (const move of ["Breathe fire", "Catch a tile", "Scatter tiles", "Loop the loop", "Whirl", "Nap", "New dragon"]) {
      await more(page, "Dragon", move);
      await page.waitForTimeout(500);
    }
    expect("a new dragon is kept", Number.isInteger(await seed()));
    // Tap a grid of places, hold one, and swipe.
    for (const [x, y] of [[60, 200], [200, 260], [200, 340], [330, 420], [120, 480]]) await page.touchscreen.tap(x, y);
    await page.mouse.move(200, 300); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.mouse.move(60, 300); await page.mouse.down(); await page.mouse.move(340, 320, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(800);
    expect("no errors from playing", page.problems, []);
    expect("still drawing", (await page.locator("[data-dragon]").getAttribute("data-pace"))?.split(" ")[0] > 5);
  },
  async calm() {
    const page = await open({ reducedMotion: "reduce" });
    await dragon(page).waitFor();
    await page.waitForTimeout(800);
    const first = await page.screenshot();
    await page.waitForTimeout(1500);
    expect("reduced motion: nothing moves", first.equals(await page.screenshot()));
  },
  async without() {
    const page = await open({ before: () => { delete HTMLCanvasElement.prototype.transferControlToOffscreen; } });
    await page.locator("[data-dragon=broken]").waitFor();
    expect("a picture without a live dragon", await page.locator("[data-still=true]").evaluate(async (e) => {
      const picture = Object.assign(new Image(), { src: getComputedStyle(e).backgroundImage.slice(5, -2) });
      await picture.decode();
      return picture.naturalWidth;
    }), 195);
    await page.screenshot({ path: "runs/screens/home/without.png" });
    await more(page, "Yaku guide");
    await page.getByRole("dialog", { name: "Yaku guide" }).waitFor();
  },
  async fits() {
    for (const [width, height] of [[320, 568], [390, 664], [844, 390], [568, 320], [1280, 800]]) {
      const page = await open({ width, height, isMobile: width < 900 });
      await dragon(page).waitFor();
      await page.waitForTimeout(1300);
      const faults = await page.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(), title = box(document.querySelector("h1")), out = [];
        for (const button of document.querySelectorAll("main button")) {
          const { left, right, top, bottom } = box(button);
          if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) out.push(`${button.innerText} is cut off`);
          if (left < title.right && right > title.left && top < title.bottom && bottom > title.top) out.push(`${button.innerText} covers the title`);
          if (bottom - top < 40) out.push(`${button.innerText} is only ${bottom - top} tall`);
        }
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push("scrolls");
        return out;
      });
      expect(`fits ${width} by ${height}`, faults, []);
      await page.screenshot({ path: `runs/screens/home/${width}.png` });
      await more(page, "Dragon");
      await page.getByRole("menuitem", { name: "Nap" }).waitFor();
      await page.waitForTimeout(300);
      // Where there is no room for them all, they scroll.
      if (height < 350) await page.getByRole("menuitem").last().scrollIntoViewIfNeeded();
      const cut = await page.getByRole("menuitem").evaluateAll((all) => all.filter((e, i) => { if (innerHeight < 350 && i < all.length - 1) return false; const { left, right, top, bottom } = e.getBoundingClientRect(); return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight; }).map((e) => e.innerText));
      expect(`the submenu fits ${width} by ${height}`, cut, []);
      await page.screenshot({ path: `runs/screens/home/${width}-more.png` });
      await page.context().close();
    }
  },
  async accessible() {
    const page = await open({ reducedMotion: "reduce" });
    await dragon(page).waitFor();
    await page.evaluate(readFileSync("node_modules/axe-core/axe.min.js", "utf8"));
    expect("accessible", await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html.slice(0, 120)}`)), []);
  },
};
const names = Object.keys(checks);
// The first by itself, because it measures time. Then a few at once.
for (const group of [names.slice(0, 1), names.slice(1, 5), names.slice(5)])
  await Promise.all(group.map((name) => checks[name]().catch((error) => expect(name, error.message.slice(0, 500), ""))));
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
