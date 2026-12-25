// Taps whatever is there, at random, and watches for errors and nonsense. Prints the last taps before a fault. Then an accessibility audit.
//   npm run build && node tools/check-monkey.mjs [seed]
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4424, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const first = Number(process.argv[2] ?? Date.now() % 100000);
let failed = false;
const report = (ok, name, more = "") => { console.log(ok ? "ok  " : "FAIL", name, ok ? "" : more); failed ||= !ok; };
const open = async (width, height, rules, extra = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: "block", ...extra });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; });
  await page.goto("http://localhost:4424/?do=hand");
  if (rules) {
    await page.getByRole("combobox", { name: "Rules" }).tap();
    await page.getByRole("option", { name: rules }).tap();
  }
  return page;
};
async function monkey(seed, [width, height, rules]) {
  const name = `${rules ?? "Riichi"} at ${width}, seed ${seed}`;
  const page = await open(width, height, rules);
  const faults = [];
  page.on("pageerror", (error) => faults.push(String(error.stack ?? error).slice(0, 400)));
  page.on("console", (message) => message.type() === "error" && faults.push(message.text().slice(0, 300)));
  const { taps, odd } = await page.evaluate(async (start) => {
    let state = start;
    const random = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
    const taps = [], odd = [];
    const end = performance.now() + 25000;
    while (performance.now() < end && odd.length === 0) {
      // Another language opens the page again, which would end this.
      const top = [...document.querySelectorAll("[role=dialog],[role=menu],[role=listbox]")].at(-1) ?? document;
      let all = [...top.querySelectorAll("button,[role=menuitem],[role=option],[role=radio],[role=switch]")]
        .filter((e) => !e.disabled && !/photo|Preview|Scan|日本語|中文/.test(e.textContent + e.ariaLabel) && e.getClientRects().length);
      // Mostly tiles, or a hand would never fill up.
      const tiles = all.filter((e) => e.dataset.at);
      if (tiles.length && random() < 0.6) all = tiles;
      const one = all[Math.floor(random() * all.length)];
      if (!one) { document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await new Promise((d) => setTimeout(d, 60)); continue; }
      taps.push((one.ariaLabel || one.textContent).slice(0, 24));
      one.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
      one.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerType: "mouse" }));
      one.click();
      await new Promise((d) => setTimeout(d, 25));
      const text = document.body.innerText;
      if (/NaN|undefined|Infinity|\[object/.test(text)) odd.push(`nonsense: ${text.match(/.{0,30}(NaN|undefined|Infinity|\[object).{0,30}/)[0]}`);
      if (document.documentElement.scrollWidth > innerWidth + 1) odd.push(`wider than the screen by ${document.documentElement.scrollWidth - innerWidth}`);
      if (!document.querySelector("main")) odd.push("the page is gone");
    }
    return { taps, odd };
  }, seed);
  report(faults.length + odd.length === 0, `${name}: ${taps.length} taps`, `\n     ${[...new Set([...faults, ...odd])].slice(0, 4).join("\n     ")}\n     after ${taps.slice(-14).join(" > ")}`);
  await page.context().close();
}
const axe = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
async function audit(colorScheme) {
  const page = await open(390, 844, null, { colorScheme, reducedMotion: "reduce" });
  const look = async (name) => {
    await page.waitForTimeout(500);
    await page.evaluate(axe);
    const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations
      .map(({ id, nodes }) => `${id} x${nodes.length}: ${nodes[0].html.slice(0, 130)} | ${nodes[0].any[0]?.message ?? nodes[0].all[0]?.message ?? ""}`));
    report(found.length === 0, `accessible, ${colorScheme}: ${name}`, `\n     ${found.join("\n     ")}`);
  };
  const menu = async (item) => { await page.getByRole("button", { name: "Menu" }).tap(); await page.getByRole("menuitem", { name: item }).tap(); };
  await look("start");
  await page.getByRole("button", { name: "Called set" }).tap();
  await page.getByRole("button", { name: "Score", exact: true }).waitFor();
  await look("a scan to check");
  await page.getByRole("button", { name: "Score", exact: true }).tap();
  await look("a score");
  await menu("Settings");
  await look("settings");
  await page.getByRole("button", { name: "Done" }).tap();
  await menu("Reference");
  await look("the reference");
  for (const tab of ["Hands", "Points", "Fu"]) {
    await page.getByRole("radio", { name: tab, exact: true }).tap();
    await look(`the reference, ${tab}`);
  }
  await page.getByRole("button", { name: "Done" }).tap();
  await page.getByRole("button", { name: "Clear", exact: true }).tap();
  await menu("Keep score"); await page.getByRole("menuitem", { name: "East only" }).tap();
  await look("a scored game");
  const press = (name) => page.getByRole("button", { name, exact: true }).first().tap();
  await press("Riichi"); await press("Win"); await look("asking who won");
  await press("Won"); await press("Drew it");
  await page.getByRole("radio", { name: "Han and fu" }).tap(); await press("2");
  await look("a win by han and fu");
}
const PLACES = [[390, 664], [320, 568], [844, 390], [390, 664, "Hong Kong"], [390, 664, "Singapore"], [320, 568, "Taiwan"], [390, 664, "China"], [390, 664, "American"]];
const settled = (job) => job.catch((error) => report(false, "check", error.message.slice(0, 400)));
await Promise.all([settled(audit("light")), settled(audit("dark")), ...PLACES.slice(0, 4).map((place, i) => settled(monkey(first + i, place)))]);
await Promise.all(PLACES.slice(4).map((place, i) => settled(monkey(first + 4 + i, place))));
await browser.close();
server.httpServer.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
