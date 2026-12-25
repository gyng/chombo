// Opens the main screens in every language: nothing may stick out, be cut off, or still be in English. Pictures go in runs/screens/languages.
//   npm run build && node tools/check-languages.mjs [folder of the build]
import { mkdirSync, readFileSync, globSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const LANGUAGES = globSync("src/i18n/*.json").map((file) => file.split(/[\\/]/).at(-1).slice(0, -5));
const LOCALES = { ja: "ja-JP", "zh-Hans": "zh-CN", "zh-Hant": "zh-TW" };
mkdirSync("runs/screens/languages", { recursive: true });
const server = await preview({ preview: { port: 4474, strictPort: true }, logLevel: "error", build: { outDir: process.argv[2] ?? "dist" } });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const say = (ok, name, more = "") => { failed ||= !ok; console.log(ok ? "ok  " : "FAIL", name, more); };

const check = async (id, width) => {
  const texts = JSON.parse(readFileSync(`src/i18n/${id}.json`, "utf8")), name = (what) => `${id} ${width}: ${what}`;
  const context = await browser.newContext({ locale: LOCALES[id] ?? id, viewport: { width, height: 659 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => { localStorage.setItem("chombo.mode", "scholar"); localStorage.setItem("chombo.muted", "on"); });
  const press = (text, role = "button") => page.getByRole(role, { name: texts[text], exact: true }).first().tap();
  const look = async (what) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: `runs/screens/languages/${id}-${width}-${what.replace(/\W+/g, "-")}.png` });
    const wrong = await page.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`page is ${document.documentElement.scrollWidth} wide`);
      for (const e of document.querySelectorAll("button, [role=radio], [role=tab], th, h1, h2, h3, label")) {
        const box = e.getBoundingClientRect();
        if (!box.width || !e.textContent.trim() || e.closest("[aria-hidden=true]")) continue;
        if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0) out.push(`cut off: ${e.textContent.trim().slice(0, 40)}`);
      }
      for (const e of document.querySelectorAll("*")) {
        if (getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth) out.push(`cut short: ${e.textContent.slice(0, 40)}`);
        for (const side of ["::before", "::after"]) if (/[a-z]{3}/i.test(/^"(.*)"$/.exec(getComputedStyle(e, side).content)?.[1] ?? "")) out.push(`English in the style: ${getComputedStyle(e, side).content}`);
      }
      const title = document.querySelector("h1");
      if (title && ![title, ...title.querySelectorAll("*")].every((e) => /pixel|geist/i.test(getComputedStyle(e).fontFamily))) out.push("the title lost its font");
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode, box = node.parentElement;
        if (box.closest("script, style, h1, [lang=ja-Latn], [data-untranslated]") || !box.getClientRects().length) continue;
        if (/[a-z]{3}/i.test(node.data.replace(/chombo|English/gi, ""))) out.push(`English: ${node.data.trim().slice(0, 60)}`);
      }
      return [...new Set(out)];
    });
    say(wrong.length === 0, name(what), wrong.length ? `\n     ${wrong.slice(0, 15).join("\n     ")}` : "");
  };
  // Nothing chosen yet, so it goes by the browser.
  await page.goto("http://localhost:4474/");
  await page.getByRole("button", { name: texts["Score a hand"], exact: true }).waitFor();
  say(await page.evaluate(() => document.documentElement.lang) === id, name("follows the browser"));
  await look("home");
  await press("Play mahjong"); await look("before playing");
  await press("East only"); await page.locator("[data-hand] > button").first().waitFor(); await look("playing");
  await press("Home"); await page.getByRole("button", { name: texts["Score a hand"], exact: true }).waitFor();
  await press("Score a hand"); await look("an empty hand");
  await press("Bad angle"); await page.getByRole("button", { name: texts["Score"], exact: true }).waitFor(); await look("a scan");
  await press("Score"); await look("a score");
  await press("Menu"); await look("menu");
  await press("Reference", "menuitem"); await look("reference");
  for (const tab of ["Hands", "Points", "Fu"]) { await press(tab, "radio"); await look(`reference ${tab}`); }
  await press("Done");
  await press("Menu"); await press("Settings", "menuitem"); await look("settings");
  await page.getByRole("combobox", { name: texts["Language"] }).tap(); await look("choosing a language");
  await page.getByRole("option", { name: "English" }).tap();
  await page.getByRole("button", { name: "Menu", exact: true }).waitFor();
  say(true, name("back to English"));
  await page.evaluate((lang) => { localStorage.setItem("chombo.lang", lang); }, id); await page.reload();
  await page.waitForTimeout(500); await page.reload();
  await press("Menu"); await press("Keep score", "menuitem"); await press("East only", "menuitem"); await look("a game");
  await press("Win"); await look("who won");
  say(errors.length === 0, name("no errors"), errors.join("; ").slice(0, 200));
  await context.close();
};
await Promise.all(LANGUAGES.map(async (id) => {
  for (const width of [393, 320]) await check(id, width).catch((error) => say(false, `${id} ${width}`, error.message.slice(0, 300)));
}));
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
