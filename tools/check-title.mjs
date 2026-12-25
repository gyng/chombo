// The title glitches on load, under the mouse and wildly when pressed, but not with reduced motion. Everything else is in Noto Sans.
//   npm run build && node tools/check-title.mjs
import { mkdirSync } from "node:fs";
import { preview } from "vite";
import { chromium } from "playwright-core";
mkdirSync("runs/screens/title", { recursive: true });
const server = await preview({ preview: { port: 4400, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const check = (name, ok, got = "") => { console.log(ok ? "ok  " : "FAIL", name, ok ? "" : got); if (!ok) failed++; };
try {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, reducedMotion });
    await page.goto("http://localhost:4400/?do=hand");
    const title = page.getByRole("heading", { name: "Chombo" });
    const running = () => title.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.playState === "running" && a.id !== "jolt").length); // It also jolts by itself now and then.
    // Hold the arrival still at a few moments, so the pictures don't depend on timing.
    const at = (ms) => title.evaluate((e, ms) => e.getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = ms; }), ms);
    const moving = reducedMotion === "no-preference";
    await page.evaluate(() => document.fonts.ready);
    check(`${reducedMotion}: pixel font loaded`, await page.evaluate(() => [...document.fonts].some((f) => f.family.includes("GeistPixelWordmark") && f.status === "loaded")));
    if (moving) {
      check("glitches on load", (await title.evaluate((e) => e.getAnimations({ subtree: true }).length)) > 0);
      for (const ms of [150, 300, 450]) { await at(ms); await title.screenshot({ path: `runs/screens/title/load-${ms}.png` }); }
      await title.evaluate((e) => e.getAnimations({ subtree: true }).forEach((a) => a.finish()));
    }
    const box = JSON.stringify(await title.boundingBox());
    await title.screenshot({ path: `runs/screens/title/still-${reducedMotion}.png` });
    await title.hover();
    await page.waitForTimeout(1500);
    check(`${reducedMotion}: hover`, (await running()) === (moving ? 6 : 0), await running());
    if (moving) await title.screenshot({ path: "runs/screens/title/hover.png" });
    // Press it, and look partway through.
    const spikes = () => title.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.id === "spike"));
    await page.mouse.down(); await page.mouse.up();
    check(`${reducedMotion}: pressing spikes`, (await spikes()).length === (moving ? 6 : 0), (await spikes()).length);
    if (moving) {
      for (const ms of [60, 260, 600]) {
        await title.evaluate((e, ms) => e.getAnimations({ subtree: true }).filter((a) => a.id === "spike").forEach((a) => { a.pause(); a.currentTime = ms; }), ms);
        await page.screenshot({ path: `runs/screens/title/spike-${ms}.png`, clip: { x: 0, y: 0, width: 200, height: 64 } });
        check(`spike at ${ms}: no sideways scrolling`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await title.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.id === "spike").forEach((a) => a.play()));
      await page.waitForTimeout(1200);
      check("spike settles", (await spikes()).length === 0);
    }
    await page.mouse.move(200, 600);
    await page.waitForTimeout(100);
    check(`${reducedMotion}: stops afterwards`, (await running()) === 0, await running());
    check(`${reducedMotion}: never moves the page`, JSON.stringify(await title.boundingBox()) === box);
    const others = await page.evaluate(() => [...document.querySelectorAll(".radix-themes *")]
      .filter((e) => !e.closest("h1") && (e.matches("button, input") || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())))
      .map((e) => [e.textContent.slice(0, 30), getComputedStyle(e).fontFamily]).filter(([, font]) => !/^"?Noto Sans/.test(font)));
    check(`${reducedMotion}: everything else is Noto Sans`, others.length === 0, JSON.stringify(others.slice(0, 5)));
    if (moving) await page.screenshot({ path: "runs/screens/title/page.png" });
    await page.close();
  }
  // A tap spikes it too, and must not leave it flickering.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await phone.goto("http://localhost:4400/?do=hand");
  const name = phone.getByRole("heading", { name: "Chombo" });
  await phone.waitForTimeout(1300);
  await name.tap();
  check("tap spikes", (await name.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.id === "spike").length)) === 6);
  await phone.waitForTimeout(1300);
  check("tap settles", (await name.evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)) === 0);
} finally { await browser.close(); server.httpServer.close(); }
process.exit(failed ? 1 : 0);
