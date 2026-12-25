// Photograph the main screens at the sizes and themes people use.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";
const out = "runs/ui";
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4393, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
async function shoot(name, width, height, colorScheme, game, scholar) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto("http://localhost:4393/?do=hand");
  if (game) { await page.getByRole("button", { name: "Menu" }).click(); await page.screenshot({ path: `${out}/${name}-menu.png` }); await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East and South" }).click(); }
  const picker = page.locator("section[aria-label=Hand] > div").last();
  for (const t of ["2 man","3 man","4 man","5 man","6 man","7 man","6 pin","7 pin","8 pin","3 sou","4 sou","8 sou","8 sou","Red 5 sou"]) await picker.getByRole("button", { name: t, exact: true }).click();
  if (game) await page.locator("[aria-label=Winner]").getByRole("radio", { name: "South" }).click();
  if (game && scholar) await page.locator("[aria-label='Discarded by']").getByRole("radio", { name: "East" }).click();
  if (scholar) await page.getByRole("radio", { name: "Scholar" }).click();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // Anything a thumb has to hit should be close to 40 px or more.
  const small = await page.evaluate(() => [...document.querySelectorAll("button, [role=slider], [role=switch]")].map((e) => [e.getAttribute("aria-label") ?? e.textContent, e.getBoundingClientRect()]).filter(([, b]) => b.height > 0 && (b.height < 36 || b.width < 26)).map(([n, b]) => `${n} ${Math.round(b.width)}x${Math.round(b.height)}`));
  console.log(name, "sideways overflow", wide, "small:", [...new Set(small)].slice(0, 8).join("; "));
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: height > 700 && !game });
  await context.close();
}
await Promise.all([shoot("light", 390, 844, "light", false, true), shoot("dark-game", 390, 844, "dark", true, false), shoot("narrow", 320, 640, "light", true, true), shoot("desktop", 1200, 800, "light", false, true)].map((p) => p.catch((e) => console.log("FAIL", e.message.slice(0, 300)))));
await browser.close(); await server.close(); process.exit(0);
