// Take the pictures for the README, the link preview and the icons, in a hidden browser.
//   npm run build && node tools/shoot-readme.mjs
// The photographed hands are made from pictures in data/, which is not in the repository.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = "docs/images";
mkdirSync(out, { recursive: true });
mkdirSync("runs", { recursive: true });
const server = await preview({ preview: { port: 4407, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const jpeg = { type: "jpeg", quality: 88 };

async function open(options = {}, before = () => {}, argument) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: "light", ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await page.addInitScript(before, argument);
  await page.goto("http://localhost:4407/?do=hand");
  return page;
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const picker = (page) => page.locator("section[aria-label=Hand] > div").last();
const enter = async (page, tiles) => { for (const tile of tiles.split(",")) await picker(page).getByRole("button", { name: tile, exact: true }).click(); };
const TANYAO = "2 man,3 man,4 man,5 man,6 man,7 man,6 pin,7 pin,8 pin,3 sou,4 sou,8 sou,8 sou,Red 5 sou";
const ORPHANS = "1 man,9 man,1 pin,9 pin,1 sou,9 sou,East,South,West,North,White,Green,Red,East";

const shots = {
  async camera() {
    const page = await open({}, (source) => {
      navigator.mediaDevices.getUserMedia = async () => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
        setInterval(() => canvas.getContext("2d").drawImage(image, 0, 0), 100);
        return canvas.captureStream(10);
      };
      localStorage.setItem("chombo.autoPhoto", "off");
    }, `data:image/jpeg;base64,${readFileSync("data/guide-portrait.jpg", "base64")}`);
    await button(page, "Scan hand").click();
    await page.locator("svg polygon").nth(12).waitFor({ state: "attached" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/camera.jpg`, ...jpeg });
  },
  async scan() {
    const page = await open();
    await page.locator("input[data-photo='Choose photo']").setInputFiles("data/hand.jpg");
    await button(page, "Score").waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/check.jpg`, ...jpeg });
    await button(page, "Score").click();
    await page.getByRole("radio", { name: "Scholar" }).click();
    await page.getByRole("radio", { name: "Scholar" }).scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/scholar.jpg`, ...jpeg });
  },
  async callout() {
    const page = await open({}, () => localStorage.setItem("chombo.style", "inferno"));
    await enter(page, ORPHANS);
    await button(page, "Show win").click();
    await page.locator("[data-tier]").waitFor();
    for (const [name, at] of [["a", 1500], ["b", 1500], ["c", 1500]]) {
      await page.waitForTimeout(at);
      await page.screenshot({ path: `runs/readme-win-${name}.jpg`, ...jpeg });
    }
    // Everything has landed by the last one.
    copyFileSync("runs/readme-win-c.jpg", `${out}/yakuman.jpg`);
  },
  async game() {
    const page = await open({ colorScheme: "dark" });
    await button(page, "Menu").click();
    await page.getByRole("menuitem", { name: "New game" }).click(); await page.getByRole("menuitem", { name: "East and South" }).click();
    await page.getByRole("button", { name: "Riichi", exact: true }).nth(1).click();
    await page.waitForTimeout(500);
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${out}/game.jpg`, ...jpeg });
  },
  async icons() {
    const page = await open({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1, isMobile: false });
    const tile = readFileSync("public/tiles/7z.svg", "base64");
    // The tile stays inside the middle, so a round icon does not cut it.
    for (const size of [180, 192, 512]) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:#fff"><img style="height:66vh" src="data:image/svg+xml;base64,${tile}">`);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `public/icon-${size}.png` });
    }
  },
};
let failed = false;
await Promise.all(Object.entries(shots).map(([name, take]) => take().then(() => console.log("ok  ", name), (error) => { failed = true; console.log("FAIL", name, error.message.slice(0, 300)); })));
// The picture shown when somebody shares the link, made from the ones above.
{
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const data = (path) => readFileSync(path, "base64");
  const phone = (name) => `<img src="data:image/jpeg;base64,${data(`${out}/${name}.jpg`)}">`;
  await page.setContent(`<style>
    @font-face { font-family: Pixel; src: url(data:font/woff2;base64,${data("src/ui/fonts/GeistPixel-Wordmark.woff2")}); }
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #fff; color: #202020; display: flex; align-items: center; gap: 32px; font-family: "Segoe UI", system-ui, sans-serif; }
    div { flex: 1; padding-left: 72px; } h1 { font: 400 104px Pixel; margin: 0 0 20px; } p { font-size: 34px; line-height: 1.35; margin: 0; }
    img { height: 720px; margin-top: 130px; border-radius: 28px; box-shadow: 0 8px 40px #0004; } img:last-child { margin: 0 56px 90px 0; }
  </style><div><h1>Chombo</h1><p>Scan a mahjong hand.<br>See who pays what.</p></div>${phone("check")}${phone("yakuman")}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: "public/preview.jpg", ...jpeg });
}
await browser.close();
server.httpServer.close();
process.exit(failed ? 1 : 0);
