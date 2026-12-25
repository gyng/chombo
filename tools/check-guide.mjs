// Opens the reference and the discard helper on a normal and a narrow phone: node tools/check-guide.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = "runs/screens";
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4404, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const expect = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", what, ok ? "" : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
try {
  await Promise.all([390, 320].map(async (width) => {
    const page = await (await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2 })).newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => { failed++; console.log("FAIL", width, String(error)); });
    page.on("console", (m) => { if (m.type() === "error") { failed++; console.log("FAIL", width, m.text()); } });
    await page.goto("http://localhost:4404/?do=hand");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Reference" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("table", { name: "Yaku" }).waitFor();
    const fits = () => sheet.evaluate((el) => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll("td,th")].every((cell) => cell.getBoundingClientRect().right <= innerWidth && cell.scrollWidth <= cell.clientWidth + 1));
    const row = (name, first) => sheet.getByRole("table", { name }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: first, exact: true }) }).getByRole("cell").allInnerTexts();
    const pick = (name) => sheet.getByRole("radio", { name, exact: true }).click();
    expect(`${width}: every yaku`, await sheet.getByRole("rowheader").count(), 45);
    expect(`${width}: romaji beside other names, once`, await sheet.getByRole("rowheader").evaluateAll((all) => all.slice(0, 4).map((e) => e.querySelector("small")?.textContent ?? "")), ["", "Ippatsu", "Menzen tsumo", "Pinfu"]);
    expect(`${width}: only Riichi needs none`, await sheet.locator("small").count(), 44);
    expect(`${width}: yaku fit`, await fits(), true);
    await page.screenshot({ path: `${out}/reference-yaku-${width}.png` });
    await pick("Points");
    expect(`${width}: non-dealer ron, 30 fu`, await row("Points by han and fu", "30 fu"), ["1,000", "2,000", "3,900", "7,700"]);
    expect(`${width}: nobody wins with 20 fu by ron`, await row("Points by han and fu", "20 fu"), ["–", "–", "–", "–"]);
    await pick("Tsumo");
    expect(`${width}: non-dealer tsumo, 40 fu`, (await row("Points by han and fu", "40 fu")).map((t) => t.replace(/\s+/g, " ")), ["400 700", "700 1,300", "1,300 2,600", "2,000 4,000"]);
    expect(`${width}: points fit`, await fits(), true);
    await page.screenshot({ path: `${out}/reference-points-${width}.png` });
    await pick("Dealer");
    expect(`${width}: dealer tsumo, 20 fu`, (await row("Points by han and fu", "20 fu")).map((t) => t.replace(/\s+/g, " ")), ["–", "700 each", "1,300 each", "2,600 each"]);
    await pick("Ron");
    expect(`${width}: dealer yakuman`, (await row("Points for limit hands", "13+ han")).at(-1), "48,000");
    await pick("Fu");
    expect(`${width}: closed quad`, await row("Fu for sets", "Closed quad"), ["16", "32"]);
    expect(`${width}: fu fit`, await fits(), true);
    await page.screenshot({ path: `${out}/reference-fu-${width}.png` });
    await pick("Hands");
    await sheet.getByText("Tanyao").or(sheet.getByText("All simples")).first().waitFor();
    await page.waitForLoadState("networkidle");
    expect(`${width}: romaji with every example too`, await sheet.locator("small").count(), 44);
    expect(`${width}: example hands`, await sheet.getByRole("img", { name: /^Example/ }).count(), 35);
    // Rows of tiles that stick out of the sheet, or wrap.
    expect(`${width}: tiles fit`, await sheet.evaluate((el) => [...el.querySelectorAll('[aria-label^="Example"]')]
      .filter((row) => { const tiles = [...row.querySelectorAll("img")].map((i) => i.parentElement.getBoundingClientRect());
        return tiles.at(-1).right > innerWidth - 24 || tiles[0].width < 10 || tiles.some((t) => Math.abs(t.top - tiles[0].top) > 2); })
      .map((row) => row.getAttribute("aria-label").slice(0, 60))), []);
    expect(`${width}: sheet is on the screen`, await sheet.evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && el.scrollWidth <= el.clientWidth;
    }), true);
    await page.screenshot({ path: `${out}/guide-${width}.png` });
    await sheet.getByText("Yakuman", { exact: true }).last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/guide-${width}-end.png` });
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    expect(`${width}: closes`, await page.getByRole("dialog").count(), 0);

    // Fourteen tiles that are not a win: 234m 567p 345s 67s 99s and a stray east.
    const tap = async (name) => page.locator("section[aria-label=Hand] button:not([aria-expanded])").and(page.getByRole("button", { name, exact: true })).click();
    for (const name of ["2 man", "3 man", "4 man", "5 pin", "6 pin", "7 pin", "3 sou", "4 sou", "5 sou", "6 sou", "7 sou", "9 sou", "9 sou", "East"]) await tap(name);
    const helper = page.getByRole("region", { name: "What to discard" });
    await helper.waitFor();
    expect(`${width}: footer`, (await page.locator("footer [aria-live]").innerText()).split(/\n+/), ["Not a winning hand", "Best discard: East"]);
    expect(`${width}: best`, await helper.getByText("Ready, 11 tiles can win").count(), 1);
    expect(`${width}: three choices`, await helper.getByRole("button", { name: /^Throw/ }).count(), 3);
    expect(`${width}: helper fits`, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await page.waitForLoadState("networkidle");
    await helper.evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 20));
    await page.screenshot({ path: `${out}/discard-${width}.png` });
    await helper.getByRole("button", { name: "Throw East" }).click();
    expect(`${width}: thrown`, (await page.locator("footer [aria-live]").innerText()).trim(), "Add 1 more tile");
    await tap("8 sou");
    await page.getByRole("button", { name: "Show win" }).waitFor({ timeout: 3000 }).catch(() => {});
    expect(`${width}: the next tile wins, with pinfu`, (await page.locator("footer [aria-live]").innerText()).split(/\n+/)[0], "Discarder pays");
  }).map((check) => check.catch((error) => { failed++; console.log("FAIL", String(error).slice(0, 600)); })));
} finally {
  await browser.close();
  server.httpServer.close();
}
process.exit(failed ? 1 : 0);
