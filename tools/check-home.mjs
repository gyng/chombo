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
const opened = new Map();
const openFor = (check) => async ({ width = 390, height = 664, saved = {}, before, ...options } = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: "block", ...options });
  opened.set(check, [...(opened.get(check) ?? []), context]);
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
const settings = (page) => entry(page, "Settings").tap();
const tame = async (page) => { await entry(page, "Dragon").tap(); await page.getByRole("region", { name: "Dragon" }).waitFor(); };
const done = (page) => page.getByRole("button", { name: "Done" }).tap();
const buttons = (page) => home(page).getByRole("button").allInnerTexts();
const pick = async (page, label, option) => {
  await page.getByRole("combobox", { name: label, exact: true }).tap();
  await page.getByRole("option", { name: option, exact: true }).tap();
};
const table = (page) => page.getByRole("button", { name: "Scan hand" });

const checks = {
  async neverHeldUp(open) {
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
  async wakes(open) {
    for (const [width, height] of [[390, 664], [320, 568], [844, 390]]) {
      const page = await open({ width, height });
      const waking = page.locator("[data-waking]");
      // As if the phone were slow.
      await page.route("**/faces.webp", async (route) => { await new Promise((next) => setTimeout(next, 2000)); await route.continue(); });
      await page.reload({ waitUntil: "commit" });
      await home(page).waitFor();
      await page.waitForTimeout(1000);
      expect(`${width}: something moves while the dragon wakes`, [await waking.isVisible(), await dragon(page).count()], [true, 0]);
      const under = await waking.evaluate((e) => {
        const { top, bottom } = e.getBoundingClientRect(), menu = document.querySelector("nav").getBoundingClientRect(), title = document.querySelector("h1").getBoundingClientRect();
        return top > title.bottom && (bottom < menu.top || innerHeight < 500);
      });
      expect(`${width}: clear of the title and the menu`, under);
      await page.screenshot({ path: `runs/screens/home/waking-${width}.png` });
      await dragon(page).waitFor();
      await page.waitForTimeout(700);
      expect(`${width}: and leaves when it is here`, await waking.isVisible(), false);
      await page.context().close();
    }
  },
  async leadsSomewhere(open) {
    const page = await open({ before: () => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; } });
    await entry(page, "Score a hand").tap();
    await table(page).waitFor();
    await page.goBack();
    await home(page).waitFor();
    await entry(page, "Reference").tap();
    await page.getByRole("dialog", { name: "Reference" }).waitFor();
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
  async rules(open) {
    const page = await open();
    await settings(page);
    await pick(page, "Rules", "Hong Kong");
    await page.getByRole("button", { name: "Done" }).tap();
    expect("Hong Kong has no scoreboard or guide yet", await buttons(page), ["Score a hand", "", "Play mahjong", "Wins", "Dragon", "Settings"]);
    await settings(page);
    await pick(page, "Rules", "American");
    await page.getByRole("button", { name: "Done" }).tap();
    expect("American hands come from a card", await buttons(page), ["Score a win", "Play mahjong", "Wins", "Dragon", "Settings"]);
  },
  async looks(open) {
    const page = await open({ height: 844 });
    await dragon(page).waitFor();
    await tame(page);
    for (const look of ["Vector tube", "Black glass", "CRT", "Pixel art", "Realistic"]) {
      await pick(page, "Look", look);
      await page.waitForTimeout(900);
    }
    for (const color of ["Crimson", "Ocean"]) await pick(page, "Colors", color);
    await pick(page, "Mood", "Wild");
    await page.waitForTimeout(900);
    await page.screenshot({ path: "runs/screens/home/taming.png" });
    await done(page);
    await settings(page);
    const shape = () => page.locator("h1 span").evaluateAll((all) => [...new Set(all.map((e) => getComputedStyle(e).getPropertyValue("--shape")))].join(" "));
    const shapes = [];
    for (const title of ["Circle", "Grid", "Triangle", "Line", "Mixed", "Square"]) { await pick(page, "Title pixels", title); shapes.push(await shape()); }
    expect("every title shape", shapes, ["20", "40", "60", "80", "1 20 40 60 80", "1"]);
    await done(page);
    await page.getByRole("heading", { name: "Chombo" }).tap();
    expect("pressing the title changes its shape", await shape(), "20");
    await page.reload();
    await dragon(page).waitFor();
    expect("remembered", await page.evaluate(() => { const { look, colors, energy } = JSON.parse(localStorage["chombo.dragon"]); return [look, colors, energy, localStorage["chombo.title"]]; }), ["real", "ocean", "wild", "circle"]);
    expect("no errors in any look", page.problems, []);
  },
  async plays(open) {
    const page = await open({ height: 844 });
    await dragon(page).waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "runs/screens/home/portrait.png" });
    const seed = () => page.evaluate(() => JSON.parse(localStorage["chombo.dragon"] ?? "{}").seed);
    await tame(page);
    for (const move of ["Breathe fire", "Catch a tile", "Scatter tiles", "Loop the loop", "Whirl", "Nap", "New dragon"]) {
      await page.getByRole("button", { name: move, exact: true }).tap();
      await page.waitForTimeout(500);
    }
    expect("a new dragon is kept", Number.isInteger(await seed()));
    // One breath may miss, when a tile is not near enough to be drawn in.
    const burnt = () => page.evaluate(() => Number(document.querySelector("[data-dragon]").dataset.burnt ?? 0));
    for (let i = 0; i < 4 && (await burnt()) === 0; i++) {
      await page.getByRole("button", { name: "Breathe fire", exact: true }).tap();
      await page.waitForTimeout(2500);
    }
    expect("its breath burns tiles", (await burnt()) > 0);
    await done(page);
    // Tap a grid of places, hold one, and swipe.
    for (const [x, y] of [[60, 200], [200, 260], [200, 340], [330, 420], [120, 480]]) await page.touchscreen.tap(x, y);
    await page.mouse.move(200, 300); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.mouse.move(60, 300); await page.mouse.down(); await page.mouse.move(340, 320, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(800);
    expect("no errors from playing", page.problems, []);
    expect("still drawing", (await page.locator("[data-dragon]").getAttribute("data-pace"))?.split(" ")[0] > 5);
  },
  async eats(open) {
    const page = await open({ height: 844, saved: { "chombo.dragon": JSON.stringify({ look: "sprite", colors: "jade", energy: "wild", seed: 7 }) } });
    await dragon(page).waitFor();
    expect("pixel art nobody chose becomes realistic", await page.locator("[data-look]").first().getAttribute("data-look"), "real");
    await page.waitForFunction(() => Number(document.querySelector("[data-bites]")?.dataset.bites) >= 2, null, { timeout: 45000 });
    expect("it eats what drifts past its mouth", true);
    expect("no errors from eating", page.problems, []);
  },
  async carried(open) {
    const page = await open({ height: 844, saved: { "chombo.dragon": JSON.stringify({ look: "real", colors: "jade", energy: "calm", seed: 7, chosen: true }) } });
    await dragon(page).waitFor();
    await page.waitForTimeout(2500);
    const fed = () => page.evaluate(() => Number(document.querySelector("[data-dragon]").dataset.fed ?? 0));
    // Tiles drift, so feel around until one is in hand.
    const inHand = () => page.locator("[data-held]").count();
    const places = [30, 75, 120, 280, 325, 365].flatMap((x) => [140, 190, 240, 290, 340, 390, 440, 490, 540].map((y) => [x, y])).sort(() => Math.random() - 0.5);
    let caught = false;
    for (const [x, y] of places) {
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x < 200 ? x + 45 : x - 45, y, { steps: 3 });
      await page.waitForTimeout(120);
      caught = (await inHand()) > 0;
      if (caught) break;
      await page.mouse.up();
    }
    expect("a floating tile can be picked up", caught);
    await page.screenshot({ path: "runs/screens/home/held.png" });
    const before = await fed();
    for (let y = 200; y <= 460 && (await fed()) === before; y += 40) for (const x of [90, 150, 210, 270, 330]) { await page.mouse.move(x, y, { steps: 2 }); await page.waitForTimeout(40); }
    await page.waitForTimeout(700);
    expect("carried to its mouth, it is eaten without letting go", (await fed()) > before);
    await page.mouse.up();
    expect("and the hand is empty", await inHand(), 0);
    expect("no errors from carrying", page.problems, []);
  },
  async calm(open) {
    const page = await open({ reducedMotion: "reduce" });
    await dragon(page).waitFor();
    await page.waitForTimeout(800);
    const first = await page.screenshot();
    await page.waitForTimeout(1500);
    expect("reduced motion: nothing moves", first.equals(await page.screenshot()));
  },
  async without(open) {
    const page = await open({ before: () => { delete HTMLCanvasElement.prototype.transferControlToOffscreen; } });
    await page.locator("[data-dragon=broken]").waitFor();
    expect("a picture without a live dragon", await page.locator("[data-still=true]").evaluate(async (e) => {
      const picture = Object.assign(new Image(), { src: getComputedStyle(e).backgroundImage.slice(5, -2) });
      await picture.decode();
      return picture.naturalWidth;
    }) >= 195);
    await page.screenshot({ path: "runs/screens/home/without.png" });
    await entry(page, "Reference").tap();
    await page.getByRole("dialog", { name: "Reference" }).waitFor();
  },
  async fits(open) {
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
          if (button.scrollWidth > button.clientWidth + 1) out.push(`${button.innerText} does not fit`);
          if (bottom - top < 40) out.push(`${button.innerText} is only ${bottom - top} tall`);
        }
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push("scrolls");
        return out;
      });
      expect(`fits ${width} by ${height}`, faults, []);
      await page.screenshot({ path: `runs/screens/home/${width}.png` });
      await entry(page, "Keep score").tap();
      await page.getByRole("menuitem", { name: "East only" }).waitFor();
      await page.waitForTimeout(300);
      const cut = await page.getByRole("menuitem").evaluateAll((all) => all.filter((e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight; }).map((e) => e.innerText));
      expect(`the menu fits ${width} by ${height}`, cut, []);
      await page.screenshot({ path: `runs/screens/home/${width}-more.png` });
      await page.keyboard.press("Escape");
      await entry(page, "Dragon").tap();
      const panel = page.getByRole("region", { name: "Dragon" });
      await panel.waitFor();
      const wrong = await panel.evaluate((e) => {
        const { left, right, top, bottom } = e.getBoundingClientRect(), out = [];
        if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) out.push("the panel is cut off");
        if (e.scrollWidth > e.clientWidth) out.push("the panel scrolls sideways");
        for (const b of e.querySelectorAll("button")) if (b.scrollWidth > b.clientWidth + 1) out.push(`${b.innerText} does not fit`);
        return out;
      });
      expect(`the dragon's options fit ${width} by ${height}`, wrong, []);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `runs/screens/home/${width}-dragon.png` });
      await page.context().close();
    }
  },
  async accessible(open) {
    const page = await open({ reducedMotion: "reduce" });
    await dragon(page).waitFor();
    await page.evaluate(readFileSync("node_modules/axe-core/axe.min.js", "utf8"));
    expect("accessible", await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html.slice(0, 120)}`)), []);
  },
};
// Name some to run only those.
const names = Object.keys(checks).filter((name) => process.argv.length < 3 || process.argv.includes(name));
// The first by itself, because it measures time. Then three at once, closing each when done, because every dragon left open slows the others.
const run = async (name) => {
  await checks[name](openFor(name)).catch((error) => expect(name, error.message.slice(0, 500), ""));
  await Promise.all((opened.get(name) ?? []).map((context) => context.close().catch(() => {})));
};
if (names[0] === "neverHeldUp") await run(names.shift());
await Promise.all([1, 2, 3].map(async () => { while (names.length) await run(names.shift()); }));
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
