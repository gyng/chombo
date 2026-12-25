// Double ron, draws, the winning hand on the win screen, and the gallery, in a hidden browser. Build first.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4438, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
mkdirSync("runs/screens/endings", { recursive: true });
let failed = 0;
const expect = (what, got, wanted) => {
  const ok = JSON.stringify(got) === JSON.stringify(wanted);
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", what, ok ? "" : `\n     got ${JSON.stringify(got)}\n  wanted ${JSON.stringify(wanted)}`);
};
const NAMES = '["Aki","Ben","Chie","Dan"]';
const open = async (stored = {}, [width, height] = [390, 780], session = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await context.addInitScript(([local, own]) => {
    if (sessionStorage.getItem("started")) return;
    sessionStorage.setItem("started", "yes");
    for (const [key, value] of Object.entries(local)) localStorage.setItem(key, value);
    for (const [key, value] of Object.entries(own)) sessionStorage.setItem(key, value);
  }, [{ "chombo.names": NAMES, "chombo.voice": "off", ...stored }, session]);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => { failed++; console.log("FAIL", error); });
  await page.goto("http://localhost:4438/?do=hand");
  return { page, tap: (name, at = page) => at.getByRole("button", { name, exact: true }).click(), seat: (n) => page.locator(`[data-player="${n}"]`) };
};
const GAME = { lastRound: 1, points: [24000, 25000, 25000, 25000], roundWind: 0, dealer: 0, honba: 1, sticks: 1, riichi: [true, false, false, false], change: null, over: false, id: "g" };
const points = async (page) => { await page.waitForTimeout(1700); return page.locator("section[aria-label=Game] li button[aria-haspopup]").allInnerTexts(); };
/** Anything that sticks out of the screen, or out of its row. */
const outside = (page, selector) => page.locator(selector).evaluateAll((all) => all.filter((e) => {
  const { left, right, top, bottom } = e.getBoundingClientRect();
  return left < -0.5 || right > innerWidth + 0.5 || top < 0 || bottom > innerHeight + 0.5;
}).length);
const type = async (page, tiles) => { for (const name of tiles) await page.locator("[data-at]").and(page.getByRole("button", { name, exact: true })).click(); };

const checks = {
  /** A standard iPhone in Safari, with its bars showing. */
  async "the keys fit an iPhone"() {
    for (const [width, height] of [[393, 659], [402, 681]]) {
      const { page } = await open({}, [width, height]);
      const fits = () => page.evaluate(() => {
        const bar = document.querySelector("footer").getBoundingClientRect().top, keys = [...document.querySelectorAll("[data-at]")].map((e) => e.getBoundingClientRect());
        return [keys.length, keys.every(({ top, bottom, left, right }) => top >= 0 && bottom <= bar && left >= 0 && right <= innerWidth), scrollY < 3];
      });
      // Pressed without Playwright's own scrolling.
      const press = (name) => page.locator("[data-at]").and(page.getByRole("button", { name, exact: true })).evaluate((e) => e.click());
      const into = async (tab) => { await page.getByRole("radio", { name: tab, exact: true }).evaluate((e) => e.click()); await page.waitForTimeout(500); };
      await page.waitForTimeout(500);
      expect(`${width}: empty`, await fits(), [37, true, true]);
      for (const name of ["Red", "White"]) { await into("Pon"); await press(name); }
      await page.waitForTimeout(500);
      expect(`${width}: two called sets`, await fits(), [37, true, true]);
      await into("Dora");
      expect(`${width}: adding dora`, await fits(), [37, true, true]);
      // Scored: no scrolling between the hand, how it was won and the points.
      await into("Hand");
      await page.getByRole("button", { name: "Clear" }).click();
      await page.getByRole("button", { name: "Simple" }).click();
      await page.getByRole("button", { name: "Score", exact: true }).click();
      await page.waitForTimeout(900);
      const shown = () => page.evaluate(() => {
        const bar = document.querySelector("footer").getBoundingClientRect().top;
        const seen = (e) => { const { top, bottom } = e.getBoundingClientRect(); return top >= 0 && bottom <= bar; };
        return [seen(document.querySelector("[data-hand]")), ...["Won by", "Seat wind", "Round wind", "Riichi"].map((name) => seen(document.querySelector(`[aria-label="${name}"]`))), scrollY < 3];
      });
      expect(`${width}: scored, all in view`, await shown(), Array(6).fill(true));
      await page.getByRole("button", { name: "Add dora indicator" }).click();
      await page.waitForTimeout(700);
      expect(`${width}: dora keys fit`, (await fits()).slice(0, 2), [37, true]);
      await press("4 pin");
      expect(`${width}: the keys go away after one`, await page.locator("[data-at]").count(), 0);
      expect(`${width}: the indicator is kept`, await page.getByRole("button", { name: /^4 pin/ }).count() > 0, true);
      await page.getByRole("button", { name: "Show photo" }).click();
      expect(`${width}: the photo comes back`, await page.getByText("In your photo").count(), 1);
      await page.getByRole("button", { name: "Hide photo" }).click();
      expect(`${width}: and goes`, await page.getByText("In your photo").count(), 0);
      await page.context().close();
    }
  },
  async "mute"() {
    const { page, tap } = await open({ "chombo.voice": "anime" });
    // Listen in on whatever reaches the speakers.
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (to, ...rest) {
        if (to instanceof AudioDestinationNode) connect.call(this, window.ear = this.context.createAnalyser());
        return connect.call(this, to, ...rest);
      };
    });
    await page.goto("http://localhost:4438/?do=hand");
    const loudest = () => page.evaluate(async () => {
      const heard = new Float32Array(2048);
      let most = 0;
      for (const until = performance.now() + 1500; performance.now() < until; await new Promise((done) => setTimeout(done, 20))) {
        window.ear.getFloatTimeDomainData(heard);
        most = Math.max(most, ...heard.map(Math.abs));
      }
      return most;
    });
    const pressed = () => page.getByRole("button", { name: "Mute" }).last().getAttribute("aria-pressed");
    await page.getByRole("button", { name: "Menu" }).click(); await page.getByRole("menuitem", { name: "Settings" }).click(); await tap("Win gallery");
    await page.getByRole("button", { name: "Play Inferno" }).click();
    const stage = page.locator("[data-part]");
    await stage.waitFor(); await page.waitForTimeout(1500);
    expect("a win makes a noise", await loudest() > 0.02, true);
    await tap("Mute", stage); await page.waitForTimeout(200);
    expect("until it is muted", [await loudest() < 0.001, await pressed(), await stage.count()], [true, "true", 1]);
    await stage.getByRole("button", { name: "Done" }).waitFor(); await page.waitForTimeout(600);
    await tap("Mute", stage); await tap("Mute", stage);
    expect("the button never closes the win", await stage.count(), 1);
    await page.reload();
    expect("still muted next time", await pressed(), "true");
    for (const [width, height] of [[320, 568], [390, 780], [844, 390]]) {
      await page.setViewportSize({ width, height });
      for (const where of ["?do=hand", ""]) {
        await page.evaluate(() => sessionStorage.setItem("chombo.busy", ""));
        await page.goto(`http://localhost:4438/${where}`);
        const mute = page.getByRole("button", { name: "Mute" });
        await mute.click({ trial: true });
        expect(`${width}: fits ${where || "home"}`, [await outside(page, "header button, main > button, nav button"), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)], [0, true]);
        await page.screenshot({ path: `runs/screens/endings/mute-${width}-${where ? "hand" : "home"}.png` });
      }
    }
  },
  async "double ron"() {
    const { page, tap, seat } = await open({ "chombo.game": JSON.stringify([GAME]), "chombo.by": '"worth"' });
    const count = async (han, fu) => { await tap(han); await tap(fu); };
    await tap("Win"); await tap("Won", seat(2)); await tap("Threw it", seat(3));
    expect("no second winner before the first is scored", await page.getByRole("button", { name: "Add winner" }).isDisabled(), true);
    await page.getByRole("radio", { name: "Han and fu" }).click();
    await count("2", "30");
    expect("honba is in the first", (await page.locator("footer").innerText()).includes("2,300"), true);
    await tap("Add winner");
    expect("asks who else", (await page.locator("footer").innerText()).includes("Who else won?"), true);
    expect("only the other two can have", [await seat(2).getByRole("button", { name: "Won" }).isDisabled(), await seat(3).getByRole("button", { name: "Threw it" }).isDisabled()], [true, true]);
    await page.screenshot({ path: "runs/screens/endings/who-else.png" });
    await tap("Cancel");
    expect("cancel goes back to the first", (await page.locator("footer").innerText()).includes("2,300"), true);
    await tap("Add winner"); await tap("Won", seat(0));
    await count("3", "40");
    await page.screenshot({ path: "runs/screens/endings/second.png" });
    await tap("Record");
    await page.locator("[data-moment=wins][data-part=end]").waitFor();
    await page.waitForTimeout(500);
    const names = await page.locator("[data-moment] li strong").allInnerTexts();
    // Aki is next after Dan, so the honba and both sticks move over to them.
    expect("soonest after the discarder comes first, with the extras", names, ["Aki", "9,000", "Chie", "2,000"]);
    await tap("Done");
    expect("everybody is paid", await points(page), ["33,000", "25,000", "27,000", "15,000"]);
    expect("a winning dealer stays", (await page.locator("section[aria-label=Game]").innerText()).includes("2 honba"), true);
    await tap("Game options"); await page.getByRole("menuitem", { name: "Undo" }).click();
    expect("one undo takes both back", await points(page), ["24,000", "25,000", "25,000", "25,000"]);
  },
  async "double ron with tiles"() {
    const { page, tap, seat } = await open({ "chombo.game": JSON.stringify([{ ...GAME, riichi: [false, false, false, false], points: [25000, 25000, 25000, 25000], sticks: 0 }]) });
    await tap("Win"); await tap("Won", seat(1)); await tap("Threw it", seat(0));
    const first = ["2 man", "3 man", "4 man", "2 pin", "3 pin", "4 pin", "5 pin", "5 pin", "6 sou", "7 sou", "8 sou", "3 sou", "4 sou", "5 sou"];
    await type(page, first);
    await tap("Add winner"); await tap("Won", seat(3));
    expect("starts with no tiles", await page.locator("[data-hand] [data-loose]").count(), 0);
    await type(page, ["White", "White", "White", "1 man", "2 man", "3 man", "9 pin", "9 pin", "7 man", "8 man", "9 man", "3 sou", "4 sou", "5 sou"]);
    await tap("Record");
    await page.locator("[data-moment=wins][data-part=end]").waitFor();
    await page.waitForTimeout(900);
    expect("both hands are shown", await page.locator("[data-moment] [role=img]").count(), 2);
    expect("and fit", await outside(page, "[data-moment] li, [data-moment] [role=img] img"), 0);
    await page.screenshot({ path: "runs/screens/endings/double.png" });
  },
  async "a draw and an abort"() {
    const { page, tap, seat } = await open({ "chombo.game": JSON.stringify([GAME]) });
    await tap("Draw"); await tap("Tenpai", seat(2));
    await tap("Add tiles");
    const sheet = page.getByRole("dialog", { name: "Tenpai hands" });
    const add = async (names) => { for (const name of names) await sheet.locator("[data-at]").and(page.getByRole("button", { name, exact: true })).click(); };
    await sheet.getByRole("radio", { name: "Chie" }).click();
    await add(["White", "White", "4 man", "5 man"]);
    expect("knows the wait, without the called sets", await sheet.getByRole("status").getByRole("img").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label"))), ["3 man", "6 man"]);
    await sheet.getByRole("radio", { name: "Aki" }).click();
    await add(["1 man", "9 man"]);
    await page.screenshot({ path: "runs/screens/endings/tenpai-sheet.png" });
    await tap("Done", sheet); await tap("Record draw");
    await page.locator("[data-moment=draw][data-part=end]").waitFor();
    await page.waitForTimeout(500);
    expect("who was ready, and what it moved", (await page.locator("[data-moment] li").allInnerTexts()).map((text) => text.match(/[+−±][\d,]+/)[0]), ["+1,500", "−1,500", "+1,500", "−1,500"]);
    await page.waitForTimeout(900);
    expect("shows the hand that was entered, and not half a hand", await page.locator("[data-moment] [role=img]").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label"))), ["4 man, 5 man, White, White, waiting on 3 man, 6 man"]);
    await page.screenshot({ path: "runs/screens/endings/draw.png" });
    await tap("Done");
    expect("points moved", await points(page), ["25,500", "23,500", "26,500", "23,500"]);
    await tap("Game options"); await page.getByRole("menuitem", { name: "Aborted hand" }).click();
    await page.locator("[data-moment=abort][data-part=end]").waitFor();
    await page.screenshot({ path: "runs/screens/endings/abort.png" });
    await tap("Done");
    expect("another honba", (await page.locator("section[aria-label=Game]").innerText()).includes("3 honba"), true);
  },
  async "hands on the win screen"() {
    for (const [width, height] of [[320, 568], [844, 390]]) {
      const kan = (kind) => ({ type: "openKan", tiles: Array.from({ length: 4 }, () => ({ kind, red: false })) });
      const pair = { kind: 4, red: false };
      const draft = { sets: 4, concealed: [pair, { ...pair }], winning: 1, melds: [31, 32, 33, 10].map(kan), dora: [], ura: [], win: "ron", seatWind: 0, roundWind: 0, riichi: "none", ippatsu: false, lastTile: false, afterKan: false, robbedKan: false, firstTurn: false, honba: 0, riichiSticks: 0, flowers: [], animals: [], lastOfKind: false, repeats: 0, dealerDiscarded: false, cardValue: 25, jokerless: false };
      const { page, tap } = await open({}, [width, height], { "chombo.hand": JSON.stringify({ id: "riichi", draft }) });
      await tap("Show win");
      await page.locator("[data-tier]").waitFor(); await page.waitForTimeout(400);
      await tap("Skip"); await page.locator("[data-part=end]").waitFor(); await page.waitForTimeout(1200);
      expect(`${width}: all 18 tiles are there`, await page.locator("[data-tier] [role=img] img").count(), 18);
      expect(`${width}: and on the screen`, await outside(page, "[data-tier] [role=img] img"), 0);
      const clash = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const hand = box("[data-tier] [role=img]"), total = box("[data-tier] [role=status]"), button = [...document.querySelectorAll("[data-tier] button")].at(-1).getBoundingClientRect();
        const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        return [hits(hand, total), hits(hand, button)];
      });
      expect(`${width}: clear of the points and the button`, clash, [false, false]);
      await page.screenshot({ path: `runs/screens/endings/kans-${width}.png` });
    }
  },
  async "wacky styles"() {
    const { page, tap } = await open();
    await tap("Menu"); await page.getByRole("menuitem", { name: "Settings" }).click(); await tap("Win gallery");
    await page.getByRole("radio", { name: "16,000" }).click();
    const played = [];
    for (const title of ["Cow abduction", "Giant duck", "Moon launch", "Old computer", "Slideshow", "Airbrushed wolves", "Good morning", "Vault heist", "Monster attack", "Soap opera"]) {
      await tap(`Play ${title}`);
      await page.locator("[data-tier]").waitFor();
      played.push(await page.locator("[data-tier]").getAttribute("data-style"));
      await page.waitForTimeout(500); await tap("Skip");
      await page.locator("[data-part=end]").waitFor(); await page.waitForTimeout(500);
      await page.locator("[data-tier]").getByRole("button", { name: "Done" }).click();
      await page.locator("[data-tier]").waitFor({ state: "detached" });
    }
    expect("every wacky style plays", played, ["cows", "duck", "rocket", "desktop", "slides", "wolf", "roses", "heist", "kaiju", "soap"]);
  },
  async "eight seconds at most"() {
    // As many yaku as a hand of simples can have.
    const tile = (kind) => ({ kind, red: false }), runs = [1, 2, 3, 1, 2, 3, 13, 14, 15, 13, 14, 15, 22];
    const draft = { sets: 4, concealed: [...runs, 22].map(tile), winning: 0, melds: [], dora: [1, 12].map(tile), ura: [2, 21].map(tile), win: "tsumo", seatWind: 1, roundWind: 0, riichi: "riichi", ippatsu: true, lastTile: true, afterKan: false, robbedKan: false, firstTurn: false, honba: 0, riichiSticks: 0, flowers: [], animals: [], lastOfKind: false, repeats: 0, dealerDiscarded: false, cardValue: 25, jokerless: false };
    for (const [width, height] of [[390, 780], [320, 568]]) {
      const { page, tap } = await open({ "chombo.voice": "yakuza", "chombo.style": "neon" }, [width, height], { "chombo.hand": JSON.stringify({ id: "riichi", draft }) });
      await tap("Show win");
      await page.locator("[data-tier]").waitFor();
      const took = await page.evaluate(() => new Promise((done) => {
        const from = performance.now(), look = () => (document.querySelector("[data-tier][data-part=end]") ? done((performance.now() - from) / 1000) : setTimeout(look, 30));
        look();
      }));
      const lines = await page.locator("[data-tier] ol li").count();
      expect(`${width}: ${lines} yaku in ${took.toFixed(1)} seconds`, [lines >= 7, took <= 8], [true, true]);
      await page.waitForTimeout(1200);
      const apart = await page.evaluate(() => document.querySelector("[data-tier] [role=img]").getBoundingClientRect().top - document.querySelector("[data-tier] [role=status]").getBoundingClientRect().bottom);
      expect(`${width}: the points stay clear of the hand`, apart >= 0, true);
      await page.screenshot({ path: `runs/screens/endings/long-${width}.png` });
    }
  },
  async "small screens"() {
    for (const [width, height] of [[320, 568], [844, 390]]) {
      const { page, tap } = await open({ "chombo.names": '["Bartholomew the 3","Ben","Chie","Dan"]' }, [width, height]);
      await tap("Menu"); await page.getByRole("menuitem", { name: "Settings" }).click(); await tap("Win gallery");
      await page.locator("img[src*=wins]").nth(17).waitFor();
      expect(`${width}: every picture loads`, await page.locator("img[src*=wins]").evaluateAll(async (all) => {
        for (const image of all) { image.loading = "eager"; await image.decode().catch(() => {}); }
        return [all.length, all.filter((image) => image.naturalWidth === 300).length];
      }), [18, 18]);
      await page.screenshot({ path: `runs/screens/endings/gallery-${width}.png` });
      for (const [title, kind] of [["Double ron", "wins"], ["Exhaustive draw", "draw"]]) {
        await tap(`Play ${title}`);
        await page.locator(`[data-moment=${kind}]`).waitFor(); await tap("Skip");
        await page.locator("[data-part=end]").waitFor(); await page.waitForTimeout(300);
        // However long that takes on a busy computer.
        await page.waitForFunction(() => document.querySelector("[data-moment]").getAnimations({ subtree: true }).every((one) => one.playState !== "running"));
        expect(`${width}: ${title} fits`, await outside(page, "[data-moment] li, [data-moment] [role=img] img, [data-moment] [role=status]"), 0);
        await page.screenshot({ path: `runs/screens/endings/${kind}-${width}.png` });
        await page.locator("[data-moment]").getByRole("button", { name: "Done" }).click();
        await page.locator("[data-moment]").waitFor({ state: "detached" });
        expect(`${width}: back in the gallery`, await page.getByRole("dialog", { name: "Win gallery" }).count(), 1);
      }
    }
  },
};
const wanted = process.argv.slice(2);
try {
  const parts = Object.entries(checks).filter(([name]) => wanted.length === 0 || wanted.some((part) => name.includes(part)));
  // Four at a time. More, and the 3D scenes starve each other until a tap takes twenty seconds.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let part; (part = parts.shift()); ) await part[1]().catch((error) => { failed++; console.log("FAIL", part[0], String(error).slice(0, 900)); });
  }));
} finally { await browser.close(); server.httpServer.close(); }
process.exit(failed ? 1 : 0);
