// Read a photo of a hand with flowers and animals under several rules, in a hidden browser.
//   python tools/make_flower_photo.py && npm run build && node tools/check-flowers.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
mkdirSync("runs/screens", { recursive: true });
const server = await preview({ preview: { port: 4401, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  if (!ok) failed++;
};
const HAND = "2 pin,3 pin,4 pin,6 pin,7 pin,8 pin,3 sou,4 sou,5 sou,7 man,8 man,9 man,White,White";
const WANT = {
  Riichi: { flowers: [], fetched: false },
  Singapore: { flowers: ["Plum", "Spring", "Winter"], fetched: true, animals: ["Cat", "Rooster"] },
  "Hong Kong": { flowers: ["Plum", "Spring", "Winter"], fetched: true },
};
try {
  // Name one to try only that: node tools/check-flowers.mjs Singapore
  const only = process.argv[2];
  await Promise.all(Object.entries(WANT).filter(([rules]) => !only || rules === only).map(async ([rules, want]) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    page.setDefaultTimeout(40000);
    page.on("console", (m) => { if (m.type() === "error") { failed++; console.log("FAIL", rules, m.text()); } });
    page.on("pageerror", (error) => { failed++; console.log("FAIL", error); });
    let fetched = false;
    page.context().on("request", (request) => { if (request.url().includes("flowers.onnx")) fetched = true; });
    await page.goto("http://localhost:4401/?do=hand");
    if (rules !== "Riichi") {
      await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: "Riichi" }).click();
      await page.getByRole("option", { name: rules, exact: true }).click();
    }
    const from = Date.now();
    await page.locator("input[data-photo='Choose photo']").setInputFiles("data/hand-flowers.jpg");
    const status = page.locator("section[aria-label=Hand] [role=status]").first();
    await page.waitForFunction(() => { const p = document.querySelector("section[aria-label=Hand] [role=status]"); return p && !p.textContent.includes("Reading"); });
    console.log(`     ${rules}: ${((Date.now() - from) / 1000).toFixed(1)} s with loading. "${await status.innerText()}"`);
    const hand = await page.locator("section[aria-label=Hand] button[aria-expanded]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").split(",")[0]));
    expect(`${rules}: hand`, hand.join(), HAND);
    const pressed = await page.locator("section[aria-label=Flowers] button").evaluateAll((all) =>
      all.filter((b) => b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-checked") === "true" || b.dataset.state === "on").map((b) => b.innerText));
    const animals = pressed.filter((name) => ["Cat", "Mouse", "Rooster", "Centipede"].includes(name));
    expect(`${rules}: flowers`, pressed.filter((name) => !animals.includes(name)), want.flowers);
    if (want.fetched) {
      const marked = page.locator("[data-flowers] button[data-unsure=true]");
      if (await marked.count()) {
        await page.getByRole("button", { name: "They’re right now" }).click();
        expect(`${rules}: outlines go once checked`, await marked.count(), 0);
      }
    }
    // The reader is weak at animals. Missing them is known and allowed, as long as the app says so.
    if (want.animals) {
      console.log(`     ${rules}: animals read: ${animals.join(", ") || "none"}, of ${want.animals.join(", ")}`);
      expect(`${rules}: animals right, or asks`, animals.join() === want.animals.join() || /animals/.test(await status.innerText()), true);
    }
    expect(`${rules}: fetches the flower reader`, fetched, want.fetched);
    if (rules === "Singapore") await page.screenshot({ path: "runs/screens/flowers.png", fullPage: true });
  }).map((check) => check.catch((error) => { failed++; console.log("FAIL", String(error).slice(0, 400)); })));
} finally { await browser.close(); server.httpServer.close(); }
process.exit(failed ? 1 : 0);
