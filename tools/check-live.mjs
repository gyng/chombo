// Try the published site in a hidden browser, as a phone would.
//   node tools/check-live.mjs [address]
// Needs Chrome and the pictures in data/, which are not in the repository.
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const site = process.argv[2] ?? "https://gyng.github.io/chombo/";
mkdirSync("runs/live", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
async function open(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.problems = [];
  page.on("pageerror", (error) => page.problems.push(String(error)));
  page.on("console", (m) => m.type() === "error" && page.problems.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && page.problems.push(`${r.status()} ${r.url()}`));
  // The real camera check, on the real secure page, with a picture in place of the lens.
  await page.addInitScript((source) => {
    if (!navigator.mediaDevices) return;
    navigator.mediaDevices.getUserMedia = async () => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
      setInterval(() => canvas.getContext("2d").drawImage(image, 0, 0), 100);
      return canvas.captureStream(10);
    };
  }, `data:image/jpeg;base64,${readFileSync("data/guide-portrait.jpg", "base64")}`);
  const began = Date.now();
  await page.goto(`${site}?do=hand`);
  await page.getByRole("button", { name: "Scan hand" }).waitFor();
  console.log(`     ${name}: ready in ${Date.now() - began} ms`);
  return page;
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const hand = (page) => page.locator("section[aria-label=Hand] button[aria-expanded]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").split(",")[0]).join());

const checks = {
  async github() {
    const context = await browser.newContext({ viewport: { width: 1100, height: 1500 } });
    const page = await context.newPage();
    await page.goto("https://github.com/gyng/chombo");
    const pictures = page.locator("article img");
    await pictures.first().waitFor();
    await page.waitForTimeout(2500);
    // GitHub shows a GIF twice, once for its play button, so go by name.
    const wanted = [...new Set(readFileSync("README.md", "utf8").match(/docs\/images\/[\w-]+\.\w+/g))].sort();
    const shown = await pictures.evaluateAll((all) => all.filter((one) => one.complete && one.naturalWidth > 0).map((one) => one.src));
    expect("github: README pictures load", wanted.filter((name) => !shown.some((src) => src.includes(name.split("/").pop()))), []);
    await page.screenshot({ path: "runs/live/github.png" });
  },
  async camera() {
    const page = await open("camera");
    expect("secure page with a camera", await page.evaluate(() => isSecureContext && !!navigator.mediaDevices), true);
    const began = Date.now();
    await button(page, "Scan hand").click();
    // It takes the photo by itself once the hand is in place.
    await button(page, "Score").waitFor();
    console.log(`     camera: from opening it to a read hand in ${Date.now() - began} ms, with downloads`);
    expect("camera: hand", await hand(page), "2 man,3 man,4 man,6 pin,7 pin,8 pin,3 sou,4 sou,8 sou,8 sou,5 sou,East,East,East");
    // There is an ura dora in the picture too, but it cannot count: a hand with a called set has no riichi.
    expect("camera: dora", await page.locator("main button[aria-expanded]:not(section[aria-label=Hand] *)").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")?.split(",")[0]).filter((name) => /\d (man|pin|sou)/.test(name))), ["4 pin"]);
    await button(page, "Score").click();
    await page.screenshot({ path: "runs/live/camera.png" });
    expect("camera: no errors", page.problems, []);
  },
  async win() {
    const page = await open("win");
    const heard = new Set();
    page.on("response", (r) => r.url().includes("/sounds/") && r.status() < 400 && heard.add(r.url()));
    await page.locator("input[data-photo='Choose photo']").setInputFiles("data/hand.jpg");
    await button(page, "Score").click();
    expect("chosen photo: score", await page.locator("footer dd").first().innerText(), "5,800");
    await button(page, "Show win").click();
    await button(page, "Done").waitFor();
    await page.screenshot({ path: "runs/live/win.png" });
    expect("win: sounds load", heard.size > 2, true);
    expect("win: no errors", page.problems, []);
  },
  async flowers() {
    const page = await open("flowers");
    await page.getByRole("combobox", { name: "Rules" }).click();
    await page.getByRole("option", { name: /Hong Kong/ }).click();
    await page.locator("input[data-photo='Choose photo']").setInputFiles("data/hand-flowers.jpg");
    await button(page, "Score").waitFor();
    expect("flowers: hand", (await hand(page)).split(",").length, 14);
    expect("flowers: some picked", await page.locator("[data-flowers] [aria-pressed=true], [data-flowers] [data-state=on]").count() > 0, true);
    expect("flowers: no errors", page.problems, []);
  },
  async links() {
    const html = await (await fetch(site)).text();
    const found = [...html.matchAll(/(?:href|content)="([^"]+\.(?:svg|png|jpg|webmanifest|css))"/g)].map(([, link]) => new URL(link, site).href);
    const manifest = await (await fetch(new URL("manifest.webmanifest", site))).json();
    found.push(...manifest.icons.map(({ src }) => new URL(src, site).href));
    const bad = (await Promise.all(found.map(async (link) => [link, (await fetch(link)).status]))).filter(([, status]) => status !== 200);
    expect(`links: all ${found.length} load`, bad, []);
    expect("links: canonical", html.includes(`rel="canonical" href="${site}"`), true);
    expect("links: structured data", JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)[1])["@type"], "WebApplication");
  },
};
await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => { failed = true; console.log("FAIL", name, error.message.slice(0, 400)); })));
await browser.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
