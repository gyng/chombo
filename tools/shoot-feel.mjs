// Pictures of the tiles in motion, in a hidden browser, on one sheet: runs/checkpoint-feel.png
//   npm run build && node tools/shoot-feel.mjs
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4413, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const open = async (colorScheme = "light", width = 390) => {
  const page = await (await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme })).newPage();
  page.on("pageerror", (error) => console.log("ERROR", String(error)));
  page.on("console", (m) => m.type() === "error" && console.log("ERROR", m.text()));
  await page.goto("http://localhost:4413/?do=hand");
  await page.getByRole("button", { name: "Simple" }).waitFor();
  await page.waitForTimeout(500);
  return page;
};
/** Stop every moving thing `at` milliseconds after it began. */
const freeze = (page, at) => page.evaluate((time) => document.getAnimations().forEach((a) => { if (a.effect.getTiming().iterations === 1) { a.pause(); a.currentTime = time; } }), at);
const shots = [];
const shoot = async (page, name) => shots.push([name, (await page.screenshot()).toString("base64")]);
const picker = (page, name) => page.locator("section[aria-label=Hand] > div").last().getByRole("button", { name, exact: true });
await Promise.all([(async () => {
  const page = await open();
  for (const tile of ["2 man", "3 man", "4 man", "5 pin", "7 sou"]) await picker(page, tile).click();
  await page.waitForTimeout(900);
  await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === "Green"); b.click(); });
  await freeze(page, 130);
  await shoot(page, "1 flying in");
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  await page.waitForTimeout(100);
  await page.evaluate(() => [...document.querySelectorAll("footer button")].find((b) => b.textContent === "Clear").click());
  await freeze(page, 260);
  await shoot(page, "2 clear");
})(), (async () => {
  const page = await open("dark");
  await page.route("**/examples/called.jpg", async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
  await page.getByRole("button", { name: "Called set" }).click();
  await page.waitForTimeout(400);
  await shoot(page, "3 reading");
  await page.getByRole("button", { name: "Score", exact: true }).waitFor();
  await page.waitForTimeout(1200);
  await page.locator("section[aria-label=Hand] button[aria-expanded]").nth(3).click();
  await page.waitForTimeout(700);
  await shoot(page, "4 read");
})(), (async () => {
  const page = await open("light", 320);
  await page.getByRole("button", { name: "Simple" }).click();
  await page.getByRole("button", { name: "Score", exact: true }).click();
  await page.waitForTimeout(900);
  await shoot(page, "5 scored");
})()]);
const sheet = await (await browser.newContext({ viewport: { width: 2000, height: 860 } })).newPage();
await sheet.setContent(`<body style="margin:8px;background:#888;display:flex;gap:8px">${shots.sort().map(([, data]) => `<img height=844 src="data:image/png;base64,${data}">`).join("")}`);
await sheet.waitForTimeout(300);
await sheet.screenshot({ path: "runs/checkpoint-feel.png" });
await browser.close();
server.httpServer.close();
process.exit(0);
