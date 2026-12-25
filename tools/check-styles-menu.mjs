// Change every setting, as a person would.
//   npm run build && node tools/check-styles-menu.mjs
import { mkdirSync } from "node:fs";
import { preview } from "vite";
import { chromium } from "playwright-core";
mkdirSync("runs/screens", { recursive: true });
const server = await preview({ preview: { port: 4397, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const check = (name, got, want = true) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  if (!ok) failed++;
};
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.setDefaultTimeout(8000);
  await page.goto("http://localhost:4397/?do=hand");
  const settings = async () => {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await page.getByRole("dialog", { name: "Settings" }).waitFor();
  };
  await settings();
  check("a link to the release notes", await page.getByRole("link", { name: "What’s new" }).getAttribute("href"), "https://github.com/gyng/chombo/blob/main/CHANGELOG.md");
  await page.getByRole("link", { name: "What’s new" }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "runs/screens/whats-new.png" });
  await page.getByRole("button", { name: "Done" }).click();
  const fancy = async () => { await settings(); await page.getByRole("button", { name: "Change" }).click(); };
  const choose = async (label, option) => {
    await page.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  const done = async () => { await page.getByRole("button", { name: "Done" }).click(); await page.getByRole("dialog").waitFor({ state: "detached" }); };

  const show = page.locator("[data-style]");
  const play = async (button) => {
    await page.getByRole("button", { name: button }).click();
    await show.waitFor();
    const got = await show.evaluate((e) => [e.dataset.style, e.dataset.tier]);
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await show.waitFor({ state: "detached" });
    return got;
  };
  for (const [name, style] of [["Neon city", "neon"], ["Inferno", "inferno"], ["Pixel dragon", "dragon"], ["Anime showdown", "showdown"], ["Bowling alley", "bowling"], ["Pachinko fever", "fever"], ["Surprise me", null]]) {
    await fancy();
    await choose("Win style", name);
    const [got] = await play("Big win");
    check(name, style === null || got === style);
  }
  await fancy();
  check("yakuman preview", (await play("Yakuman"))[1], "6");
  check("style remembered", await page.evaluate(() => localStorage.getItem("chombo.style")), "random");

  // A closed hand of simples with a dora, in every language.
  const picker = page.locator("section[aria-label=Hand] button:not([aria-expanded])");
  const tap = async (names) => { for (const name of names) await picker.and(page.getByRole("button", { name, exact: true })).click(); };
  await tap(["2 man", "3 man", "4 man", "6 pin", "7 pin", "8 pin", "3 sou", "4 sou", "5 sou", "8 sou", "8 sou", "6 man", "7 man", "8 man"]);
  await page.getByRole("radio", { name: "Dora", exact: true }).click();
  await tap(["7 sou"]);
  const lines = () => page.locator("section[aria-label=Breakdown] li").evaluateAll((all) => all.map((li) => li.innerText.replace(/\s+/g, " ")));
  check("both", await lines(), ["平和 All runs 1 han", "断幺九 All simples 1 han", "ドラ Dora 2 han"]);
  for (const [name, want] of [
    ["English", ["All runs 1 han", "All simples 1 han", "Dora 2 han"]],
    ["Transliterated", ["Pinfu 1 han", "Tanyao 1 han", "Dora 2 han"]],
    ["Native", ["平和 1翻", "断幺九 1翻", "ドラ 2翻"]],
  ]) {
    await settings(); await choose("Names", name); await done();
    check(name, await lines(), want);
  }
  check("native winds", await page.getByRole("radio", { name: "東" }).count(), 2);
  await settings(); await choose("Names", "Native and English");
  await page.getByRole("switch", { name: "Numbers on tiles" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "runs/screens/settings.png" });
  await done();
  const marks = () => page.locator("section[aria-label=Hand] [data-mark]").evaluateAll((all) => [...new Set(all.map((e) => e.dataset.mark))].sort().join(" "));
  check("numbers and letters", await marks(), "1 2 3 4 5 6 7 8 9 E Gr N Rd S W Wh");
  await page.screenshot({ path: "runs/screens/marks.png", fullPage: true });
  await page.reload();
  check("numbers remembered", (await marks()).length > 0);
  check("no errors", errors, []);
} finally { await browser.close(); server.httpServer.close(); }
process.exit(failed ? 1 : 0);
