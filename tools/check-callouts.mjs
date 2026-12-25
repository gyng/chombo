// Play wins of every size and style in a hidden browser, and save what each one looks like.
//   npm run build && node tools/check-callouts.mjs [sizes|styles] [port]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = "runs/callouts";
const part = process.argv[2] ?? "all", port = Number(process.argv[3] ?? 4392);
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const problems = [];
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  if (!ok) problems.push(name);
};
const SUITS = { m: "man", p: "pin", s: "sou" };
const HONORS = ["East", "South", "West", "North", "White", "Green", "Red"];
const names = (text) => text.split(" ").flatMap((group) => [...group.slice(0, -1)].map((n) =>
  group.at(-1) === "z" ? HONORS[n - 1] : n === "0" ? `Red 5 ${SUITS[group.at(-1)]}` : `${n} ${SUITS[group.at(-1)]}`));

const TANYAO = "234567m 678p 3488s";
const WINS = [
  { name: "2000", hand: `${TANYAO} 5s`, tier: 0, lines: 2 },
  { name: "3900", hand: `${TANYAO} 5s`, riichi: true, tier: 1, lines: 3 },
  { name: "8000", hand: `${TANYAO} 0s`, riichi: true, dora: "3m", tier: 2, lines: 5 },
  { name: "12000", hand: `${TANYAO} 0s`, riichi: true, dora: "7s", tier: 3, lines: 5 },
  { name: "16000", hand: `${TANYAO} 0s`, riichi: true, dora: "77s", tier: 4, lines: 5 },
  { name: "24000", hand: `${TANYAO} 0s`, riichi: true, dora: "777s 3m", tier: 5, lines: 5 },
  { name: "32000", hand: "19m 19p 19s 1234567z 1z", tier: 6, lines: 1 },
];

async function play(win, options = {}) {
  const { label = win.name, width = 390, height = 844, skip = false, gl = true, style = "inferno", ...more } = options;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, ...more });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => { problems.push(String(error)); console.log("FAIL", label, String(error)); });
  page.on("console", (m) => { if (m.type() === "error" && gl) { problems.push(m.text()); console.log("FAIL", label, m.text()); } });
  await page.addInitScript((name) => localStorage.setItem("chombo.style", name), style);
  const heard = [];
  page.on("request", (r) => r.url().includes("/sounds/") && heard.push(r.url().split("/sounds/")[1].replace(".mp3", "")));
  if (!gl) await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type.startsWith("webgl") ? null : real.call(this, type, ...rest); };
  });
  await page.goto(`http://localhost:${port}/?do=hand`);
  const picker = page.locator("section[aria-label=Hand] > div").last();
  for (const tile of names(win.hand)) await picker.getByRole("button", { name: tile, exact: true }).click();
  // The dealer would win half as much again.
  await page.locator("[aria-label='Seat wind']").getByRole("radio", { name: "South" }).click();
  if (win.dora) {
    await page.getByRole("radio", { name: "Dora", exact: true }).click();
    for (const tile of names(win.dora)) await picker.getByRole("button", { name: tile, exact: true }).click();
  }
  if (win.riichi) await page.getByRole("radiogroup", { name: "Riichi" }).or(page.getByRole("group", { name: "Riichi" })).getByRole("radio", { name: "Yes" }).click();
  await page.getByRole("button", { name: "Show win" }).click();
  const stage = page.locator("[data-tier]");
  await stage.waitFor();
  expect(`${label}: level`, await stage.getAttribute("data-tier"), String(win.tier));
  if (skip) await stage.click({ position: { x: 20, y: 20 } });
  else {
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${label}-1.png` });
    await page.locator(`[data-tier] li:nth-child(${win.lines})`).waitFor();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/${label}-2.png` });
  }
  await page.locator("[data-part=end]").waitFor();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${out}/${label}-3.png` });
  if (win.tier === 6) { await page.waitForTimeout(1600); await page.screenshot({ path: `${out}/${label}-4.png` }); }
  expect(`${label}: lines`, await stage.locator("li").count(), win.lines);
  expect(`${label}: points`, (await stage.getByRole("status").innerText()).includes(Number(win.name).toLocaleString("en-US")), true);
  const frames = await page.evaluate(() => new Promise((done) => {
    let count = 0; const from = performance.now();
    const next = () => { count++; if (performance.now() - from > 1000) done(count); else requestAnimationFrame(next); };
    requestAnimationFrame(next);
  }));
  console.log(`     ${label}: ${frames} frames a second; ${[...new Set(heard)].length} sounds`);
  await page.getByRole("button", { name: "Done" }).click();
  expect(`${label}: closes`, await stage.count(), 0);
  await context.close();
}

try {
  // A few at a time, so the graphics card is not what limits them.
  const jobs = [
    ...(part === "styles" ? [] : [
      ...WINS.map((win) => () => play(win)),
      () => play(WINS[2], { label: "8000-landscape", width: 844, height: 390 }),
      () => play(WINS[3], { label: "12000-skipped", skip: true }),
      () => play(WINS[2], { label: "8000-calm", reducedMotion: "reduce" }),
      () => play(WINS[2], { label: "8000-no-webgl", gl: false }),
    ]),
    ...(part === "sizes" ? [] : ["neon", "showdown", "bowling", "fever"].flatMap((style) =>
      [WINS[0], WINS[2], WINS[6]].map((win) => () => play(win, { style, label: `${style}-${win.name}` })))),
  ];
  const worker = async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job().catch((e) => { problems.push(String(e)); console.log("FAIL", String(e).slice(0, 400)); }); };
  await Promise.all([worker(), worker(), worker(), worker()]);
} finally {
  await browser.close();
  await server.close();
}
console.log(problems.length === 0 ? "all passed" : `${problems.length} problems`);
process.exit(problems.length === 0 ? 0 : 1);
