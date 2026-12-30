// Use the built app in a hidden browser, check what it reads, and save screenshots.
//   npm run build && node tools/check-app.mjs [folder for screenshots]
// The test pictures are made from data/real, which is not in the repository.
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = process.argv[2] ?? "runs/screens";
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4391, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const problems = [];
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  if (!ok) problems.push(name);
};

async function open(width, height, picture, options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => problems.push(String(error)) && console.log("FAIL", error));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()) && console.log("FAIL", m.text()));
  // Stand in for the phone's camera with a picture of a table, or refuse to open it.
  await page.addInitScript((source) => {
    navigator.mediaDevices.getUserMedia = async () => {
      if (!source) throw new DOMException("refused", "NotAllowedError");
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
      const context = canvas.getContext("2d");
      setInterval(() => context.drawImage(image, 0, 0), 100);
      context.drawImage(image, 0, 0);
      window.camera = canvas.captureStream(10);
      return window.camera;
    };
  }, picture && `data:image/jpeg;base64,${readFileSync(picture, "base64")}`);
  await page.goto("http://localhost:4391/?do=hand");
  return page;
}
const labels = (page, section) =>
  page.locator(`section[aria-label=${section}] button[aria-expanded]`)
    .evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").replace(", check this", "")).join("; "));
const read = (page) => page.waitForFunction(() => {
  // The camera has a status line of its own.
  if (document.querySelector("[role=dialog]")) return false;
  const all = [...document.querySelectorAll("p[role=status]")];
  return all.length > 0 && all.every((p) => !p.textContent.includes("Reading"));
}, null, { timeout: 60000 });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function guided(name, width, height, called, score) {
  const page = await open(width, height, `data/guide-${name}.jpg`);
  await page.getByRole("button", { name: "Scan hand" }).click();
  // One takes itself, and one is taken by hand.
  const byItself = name === "portrait";
  if (!byItself) await page.getByRole("button", { name: "Auto" }).click();
  await page.getByText(byItself ? "Full hand. Hold still." : "Full hand. Take the photo.").waitFor();
  expect(`${name}: live count`, (await page.locator("svg text").allTextContents()).join(", "), "Dora 1, Ura dora 1, Hand 10, Win 1, Called sets 3");
  await page.screenshot({ path: `${out}/camera-${name}.png` });
  if (!byItself) {
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Take photo" }).click();
  }
  await read(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/camera-${name}-result.png` });
  expect(`${name}: hand`, await labels(page, "Hand"),
    `2 man; 3 man; 4 man; 6 pin; 7 pin; 8 pin; 3 sou; 4 sou; 8 sou; 8 sou; 5 sou, winning tile; ${called}; ${called}; ${called}`);
  expect(`${name}: dora`, await labels(page, "Win"), "4 pin");
  expect(`${name}: no score before a look`, await page.locator("footer dd").count(), 0);
  await page.getByRole("button", { name: "Score" , exact: true }).click();
  expect(`${name}: score`, (await page.locator("footer dd").allTextContents()).join(), score);
  expect(`${name}: camera is off afterwards`, await page.evaluate(() => window.camera.getTracks()[0].readyState), "ended");
  expect(`${name}: fits the screen`, await overflow(page), 0);
  await page.context().close();
}

async function table(name, inGame) {
  const page = await open(390, 844, `data/table-${name}.jpg`);
  const label = `table ${name}`;
  if (inGame) {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East and South" }).click();
    // Whoever is picked here, the table knows better.
    await page.getByRole("button", { name: "Win", exact: true }).click();
    await page.getByRole("button", { name: "Won", exact: true }).first().click();
    await page.getByRole("button", { name: "Drew it" }).click();
    await page.getByRole("radio", { name: "Tiles" }).click();
  }
  await page.getByRole("button", { name: "Scan hand" }).click();
  await page.getByRole("radio", { name: "Whole table" }).click();
  await page.getByRole("radio", { name: "South", exact: true }).click();
  await page.locator("svg rect").first().waitFor();
  await page.waitForFunction(() => Number(document.querySelector("[data-followed]")?.dataset.followed) > 20);
  await page.screenshot({ path: `${out}/table-${name}.png` });
  const started = Date.now();
  await page.getByRole("button", { name: "Take photo" }).click();
  await read(page);
  console.log(`     ${label}: read in ${((Date.now() - started) / 1000).toFixed(1)} s, with loading`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/table-${name}-result.png` });
  expect(`${label}: hand`, await labels(page, "Hand"),
    "2 man; 3 man; 4 man; 5 man; 6 man; 7 man; 6 pin; 7 pin; 8 pin; 3 sou; 4 sou; 8 sou; 8 sou; 5 sou, winning tile");
  expect(`${label}: says`, await page.locator("p[role=status]").first().innerText(), inGame
    ? "South declared riichi on the table. Tap Riichi under their points to count it." : "Check the hand and how it was won.");
  if (inGame) await page.locator("section[aria-label=Game]").getByRole("button", { name: "Riichi" }).nth(1).click();
  await page.getByRole("button", { name: "Score", exact: true }).click();
  // Riichi, tanyao and pinfu off a discard.
  expect(`${label}: score`, (await page.locator("footer dd").allTextContents()).join(), "3,900");
  const replay = page.locator("section[aria-label=Replay]");
  await replay.scrollIntoViewIfNeeded();
  expect(`${label}: ending`, (await replay.innerText()).includes("South wins from West"), true);
  if (inGame) {
    await page.getByRole("button", { name: "Record", exact: true }).click();
    await page.locator("[data-tier='1'][data-part=end]").waitFor();
    await page.getByRole("button", { name: "Done" }).click();
    // 3,900 from West, and the riichi stick comes back.
    // The points only start moving now.
    await page.waitForTimeout(1500);
    expect(`${label}: recorded`, (await page.locator("section[aria-label=Game] li").allInnerTexts()).map((t) => t.match(/\d\d,\d{3}/)[0]).join(" "),
      "25,000 28,900 21,100 25,000");
    expect(`${label}: ready for the next hand`, await page.getByRole("button", { name: "Win", exact: true }).count(), 1);
    await page.context().close();
    return;
  }
  await page.evaluate(() => document.querySelector("section[aria-label=Replay]").scrollIntoView());
  await page.screenshot({ path: `${out}/table-${name}-replay.png` });
  await replay.getByRole("slider").press("Home");
  expect(`${label}: start`, (await replay.innerText()).includes("Start of the hand"), true);
  await replay.getByRole("slider").press("ArrowRight");
  expect(`${label}: first discard`, (await replay.innerText()).includes("East discards East"), true);
  expect(`${label}: fits the screen`, await overflow(page), 0);
  await page.context().close();
}

async function refused() {
  const page = await open(390, 844, null);
  await page.getByRole("button", { name: "Scan hand" }).click();
  expect("refused: says why", await page.getByRole("alert").locator("p").innerText(), "The browser is not allowed to use the camera.");
  await page.screenshot({ path: `${out}/camera-refused.png` });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Use phone camera" }).click();
  expect("refused: opens the phone camera", Boolean(await chooser), true);
  await page.context().close();
}

async function unguided() {
  const page = await open(390, 844, null);
  await page.locator('input[data-photo="Scan dora indicators"]').setInputFiles("data/real/dora-wanpai.jpg");
  await read(page);
  await page.locator('input[data-photo="Choose photo"]').setInputFiles("data/hand.jpg");
  await read(page);
  expect("chosen photo: hand", await labels(page, "Hand"),
    "2 man; 3 man; 4 man; 3 pin; 4 pin; Red 5 pin; 6 pin; 7 pin; 8 pin; 3 sou; 4 sou; 8 sou; 8 sou; 5 sou, winning tile");
  expect("chosen photo: keeps the dora", await labels(page, "Win"), "2 pin");
  await page.getByRole("button", { name: "Score", exact: true }).click();
  expect("chosen photo: score", (await page.locator("footer dd").allTextContents()).join(), "11,600");
  await page.context().close();
}

async function game() {
  for (const width of [320, 390]) {
    const page = await open(width, 700, null);
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Keep score" }).click(); await page.getByRole("menuitem", { name: "East and South" }).click();
    expect(`game at ${width}: fits the screen`, await overflow(page), 0);
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    expect(`game at ${width}: a draw fits too`, await overflow(page), 0);
    await page.context().close();
  }
}

try {
  // The live view keeps a processor busy, so only a few at once.
  const jobs = [
    () => table("4k", true), () => table("portrait", false), () => guided("portrait", 390, 844, "East", "2,900"),
    () => guided("landscape", 844, 390, "Red", "1,500"), refused, unguided, game,
  ];
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      await job().catch((error) => { problems.push(String(error)); console.log("FAIL", String(error).slice(0, 400)); });
    }
  };
  await Promise.all([worker(), worker()]);
} finally {
  await browser.close();
  await server.close();
}
console.log(problems.length === 0 ? "all passed" : `${problems.length} problems`);
process.exit(problems.length === 0 ? 0 : 1);
