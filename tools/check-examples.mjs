// Try every example hand in a hidden browser, as somebody without tiles would.
//   npm run build && node tools/check-examples.mjs [address of a published site]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = "runs/screens";
mkdirSync(out, { recursive: true });
const server = process.argv[2] ? null : await preview({ preview: { port: 4408, strictPort: true }, logLevel: "error" });
const site = process.argv[2] ?? "http://localhost:4408/";
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
async function open(width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => expect("no errors", String(error), ""));
  page.on("console", (m) => m.type() === "error" && !page.offline && expect("no errors", m.text(), ""));
  await page.goto(`${site}?do=hand`);
  return page;
}
const strip = (page) => page.getByRole("region", { name: "Examples" });
const read = (page) => page.locator("main button[aria-expanded]:not([role=combobox])").evaluateAll((all) =>
  all.map((b) => b.getAttribute("aria-label")).filter(Boolean).map((name) => name.replace(", check this", "")).join());
const score = (page) => page.getByRole("button", { name: "Score", exact: true });
const WANT = {
  "Simple": ["2 man,3 man,4 man,3 pin,4 pin,Red 5 pin,6 pin,7 pin,8 pin,3 sou,4 sou,8 sou,8 sou,5 sou, winning tile", "5,800"],
  "Called set": ["4 pin,5 pin,6 pin,2 sou,3 sou,4 sou,9 man,9 man,7 pin,8 pin,9 pin, winning tile,Red,Red,Red,3 sou", "2,900"],
  "Big win": ["1 man,9 man,1 pin,9 pin,1 sou,9 sou,East,South,West,North,White,Green,Red,East, winning tile", "48,000"],
  "Bad angle": ["2 pin,3 pin,4 pin,6 pin,7 pin,8 pin,3 man,4 man,5 man,7 sou,8 sou,2 sou,2 sou,6 sou, winning tile", "2,900"],
};
const checks = [
  ...Object.entries(WANT).map(([name, [tiles, points]]) => async () => {
    const page = await open(name === "Simple" ? 320 : 390);
    await page.waitForTimeout(400);
    if (name === "Simple" || name === "Called set") await page.screenshot({ path: `${out}/examples-${name === "Simple" ? 320 : 390}.png` });
    expect(`${name}: fits`, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await strip(page).getByRole("button", { name }).click();
    await score(page).waitFor();
    expect(`${name}: tiles`, await read(page), tiles);
    console.log(`     ${name}: ${await page.locator("button[data-unsure=true]").count()} marked unsure`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/example-${name.toLowerCase().replaceAll(" ", "-")}.png` });
    await score(page).click();
    expect(`${name}: score`, await page.locator("footer dd").first().innerText(), points);
    await page.getByRole("button", { name: "Clear" }).click();
    expect(`${name}: another can be tried`, await strip(page).count(), 1);
  }),
  async () => {
    const page = await open();
    // Any picture of one's own will do.
    const picture = await (await page.request.get(new URL("examples/simple.jpg", site).href)).body();
    await page.locator("input[data-photo='Choose photo']").setInputFiles({ name: "own.jpg", mimeType: "image/jpeg", buffer: picture });
    await score(page).waitFor();
    await page.getByRole("button", { name: "Clear" }).click();
    expect("own photo: examples step aside", await strip(page).count(), 0);
    await page.goto(`${site}?do=hand`);
    expect("own photo: and stay away", await strip(page).count(), 0);
    await page.getByRole("button", { name: "East", exact: true }).click();
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Example hands" }).click();
    expect("menu: brings them back", await strip(page).count(), 1);
    expect("menu: the hand can be brought back", await page.getByRole("button", { name: "Undo clear" }).count(), 1);
  },
  async () => {
    const page = await open();
    page.offline = true;
    await page.route("**/examples/yakuman.jpg", (route) => route.abort());
    await strip(page).getByRole("button", { name: "Big win" }).click();
    // Fails here if it never says so.
    await page.getByText("could not be read").waitFor();
    await strip(page).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Clear" }).click();
    expect("offline: another can be tried", await strip(page).count(), 1);
  },
];
await Promise.all(checks.map((check, i) => check().catch((error) => expect(`check ${i}`, error.message.slice(0, 400), ""))));
await browser.close();
server?.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
