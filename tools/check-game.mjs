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
    await page.waitForFunction(() => { const p = document.querySelector("section[aria-label=Hand] [role=status]"); return p && !p.textContent.includes("Reading"); });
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
    await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East only" }).click();
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    expect("tenpai buttons", await page.getByRole("button", { name: "Tenpai" }).count(), 4);
    await more("Aborted hand");
    await page.locator("[data-moment][data-part=end]").waitFor();
    await page.locator("[data-moment]").getByRole("button", { name: "Done" }).click();
    await page.locator("[data-moment]").waitFor({ state: "detached" });
    expect("they go with the hand", [await page.getByRole("button", { name: "Tenpai" }).count(), await page.getByRole("button", { name: "Riichi", exact: true }).count()], [0, 4]);
  },
  async "wins by han and fu"() {
    const page = await open();
    const tap = (name) => page.getByRole("button", { name, exact: true }).click();
    const footer = async () => (await page.locator("footer").innerText()).replace(/\n+/g, " ");
    const points = async () => { await page.waitForTimeout(1600); return page.locator("section[aria-label=Game] li button[aria-haspopup]").allInnerTexts(); };
    const done = async () => { await page.locator("[data-part=end]").waitFor(); await tap("Done"); };
    await tap("Menu");
    await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East only" }).click();
    const seat = (n) => page.locator(`[data-player="${n}"]`);
    const bar = () => page.locator("footer").evaluate((e) => [Math.round(e.getBoundingClientRect().top), Math.round(innerHeight - e.getBoundingClientRect().bottom)]);
    expect("the bar is at the bottom", (await bar())[1], 0);
    await seat(1).getByRole("button", { name: "Riichi" }).click();
    expect("riichi costs a stick", await points(), ["25,000", "24,000", "25,000", "25,000"]);
    await tap("Win");
    await seat(1).getByRole("button", { name: "Won" }).click();
    await seat(3).getByRole("button", { name: "Threw it" }).click();
    await page.getByRole("radio", { name: "Han and fu" }).click();
    expect("asks for the han", await footer(), "Choose the han");
    await tap("3");
    expect("then the fu", await footer(), "Choose the fu");
    await page.waitForTimeout(800);
    const last = await page.getByRole("button", { name: "110", exact: true }).evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    expect("every fu can be seen", last <= (await bar())[0], true);
    expect("no 20 fu off a discard", await page.getByRole("button", { name: "20", exact: true }).isDisabled(), true);
    await tap("40");
    expect("three han forty", (await footer()).startsWith("Discarder pays 5,200"), true);
    await tap("Record"); await done();
    expect("paid, with the stick back", await points(), ["25,000", "30,200", "25,000", "19,800"]);
    // The new dealer draws a mangan. The way of scoring is remembered.
    await tap("Win");
    await seat(1).getByRole("button", { name: "Won" }).click();
    await seat(1).getByRole("button", { name: "Drew it" }).click();
    await page.getByRole("group", { name: "Han" }).getByRole("button").nth(4).click();
    expect("a limit needs no fu", (await footer()).startsWith("Everyone pays 4,000"), true);
    await tap("Record"); await done();
    expect("everyone paid", await points(), ["21,000", "42,200", "21,000", "15,800"]);
    await page.getByRole("button", { name: "42,200" }).click();
    expect("gaps to one player", (await page.getByRole("dialog").innerText()).includes("−26,400"), true);
    await tap("Done"); await page.waitForTimeout(300);
    await tap("Game options"); await page.getByRole("menuitem", { name: "Hands so far" }).click();
    expect("both hands are listed", await page.getByRole("dialog").getByRole("row").count(), 3);
    await tap("Done"); await page.waitForTimeout(300);
    await tap("Game options"); await page.getByRole("menuitem", { name: "Undo" }).click();
    expect("undone", await points(), ["25,000", "30,200", "25,000", "19,800"]);
  },
  async "changing things by hand, and saving the result"() {
    const page = await open({ "chombo.timer": '{"minutes":1,"left":1500,"ends":null}', "chombo.names": '["Aki","Ben","Chie","Dan"]' });
    const dialog = page.getByRole("dialog");
    const tap = (name, at = page) => at.getByRole("button", { name, exact: true }).click();
    const done = async () => { await tap("Done", dialog); await dialog.waitFor({ state: "detached" }); await page.waitForTimeout(250); };
    const points = async () => { await page.waitForTimeout(1600); return page.locator("section[aria-label=Game] li button[aria-haspopup]").allInnerTexts(); };
    const more = async (name) => { await tap("Game options"); await page.getByRole("menuitem", { name }).click(); };
    await tap("Menu");
    await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East only" }).click();
    expect("one dealer", await page.locator("[data-player]").filter({ hasText: "Dealer" }).count(), 1);
    // The timer.
    await page.getByRole("button", { name: /^Start the timer, 0:02/ }).click();
    await page.getByRole("button", { name: /^Pause the timer/ }).waitFor();
    await page.getByRole("button", { name: /^Time’s up/ }).click();
    expect("the timer starts over", await page.getByRole("button", { name: /^Start the timer, 1:00/ }).count(), 1);
    await more("Timer"); await tap("Turn off", dialog); await page.waitForTimeout(300);
    expect("and goes away", await page.getByRole("button", { name: /the timer/ }).count(), 0);
    // Points, in steps and typed.
    await page.locator('[data-player="1"] button[aria-haspopup]').click();
    await tap("+1,000", dialog);
    expect("says it no longer adds up", (await dialog.getByRole("status").innerText()), "Adds up to 101,000, 1,000 too many");
    await tap("25,000", dialog.locator("li").nth(2));
    await dialog.getByLabel("Points", { exact: true }).fill("24000");
    expect("until it does", (await dialog.getByRole("status").innerText()), "Adds up to 100,000");
    await done();
    expect("points changed", await points(), ["25,000", "26,000", "24,000", "25,000"]);
    // Honba and the dealer.
    await page.locator("section[aria-label=Game] button", { hasText: "0 honba" }).click();
    await tap("More honba", dialog); await tap("More honba", dialog);
    await tap("Ben", dialog); await done();
    const board = await page.locator("section[aria-label=Game]").innerText();
    expect("honba and dealer changed", [board.includes("2 honba"), board.includes("East 2")], [true, true]);
    await more("Undo"); await page.waitForTimeout(300);
    expect("one undo takes both back", (await page.locator("section[aria-label=Game]").innerText()).includes("0 honba"), true);
    await more("Hands so far");
    expect("listed as a change", (await dialog.innerText()).includes("Changed"), true);
    await done();
    // Saved, changed to places only, and added to by hand.
    await more("Save result"); await tap("Save", dialog);
    expect("everybody's total", (await dialog.getByRole("row").nth(1).innerText()).split(/\s+/), ["Ben", "1", "+1,000"]);
    await tap("Add a game", dialog);
    await dialog.getByRole("radio", { name: "Places only" }).click();
    await dialog.getByRole("radiogroup", { name: "Place of player 4" }).getByRole("radio", { name: "1st" }).click();
    expect("whoever was first swaps", await dialog.getByRole("radiogroup", { name: "Place of player 1" }).getByRole("radio", { checked: true }).innerText().then((text) => text.slice(0, 3)), "4th");
    await tap("Save", dialog);
    await dialog.getByRole("radio", { name: "Places", exact: true }).click();
    expect("places over both games", (await dialog.getByRole("row").nth(1).innerText()).split(/\s+/), ["Ben", "1", "1", "0", "0", "1.50"]);
    await page.reload();
    await more("Past games"); await dialog.locator("li").first().waitFor();
    expect("kept through a reload", await dialog.locator("li").count(), 2);
    await dialog.locator("li button").first().click(); await tap("Delete", dialog);
    expect("one deleted", await dialog.locator("li").count(), 1);
  },
  async "a game that ends with sticks on the table"() {
    const last = { lastRound: 0, points: [24000, 25000, 25000, 25000], roundWind: 0, dealer: 3, honba: 0, sticks: 1, riichi: [true, false, false, false], change: null, over: false, id: "last" };
    const page = await open({ "chombo.game": JSON.stringify([last]), "chombo.by": '"worth"' });
    const tap = (name, at = page) => at.getByRole("button", { name, exact: true }).click();
    await tap("Win"); await tap("Won", page.locator('[data-player="1"]')); await tap("Threw it", page.locator('[data-player="2"]'));
    await page.getByRole("radio", { name: "Han and fu" }).click(); await tap("1"); await tap("30"); await tap("Record");
    await page.locator("[data-part=end]").waitFor(); await tap("Done"); await page.waitForTimeout(1600);
    expect("the winner gets them", await page.locator("section[aria-label=Game] li button[aria-haspopup]").allInnerTexts(), ["24,000", "27,000", "24,000", "25,000"]);
    expect("saving comes first", await page.locator("footer button").allInnerTexts(), ["New game", "Save result"]);
    await tap("Save result"); await tap("Save", page.getByRole("dialog")); await tap("Done", page.getByRole("dialog"));
    expect("only once", await page.locator("footer button").allInnerTexts(), ["New game"]);
  },
  async "damaged saves"() {
    const page = await open({ "chombo.game": '[{"points":[1,2]},null]', "chombo.names": "oops", "chombo.past": '[{"id":1}]', "chombo.timer": "5", "chombo.rules.hongkong": "[" });
    expect("starts without the damaged game", [await page.getByRole("button", { name: "Scan hand" }).count(), await page.locator("section[aria-label=Game]").count()], [1, 0]);
  },
};
try {
  await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => { failed++; console.log("FAIL", name, String(error).slice(0, 1500)); })));
} finally { await browser.close(); server.httpServer.close(); }
process.exit(failed ? 1 : 0);
