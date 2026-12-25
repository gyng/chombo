// Things that once went wrong between hands and between rules, in a hidden browser.
//   npm run build && node tools/check-game.mjs
import { chromium } from "playwright-core";
import { preview } from "vite";
const server = await preview({ preview: { port: 4402, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  if (!ok) failed++;
};
const open = async (storage = {}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript((all) => {
    if (sessionStorage.getItem("set")) return;
    sessionStorage.setItem("set", "1");
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, value);
  }, storage);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => { failed++; console.log("FAIL", error); });
  await page.goto("http://localhost:4402/?do=hand");
  return page;
};
const doubts = (page) => page.locator("footer [aria-live] > p").nth(1).innerText();

const checks = {
  async "doubts outlast a change of rules"() {
    const page = await open();
    await page.locator("input[data-photo='Choose photo']").setInputFiles("data/hand.jpg");
    await page.waitForFunction(() => /check|fix|found|could not/i.test(document.querySelector("section[aria-label=Hand] [role=status]")?.textContent ?? ""));
    const before = await doubts(page);
    expect("a doubtful tile to start with", /^Not sure of \d+ tiles?, marked \?$/.test(before), true);
    await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: "Riichi" }).click();
    await page.getByRole("option", { name: "Hong Kong", exact: true }).click();
    await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: "Hong Kong" }).waitFor();
    expect("doubts outlast a change of rules", await doubts(page), before);
  },
  async "a draw left half recorded"() {
    const page = await open();
    const more = async (name) => {
      await page.getByRole("button", { name: "Game options" }).click();
      await page.getByRole("menuitem", { name }).click();
      // A menu cannot be reopened in the instant it closes, which only a test would try.
      await page.waitForTimeout(250);
    };
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "New game" }).click(); await page.getByRole("menuitem", { name: "East only" }).click();
    await more("Draw");
    expect("tenpai buttons", await page.getByRole("button", { name: "Tenpai" }).count(), 4);
    await more("Aborted hand");
    expect("they go with the hand", [await page.getByRole("button", { name: "Tenpai" }).count(), await page.getByRole("button", { name: "Riichi", exact: true }).count()], [0, 4]);
  },
  async "damaged saves"() {
    const page = await open({ "chombo.game": '[{"points":[1,2]},null]', "chombo.names": "oops", "chombo.rules.hongkong": "[" });
    expect("starts without the damaged game", [await page.getByRole("button", { name: "Scan hand" }).count(), await page.locator("section[aria-label=Game]").count()], [1, 0]);
  },
};
try {
  await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => { failed++; console.log("FAIL", name, String(error).slice(0, 1500)); })));
} finally { await browser.close(); server.httpServer.close(); }
process.exit(failed ? 1 : 0);
