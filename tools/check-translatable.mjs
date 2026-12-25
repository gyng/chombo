// Opens the main screens with every translated text in «quotes», and lists whatever is not, which nobody could translate.
//   npm run build && node tools/check-translatable.mjs [folder of the build]
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4473, strictPort: true }, logLevel: "error", build: { outDir: process.argv[2] ?? "dist" } });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const seen = new Set();
const open = async (rules, where = "?do=hand") => {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" })).newPage();
  page.setDefaultTimeout(20000);
  await page.addInitScript((id) => { localStorage.setItem("chombo.lang", "pseudo"); localStorage.setItem("chombo.rules", id); localStorage.setItem("chombo.mode", "scholar"); localStorage.setItem("chombo.muted", "on"); }, rules);
  await page.goto(`http://localhost:4473/${where}`);
  return page;
};
const look = async (page, name) => {
  await page.waitForTimeout(400);
  const left = await page.evaluate(() => {
    const out = [], fine = (text) => { let was; do { was = text; text = text.replace(/«[^«»]*»/g, ""); } while (text !== was); return !/[a-z]{2}/i.test(text); };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, box = node.parentElement;
      // Names said at the table stay as they are, and so does the name of the app.
      if (box.closest("script, style, h1, [lang=ja-Latn], [lang=ja], [lang^=zh], [data-untranslated]") || !box.getClientRects().length) continue;
      if (!fine(box.textContent) && !fine(node.data)) out.push(node.data.trim());
    }
    for (const e of document.querySelectorAll("[aria-label], [title], [alt]")) for (const a of ["aria-label", "title", "alt"]) if (!e.closest("h1") && !fine(e.getAttribute(a) ?? "")) out.push(`${a}: ${e.getAttribute(a)}`);
    return out;
  });
  const fresh = [...new Set(left)].filter((text) => !seen.has(text));
  fresh.forEach((text) => seen.add(text));
  console.log(fresh.length ? "FAIL" : "ok  ", name, fresh.length ? `\n     ${fresh.slice(0, 30).join("\n     ")}` : "");
  failed ||= fresh.length > 0;
};
const press = (page, name, role = "button") => page.getByRole(role, { name: `«${name}»`, exact: true }).first().tap();
const menu = async (page, name) => { await press(page, "Menu"); await press(page, name, "menuitem"); };
const checks = {
  async home() {
    const page = await open("riichi", "");
    await look(page, "home"); await press(page, "Dragon"); await look(page, "the dragon's options"); await press(page, "Done");
    await press(page, "Keep score"); await look(page, "choosing a game");
  },
  async hand() {
    const page = await open("riichi");
    await look(page, "an empty hand");
    await press(page, "Bad angle"); await page.getByRole("button", { name: "«Score»", exact: true }).waitFor(); await look(page, "a scan");
    await press(page, "Score"); await look(page, "a score");
    await menu(page, "Settings"); await look(page, "settings"); await press(page, "Done");
    await menu(page, "Themes"); await look(page, "themes"); await press(page, "Done");
    await menu(page, "Reference"); await look(page, "the reference");
    for (const tab of ["Hands", "Points", "Fu"]) { await press(page, tab, "radio"); await look(page, `the reference, ${tab}`); }
  },
  async game() {
    const page = await open("riichi");
    await menu(page, "Keep score"); await press(page, "East only", "menuitem"); await look(page, "a scored game");
    await press(page, "Win"); await look(page, "who won");
    await press(page, "Won"); await press(page, "Drew it"); await look(page, "how");
    await press(page, "Han and fu", "radio"); await look(page, "by han and fu");
  },
  ...Object.fromEntries(["hongkong", "singapore", "taiwan", "china", "american"].map((rules) => [rules, async () => {
    const page = await open(rules);
    const tile = (n) => page.locator("[data-keys] button").nth(n);
    if (rules !== "american") for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 10, 10]) await tile(n).tap();
    await look(page, rules);
  }])),
};
await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => { failed = true; console.log("FAIL", name, error.message.slice(0, 300)); })));
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
