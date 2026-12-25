// Links into the app: every screen, a hand sent to somebody else, links that make no sense, and the way back home.
//   npm run build && node tools/check-links.mjs [folder of the build]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const URL_ = "http://localhost:4490/";
mkdirSync("runs/screens/links", { recursive: true });
const server = await preview({ preview: { port: 4490, strictPort: true }, logLevel: "error", build: { outDir: process.argv[2] ?? "dist" } });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
const open = async (query, setup, arg) => {
  const context = await browser.newContext({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, locale: "en-US", deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => expect(`${query}: no errors`, String(error), ""));
  await page.addInitScript(() => localStorage.setItem("chombo.muted", "on"));
  if (setup) await page.addInitScript(setup, arg);
  await page.goto(URL_ + query);
  return page;
};
const query = (page) => page.evaluate(() => location.search);
/** What the bottom bar says the hand is worth. */
const worth = async (page) => { await page.locator("footer dd").first().waitFor(); return (await page.locator("footer").innerText()).split("\n").filter((line) => !/^(Clear|Show win)$/.test(line)); };
const HAND = "?hand=234567m345p67888s&dora=1m&riichi=1&seat=s&with=ippatsu&honba=1";
const seen = (page) => page.getByRole("region", { name: "Breakdown" }).innerText();

const checks = {
  async screens() {
    await Promise.all([
      ["play", (page) => page.getByRole("button", { name: "East only" })],
      ["score", (page) => page.getByRole("button", { name: "Win", exact: true })],
      ["guide", (page) => page.getByRole("radio", { name: "Yaku", checked: true })],
      ["points", (page) => page.getByRole("radio", { name: "Points", checked: true })],
      ["fu", (page) => page.getByRole("radio", { name: "Fu", checked: true })],
      ["hands", (page) => page.getByRole("radio", { name: "Hands", checked: true })],
      ["wins", (page) => page.getByRole("dialog")],
      ["themes", (page) => page.getByRole("dialog", { name: "Themes" })],
      ["settings", (page) => page.getByRole("dialog", { name: "Settings" })],
      ["nonsense", (page) => page.getByRole("button", { name: "Menu" })],
    ].map(async ([to, there]) => {
      const page = await open(`?do=${to}`);
      expect(`${to} opens`, await there(page).first().waitFor().then(() => true, () => false), true);
      expect(`${to} leaves a clean address`, await query(page), "");
      if (to === "play") {
        await page.goBack();
        expect("back from the game leads home", await page.getByRole("button", { name: "Play mahjong" }).waitFor().then(() => true, () => false), true);
      }
      await page.context().close();
    }));
  },
  async hand() {
    const page = await open(HAND);
    const first = await worth(page), yaku = await seen(page);
    expect("a hand is scored at once", [first.length > 1, /Riichi/.test(yaku), /One shot/.test(yaku)], [true, true, true]);
    expect("in the short layout", [await page.getByRole("button", { name: "Scan hand" }).count(), await page.getByRole("region", { name: "Examples" }).count()], [0, 0]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: "runs/screens/links/hand.png" });
    await page.reload();
    expect("loading it again shows the same", await worth(page), first);
    await page.evaluate(() => { Object.defineProperty(navigator, "share", { configurable: true, value: async (what) => { window.shared = what; } }); });
    await page.getByRole("button", { name: "Share hand" }).tap();
    const sent = await page.evaluate(() => window.shared.url);
    expect("what is shared is the same link", new URL(sent).search, HAND);
    const other = await open(new URL(sent).search);
    expect("and worth the same to them", [await worth(other), await seen(other)], [first, yaku]);
    await other.context().close();
    await page.getByRole("button", { name: "Clear", exact: true }).tap();
    await page.waitForFunction(() => location.search === "");
    await page.reload();
    await page.getByRole("button", { name: "Menu" }).or(page.getByRole("button", { name: "Play mahjong" })).first().waitFor();
    expect("once changed, the link lets go", await page.locator("footer dd").count(), 0);
    await page.context().close();
  },
  async others() {
    const page = await open("?hand=111222333m444p55p&rules=singapore&flowers=0.1&set.minimum=0&set.limit=8");
    await worth(page);
    expect("other rules come with the hand", await page.getByRole("combobox", { name: "Rules" }).innerText().then((text) => /Singapore/.test(text)), true);
    expect("but are not chosen for good", await page.evaluate(() => Object.keys(localStorage).filter((key) => /rule/.test(key))), []);
    await page.context().close();
  },
  async copied() {
    const page = await open(HAND, () => {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      delete Navigator.prototype.share;
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } });
    });
    await worth(page);
    await page.getByRole("button", { name: "Menu" }).tap();
    await page.getByRole("menuitem", { name: "Share hand" }).tap();
    expect("without a share sheet it is copied", await page.getByText("Link copied").waitFor().then(() => true, () => false), true);
    expect("whole", await page.evaluate(() => new URL(window.copied).search), HAND);
    await page.screenshot({ path: "runs/screens/links/copied.png" });
    await page.context().close();
  },
  async refused() {
    const page = await open("?hand=11111m");
    expect("half a hand is refused politely", await page.getByText("doesn’t have a whole hand").waitFor().then(() => true, () => false), true);
    expect("and forgotten", await query(page), "");
    await page.context().close();
    const busy = await open("?do=score");
    await busy.getByRole("button", { name: "Win", exact: true }).waitFor();
    const before = await busy.evaluate(() => localStorage.getItem("chombo.game"));
    await busy.goto(URL_ + HAND);
    expect("a running game is left alone", await busy.getByText("Finish your game first").waitFor().then(() => true, () => false), true);
    expect("with nothing lost", await busy.evaluate(() => localStorage.getItem("chombo.game")), before);
    await busy.goto(`${URL_}?do=score`);
    await busy.getByRole("button", { name: "Win", exact: true }).waitFor();
    expect("nor does another link start it over", await busy.evaluate(() => localStorage.getItem("chombo.game")), before);
    await busy.context().close();
  },
};
await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => expect(name, String(error).slice(0, 400), "no error"))));
console.log(failed ? "some failed" : "all passed");
await browser.close();
server.httpServer.close();
process.exit(failed ? 1 : 0);
