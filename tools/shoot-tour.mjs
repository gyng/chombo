// Every main screen at the size a phone shows between its browser's bars, on two sheets: runs/tour-light.png and runs/tour-dark.png
//   npm run build && node tools/shoot-tour.mjs
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4417, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const WIN = ["2 man", "3 man", "4 man", "5 man", "6 man", "7 man", "6 pin", "7 pin", "8 pin", "3 sou", "4 sou", "8 sou", "8 sou", "5 sou"];
async function tour(colorScheme) {
  const shots = [];
  const open = async () => {
    // A window each: a page behind another is only drawn now and then, and waits for ages.
    const page = await (await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1.5, colorScheme })).newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => console.log("ERROR", String(e)));
    await page.goto("http://localhost:4417/?do=hand");
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.reload();
    await page.getByRole("button", { name: "Scan hand" }).waitFor();
    return page;
  };
  const shoot = async (page, name) => { await page.waitForTimeout(900); shots.push([name, (await page.screenshot()).toString("base64")]); };
  const menu = async (page, name) => { await page.getByRole("button", { name: "Menu" }).tap(); await page.getByRole("menuitem", { name }).tap(); };
  const type = async (page, names) => { for (const name of names) await page.locator("section[aria-label=Hand] button:not([aria-expanded])").and(page.getByRole("button", { name, exact: true })).tap(); };
  await Promise.all([(async () => {
    const page = await open();
    await shoot(page, "01 start");
    await type(page, WIN);
    await shoot(page, "02 typed");
    await page.getByRole("radio", { name: "Scholar" }).or(page.getByRole("button", { name: "Scholar" })).first().tap();
    await shoot(page, "03 scholar");
  })(), (async () => {
    const page = await open();
    await type(page, [...WIN.slice(0, 12), "East", "White"]);
    await shoot(page, "04 discard");
    await page.getByRole("region", { name: "What to discard" }).evaluate((e) => e.scrollIntoView());
    await shoot(page, "05 discard list");
    await page.getByRole("button", { name: "Menu" }).tap();
    await shoot(page, "06 menu");
  })(), (async () => {
    const page = await open();
    await menu(page, "Settings");
    await shoot(page, "07 settings");
    await page.getByRole("button", { name: "Done" }).tap();
    await menu(page, "Keep score"); await page.getByRole("menuitem", { name: "East and South" }).tap();
    await shoot(page, "08 game");
    await page.getByRole("button", { name: "Riichi", exact: true }).first().tap();
    await page.getByRole("button", { name: "Win", exact: true }).tap();
    await page.getByRole("button", { name: "Won", exact: true }).first().tap();
    await page.getByRole("button", { name: "Drew it" }).tap();
    await type(page, WIN);
    await shoot(page, "09 game hand");
    await page.getByRole("region", { name: "Win" }).evaluate((e) => e.scrollIntoView());
    await shoot(page, "10 game win");
  })(), (async () => {
    const page = await open();
    await page.getByRole("button", { name: "Called set" }).tap();
    await page.getByRole("button", { name: "Score", exact: true }).waitFor();
    await shoot(page, "11 scan");
    await page.getByRole("button", { name: "Score", exact: true }).tap();
    await shoot(page, "12 scored");
    await page.getByRole("region", { name: "Win" }).evaluate((e) => e.scrollIntoView());
    await shoot(page, "13 how won");
    await page.getByRole("combobox", { name: "Rules" }).tap();
    await page.getByRole("option", { name: "Singapore" }).tap();
    await page.evaluate(() => scrollTo(0, 9999));
    await shoot(page, "14 singapore");
  })()].map((job) => job.catch((e) => console.log("FAIL", String(e).slice(0, 300)))));
  const sheet = await (await browser.newContext({ viewport: { width: 2030, height: 1010 } })).newPage();
  await sheet.setContent(`<body style="margin:4px;background:#888;display:flex;flex-wrap:wrap;gap:5px">${shots.sort().map(([, data]) => `<img width=284 src="data:image/png;base64,${data}">`).join("")}`);
  await sheet.waitForTimeout(300);
  await sheet.screenshot({ path: `runs/tour-${colorScheme}.png` });
}
await Promise.all([tour("light"), tour("dark")]);
await browser.close();
server.httpServer.close();
process.exit(0);
