// Film the moving pictures for the README, in a hidden browser. Needs ffmpeg, and a computer with nothing else to do.
//   npm run build && node tools/film-readme.mjs [name ...]
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const SIZE = { width: 360, height: 640 }, URL_ = "http://localhost:4408/";
const server = await preview({ preview: { port: 4408, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const button = (page, name) => page.getByRole("button", { name, exact: true });

/** From `ready` on, until `act` is done, as docs/images/<name>.gif. */
async function film(name, link, ready, act, { fps = 14, colors = 112, saved = {} } = {}) {
  const context = await browser.newContext({ viewport: SIZE, isMobile: true, hasTouch: true, locale: "en-US", colorScheme: "light" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await page.addInitScript((all) => { localStorage.setItem("chombo.muted", "on"); for (const [key, value] of Object.entries(all)) localStorage.getItem(key) ?? localStorage.setItem(key, value); }, saved);
  await page.goto(URL_ + link);
  await ready(page);
  const cdp = await context.newCDPSession(page), frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => { frames.push([metadata.timestamp, data]); cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => { /* Already over. */ }); });
  await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 2 });
  await act(page);
  await cdp.send("Page.stopScreencast");
  await context.close();
  const folder = `runs/film/${name}`, out = `docs/images/${name}.gif`;
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/list.txt`, frames.map(([at, data], i) => {
    writeFileSync(`${folder}/${i}.png`, Buffer.from(data, "base64"));
    return `file '${i}.png'\nduration ${Math.max(0.001, (frames[i + 1]?.[0] ?? at + 0.8) - at).toFixed(4)}\n`;
  }).join(""));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", `${folder}/list.txt`, "-filter_complex",
    `fps=${fps},scale=240:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, out]);
  rmSync(folder, { recursive: true, force: true });
  const long = frames.at(-1)[0] - frames[0][0];
  console.log(name, `${long.toFixed(1)} s, ${Math.round(frames.length / long)} frames a second, ${(statSync(out).size / 1e6).toFixed(1)} MB`);
}

/** A style from the gallery, from the opening until everything has landed. */
const win = (name, title, before = 700, long = 8200) => () => film(`win-${name}`, "?do=wins", async (page) => {
  await page.getByRole("button", { name: `Play ${title}` }).click();
  await page.locator("[data-tier]").waitFor();
  await wait(before);
}, () => wait(long), { fps: 12, colors: 96 });

const clips = {
  bowling: win("bowling", "Bowling alley"),
  cows: win("cows", "Cow abduction"),
  heist: win("heist", "Vault heist"),
  kaiju: win("kaiju", "Monster attack"),
  dragon: () => film("home", "", async (page) => { await page.locator("[data-dragon=shown]").waitFor(); await wait(1500); }, async (page) => {
    await wait(600);
    await button(page, "Dragon").tap(); await wait(500);
    await button(page, "Breathe fire").tap(); await wait(300);
    await button(page, "Done").tap(); await wait(3800);
  }, { fps: 12 }),
  play: () => film("play", "?do=play", async (page) => {
    await button(page, "East only").tap(); await page.locator("main[data-deep=on]").waitFor(); await wait(900);
  }, async (page) => {
    const until = Date.now() + 9500;
    while (Date.now() < until) {
      const skip = button(page, "Skip");
      if (await skip.count()) await skip.tap().catch(() => { /* Too late. */ });
      else if (/Your turn/.test(await page.getByRole("status").innerText().catch(() => ""))) {
        const tile = page.locator("[data-hand] > button").last();
        await wait(350); await tile.tap().catch(() => { /* Moved. */ }); await wait(300); await tile.tap().catch(() => { /* Moved. */ });
      }
      await wait(80);
    }
  }, { fps: 12, saved: { "chombo.graphics": JSON.stringify({ chosen: "high" }) } }),
  themes: () => film("themes", "?hand=234067m345p67888s&dora=1m&riichi=1&seat=s&with=ippatsu", async (page) => {
    await page.locator("footer dd").first().waitFor(); await button(page, "Menu").tap(); await page.getByRole("menuitem", { name: "Themes" }).tap(); await wait(700);
  }, async (page) => {
    for (const name of ["Dark", "iPhone", "Sakura", "Arcade", "Terminal", "Paper"]) { await page.getByRole("dialog").getByRole("radio", { name, exact: true }).or(page.getByRole("dialog").getByRole("button", { name, exact: true })).first().tap(); await wait(1000); }
  }, { fps: 10 }),
};
mkdirSync("docs/images", { recursive: true });
let failed = false;
// One at a time, so that each gets the whole graphics card.
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(clips)) await clips[name]().catch((error) => { failed = true; console.log("FAIL", name, error.message.slice(0, 300)); });
await browser.close();
server.httpServer.close();
process.exit(failed ? 1 : 0);
