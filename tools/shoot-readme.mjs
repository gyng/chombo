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
    await page.waitForFunction(() => Number(document.querySelector("[data-followed]")?.dataset.followed) > 12);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/camera.jpg`, ...jpeg });
  },
  async scan() {
    // Or the title may be caught in the middle of a glitch.
    const page = await open({ reducedMotion: "reduce" });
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
    await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East and South" }).click();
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
// The picture shown when somebody shares the link: the live dragon, the name and one of the pictures above.
// The page is wider than the picture, so the dragon is right of the name.
// GitHub wants its own size, and only takes it by hand: Settings, General, Social preview.
for (const [width, height, path] of [[1200, 630, "public/preview.jpg"], [1280, 640, "docs/images/social.jpg"]]) {
  const page = await browser.newPage({ viewport: { width: width + 500, height }, reducedMotion: "reduce" });
  await page.goto("http://localhost:4407/");
  await page.locator("[data-dragon=shown]").waitFor();
  await page.addStyleTag({ content: "[data-dragon] :not(canvas, :has(canvas)) { visibility: hidden !important }" });
  await page.waitForTimeout(800);
  const data = (path) => readFileSync(path, "base64");
  const dragon = (await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } })).toString("base64");
  await page.goto("about:blank");
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>
    @font-face { font-family: Pixel; src: url(data:font/woff2;base64,${data("src/ui/fonts/GeistPixel-Wordmark.woff2")}); }
    body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; position: relative; color: #fff; font-family: "Segoe UI", system-ui, sans-serif; background: url(data:image/png;base64,${dragon}); image-rendering: pixelated; }
    body::before { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, #0b0d16d9 0 20%, #0b0d1600 50%); }
    div { position: absolute; left: 72px; top: 50%; transform: translateY(-50%); } h1 { font: 400 128px/1 Pixel; margin: 0 0 24px; text-shadow: 6px 6px 0 #000; }
    p { font-size: 36px; line-height: 1.35; margin: 0; text-shadow: 0 2px 8px #000; }
  </style><div><h1>Chombo</h1><p>Scan a mahjong hand.<br>See who pays what.</p></div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path, type: "jpeg", quality: 90 });
}
await browser.close();
server.httpServer.close();
process.exit(failed ? 1 : 0);
