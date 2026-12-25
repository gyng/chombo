// Score a hand under every ruleset in a hidden browser, and save screenshots.
//   npm run build && node tools/check-rules.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const PORT = 4398, out = "runs/screens";
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu", "--use-angle=d3d11"] });
const problems = [];
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  if (!ok) problems.push(name);
};
const NAMES = { m: "man", p: "pin", s: "sou" }, HONORS = ["East", "South", "West", "North", "White", "Green", "Red"];

async function open(rules, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => problems.push(String(error)) && console.log("FAIL", error));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()) && console.log("FAIL", m.text()));
  await page.goto(`http://localhost:${PORT}/?do=hand`);
  await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: "Riichi" }).click();
  if (rules === "Taiwan") await page.waitForTimeout(300), await page.screenshot({ path: `${out}/rules-list.png` });
  await page.getByRole("option", { name: rules, exact: true }).click();
  await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: `${rules}` }).waitFor();
  return page;
}
/** Tap tiles in the picker, which comes after the hand on the page. */
async function tap(page, tiles) {
  for (const [, ranks, suit] of tiles.matchAll(/(\d+)([mpsz])/g)) {
    for (const rank of ranks) {
      const name = suit === "z" ? HONORS[rank - 1] : `${rank} ${NAMES[suit]}`;
      await page.locator("section[aria-label=Hand] button:not([aria-expanded])").and(page.getByRole("button", { name, exact: true })).click();
    }
  }
}
const row = (page, name) => page.getByRole("switch", { name }).click();
const footer = async (page) => ({
  pays: await page.locator("footer dl > div").evaluateAll((all) => all.map((d) => d.innerText.replace("\n", " ")).join(", ")),
  says: (await page.locator("footer [aria-live] > p").first().innerText().catch(() => "")).replace(/\n/g, " "),
});
const fits = async (page, name) =>
  expect(`${name}: fits`, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
const finish = async (page, name) => {
  await fits(page, name);
  await page.screenshot({ path: `${out}/rules-${name}.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page, `${name} narrow`);
  await page.context().close();
};

const checks = {
  async hongkong() {
    const page = await open("Hong Kong");
    expect("hongkong: no dora or red fives", [await page.getByRole("radio", { name: "Dora" }).count(), await page.getByRole("button", { name: /^Red \d/ }).count()], [0, 0]);
    await page.getByRole("radio", { name: "Pong" }).click();
    await tap(page, "2p");
    await tap(page, "111m999s44p555p");
    // East in the East round, so no winds from these tiles. All in triplets 3, no flowers 1.
    expect("hongkong: four faan", await footer(page), { pays: "Discarder pays 16", says: "4 faan" });
    await page.getByRole("button", { name: "Plum" }).click();
    await page.getByRole("radio", { name: "Self-draw" }).click();
    expect("hongkong: own flower and self-pick", await footer(page), { pays: "Everyone pays 12", says: "5 faan Winner gets 36" });
    await page.getByRole("button", { name: "Fewer Most faan paid" }).click();
    await page.getByRole("switch", { name: /Full spicy/ }).click();
    expect("hongkong: full spicy", (await footer(page)).pays, "Everyone pays 16");
    await page.reload();
    expect("hongkong: rules are remembered", [
      await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: "Hong Kong" }).count(), await page.getByRole("switch", { name: /Full spicy/ }).getAttribute("aria-checked"),
    ], [1, "true"]);
    await page.getByRole("combobox", { name: "Rules" }).filter({ hasText: "Hong Kong" }).click();
    await page.getByRole("option", { name: "Riichi" }).click();
    await page.getByRole("radio", { name: "Dora" }).waitFor({ timeout: 5000 }).catch(() => {});
    expect("riichi comes back", await page.getByRole("radio", { name: "Dora" }).count(), 1);
    await finish(page, "back-to-riichi");
  },
  async singapore() {
    const page = await open("Singapore");
    await page.getByRole("radio", { name: "Chow" }).click();
    await tap(page, "2p");
    await tap(page, "123p567p44p111z");
    await page.getByRole("radio", { name: "Scholar" }).click();
    // Half color 2, and East is both winds.
    expect("singapore: four tai", await footer(page), { pays: "Discarder pays 32, Others pay 16", says: "4 tai Winner gets 64" });
    await page.getByRole("button", { name: "Cat" }).click();
    await page.getByRole("button", { name: "Mouse" }).click();
    expect("singapore: over the limit", await footer(page), { pays: "Discarder pays 64, Others pay 32", says: "6 tai, over the limit Winner gets 128" });
    await page.getByRole("button", { name: "Show win" }).click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/rules-callout-call.png` });
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Done" }).waitFor();
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `${out}/rules-callout.png` });
    expect("singapore: callout", (await page.locator("[role=dialog] [role=status]").innerText()).split("\n").filter(Boolean).slice(0, 2), ["6 tai", "128"]);
    await page.getByRole("button", { name: "Done" }).click();
    await finish(page, "singapore");
  },
  async taiwan() {
    const page = await open("Taiwan");
    for (const tile of ["2p", "5p"]) { await page.getByRole("radio", { name: "Chow" }).click(); await tap(page, tile); }
    await tap(page, "123m678s99p45s");
    expect("taiwan: one short of seventeen", (await footer(page)).says, "Add 1 more tile");
    await tap(page, "6s");
    // Ping hu 2 and dealer 1, on a base of 3.
    expect("taiwan: ping hu", await footer(page), { pays: "Discarder pays 6", says: "3 tai" });
    await page.getByRole("radio", { name: "South" }).first().click();
    await row(page, "Dealer discarded it");
    await page.getByRole("button", { name: "More dealer repeats" }).click();
    expect("taiwan: from the dealer, one repeat", (await footer(page)).pays, "Discarder pays 8");
    await finish(page, "taiwan");
  },
  async china() {
    const page = await open("China");
    await tap(page, "123m456m789m23m55m4m");
    const { pays, says } = await footer(page);
    expect("china: a flush pays", [/^Discarder pays \d\d, Others pay 8$/.test(pays), /^\d\d points/.test(says)], [true, true]);
    await page.getByRole("button", { name: "Clear" }).click();
    await page.getByRole("radio", { name: "Chow" }).click();
    await tap(page, "2p");
    await tap(page, "123m678s99p456s");
    expect("china: too small", (await footer(page)).says, "Complete, but only 2 points. It needs 8 to win.");
    await finish(page, "china");
  },
  async american() {
    const page = await open("American");
    expect("american: 25", await footer(page), { pays: "Discarder pays 50, Others pay 25", says: "25 points Winner gets 100" });
    await page.getByRole("button", { name: "More value" }).click();
    await page.getByRole("radio", { name: "Self-draw" }).click();
    await row(page, "No jokers");
    expect("american: 30 drawn, jokerless", await footer(page), { pays: "Everyone pays 120", says: "60 points Winner gets 360" });
    await finish(page, "american");
  },
};
const failed = await Promise.allSettled(Object.values(checks).slice(0, 3).map((check) => check()));
failed.push(...await Promise.allSettled(Object.values(checks).slice(3).map((check) => check())));
for (const { reason } of failed) if (reason) { problems.push(String(reason)); console.log("FAIL", reason.message); }
await browser.close();
await new Promise((done) => server.httpServer.close(done));
console.log(problems.length === 0 ? "All good." : `${problems.length} problems.`);
process.exit(problems.length === 0 ? 0 : 1);
