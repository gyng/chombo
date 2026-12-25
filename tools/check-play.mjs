// Plays whole games against the computer on the page itself, with time running faster. Pictures go in runs/screens/play.
//   npm run build && node tools/check-play.mjs [folder of the build]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

mkdirSync("runs/screens/play", { recursive: true });
const server = await preview({ preview: { port: 4482, strictPort: true }, logLevel: "error", build: { outDir: process.argv[2] ?? "dist" } });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  failed ||= !ok;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
};

/** How long a game lasts is down to luck, so not every one has to. */
let ended = 0;
async function game(width, height, deep) {
  const at = `${width}x${height}${deep ? " in 3D" : ""}`;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block", reducedMotion: "reduce", locale: "en-US" });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript((deep) => {
    localStorage.setItem("chombo.muted", "on");
    if (!localStorage.getItem("chombo.graphics")) localStorage.setItem("chombo.graphics", JSON.stringify({ chosen: deep || "flat" }));
    const real = window.setTimeout;
    window.setTimeout = (run, wait, ...rest) => real(run, wait >= 100 && wait <= 700 ? wait / 12 : wait, ...rest);
  }, deep);
  const shoot = (name) => page.screenshot({ path: `runs/screens/play/${width}x${height}-${name}.png` });
  await page.goto("http://localhost:4482/");
  await page.getByRole("button", { name: "Play mahjong" }).tap();
  await page.getByRole("button", { name: "East only" }).tap();
  await page.locator("[data-hand] > button").first().waitFor();

  if (deep) {
    await page.locator("main[data-deep=on]").waitFor();
    expect(`${at}: the table is drawn`, await page.locator("main > canvas:not([hidden])").evaluate((canvas) => canvas.width > innerWidth), true);
  }

  /** What is wrong with the table as it stands. */
  const faults = () => page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push("bigger than the screen");
    for (const e of document.querySelectorAll("[data-hand] > button, [data-name], section[aria-label] button, header button")) {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) out.push(`off the screen: ${e.ariaLabel ?? e.textContent}`);
    }
    // Everybody's discards must stay clear of each other.
    const ponds = [...document.querySelectorAll("[data-board] ol")].map((pond) => [...pond.children].map((e) => e.getBoundingClientRect()));
    for (const [i, one] of ponds.entries()) for (const other of ponds.slice(i + 1)) {
      if (one.some((a) => other.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2))) out.push("discards on top of each other");
    }
    if (/NaN|undefined|\[object/.test(document.body.innerText)) out.push("nonsense");
    return [...new Set(out)];
  });

  const wrong = new Set(), sums = new Set(), seen = {};
  let hands = 0, reloaded = false;
  const until = Date.now() + 55000;
  while (Date.now() < until) {
    const now = await page.evaluate(() => {
      const has = (name) => [...document.querySelectorAll("button")].some((e) => e.textContent.trim() === name && !e.disabled);
      return {
        win: document.querySelector("[role=dialog]") !== null, over: has("Play again"), next: has("Next hand"),
        ask: ["Tsumo", "Ron", "Riichi", "Skip"].find(has) ?? null, mine: /Your turn|Hint|Tap it again|Furiten|Choose a tile/.test(document.querySelector("[role=status]")?.textContent ?? ""),
      };
    });
    if (now.win) {
      if (!seen.win) { seen.win = true; await page.waitForTimeout(900); await shoot("win"); }
      await page.keyboard.press("Escape"); await page.waitForTimeout(150); continue;
    }
    if (now.over || now.next) {
      hands++;
      (await faults()).forEach((fault) => wrong.add(`after a hand: ${fault}`));
      sums.add(await page.evaluate(() => {
        const points = [...document.querySelectorAll("section[aria-label=Points] li b")].reduce((sum, e) => sum + Number(e.textContent.replace(/,/g, "")), 0);
        return points + 1000 * Number(/(\d+) stick/.exec(document.querySelector("[data-board]").innerText)?.[1] ?? 0);
      }));
      if (!seen.result) { seen.result = true; await shoot("result"); }
      if (now.over) break;
      await page.getByRole("button", { name: "Next hand" }).tap();
      continue;
    }
    if (now.ask) {
      if (!seen[now.ask]) { seen[now.ask] = true; await shoot(now.ask); (await faults()).forEach((fault) => wrong.add(`${now.ask}: ${fault}`)); }
      await page.getByRole("button", { name: now.ask, exact: true }).tap().catch(() => {});
      if (now.ask === "Riichi") {
        await page.locator("[data-hand] > button:not([data-off=true])").last().tap().catch(() => {});
        await page.locator("[data-hand] > button[data-lifted=true]").tap({ timeout: 1000 }).catch(() => {});
      }
      continue;
    }
    if (now.mine) {
      if (!seen.turn && await page.locator("[data-board] ol > li").count() > 44) { seen.turn = true; await shoot("turn"); (await faults()).forEach((fault) => wrong.add(`turn: ${fault}`)); }
      if (!reloaded && await page.locator("[data-board] ol > li").count() > 8) {
        reloaded = true;
        const before = await page.locator("[data-hand] > button").evaluateAll((all) => all.map((e) => e.ariaLabel));
        await page.reload(); await page.locator("[data-hand] > button").first().waitFor();
        expect(`${at}: the hand is kept through a reload`, await page.locator("[data-hand] > button").evaluateAll((all) => all.map((e) => e.ariaLabel)), before);
        // Turned on its side and back, halfway through choosing a tile.
        await page.locator("[data-hand] > button").nth(3).tap();
        await page.setViewportSize({ width: height, height: width }); await page.waitForTimeout(300);
        expect(`${at}: turning the phone keeps the hand and the lifted tile`, [
          await page.locator("[data-hand] > button").evaluateAll((all) => all.map((e) => e.ariaLabel)), await page.locator("[data-hand] > button").nth(3).getAttribute("data-lifted"), await faults(),
        ], [before, "true", []]);
        await page.setViewportSize({ width, height }); await page.waitForTimeout(200);
        continue;
      }
      // Throw what the hint says, which wins hands now and then.
      if (!seen.hints) {
        seen.hints = true;
        await page.getByRole("button", { name: "Menu" }).tap(); await page.getByRole("menuitem", { name: "Show hints" }).tap();
        await page.locator("[data-best=true]").first().waitFor({ timeout: 4000 }).catch(() => wrong.add("no hint"));
      }
      const pick = page.locator("[data-hand] > button[data-best=true]:not([data-off=true]), [data-hand] > button[data-drew=true]:not([data-off=true])").first();
      const one = await pick.count() ? pick : page.locator("[data-hand] > button:not([data-off=true])").last();
      await one.tap({ timeout: 1500 }).catch(() => {});
      await page.locator("[data-hand] > button[data-lifted=true]").tap({ timeout: 1500 }).catch(() => {});
      continue;
    }
    await page.waitForTimeout(40);
  }
  ended += await page.getByRole("button", { name: "Play again" }).count();
  expect(`${at}: ${hands} hands, and no points lost`, [hands > 1, [...sums]], [true, [100000]]);
  expect(`${at}: nothing sticks out or overlaps (${Object.keys(seen).join(", ")})`, [...wrong], []);
  if (deep) {
    expect(`${at}: it keeps up`, await page.locator("main[data-deep=on]").count(), 1);
    await page.locator("main > canvas:not([hidden])").evaluate((canvas) => canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
    await page.locator("main[data-deep=off]").waitFor();
    expect(`${at}: the flat table takes over when the graphics give up`, await page.locator("[data-board] ol").first().evaluate((e) => getComputedStyle(e.closest("section")).opacity), "1");
  }
  while (await page.getByRole("dialog").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(150); }
  await page.getByRole("button", { name: "Home" }).tap();
  await page.getByRole("button", { name: /Play mahjong|Back to your mahjong game/ }).waitFor();
  expect(`${at}: no errors`, errors, []);
  await context.close();
}
await Promise.all([game(393, 659, "high"), game(375, 553, ""), game(844, 390, ""), game(734, 340, "medium")].map((one) => one.catch((error) => expect("finished", error.message.slice(0, 300), "without errors"))));
expect("a game was played to the end", ended > 0, true);
await browser.close();
server.httpServer.close();
process.exit(failed ? 1 : 0);
