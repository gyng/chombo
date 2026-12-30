// Scans a real photo, spoils what the reader says, and puts it right as a person would.
//   node tools/check-corrections.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = "runs/screens";
mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4406, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = 0;
const expect = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", what, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
};
// The photo: 234m 345678p with a red five, 3 4 8 8 sou, a gap, then 5 sou.
const HAND = ["2 man", "3 man", "4 man", "3 pin", "4 pin", "Red 5 pin", "6 pin", "7 pin", "8 pin", "3 sou", "4 sou", "8 sou", "8 sou", "5 sou"];
const SOU = 18;

/** `spoil` runs in the page on the found tiles, left to right, with `read(tile, [[kind, confidence], ...])`. */
async function scan(width, spoil, height = 844) {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => { failed++; console.log("FAIL", String(error)); });
  page.on("console", (m) => { if (m.type() === "error") { failed++; console.log("FAIL", m.text()); } });
  await page.addInitScript((source) => {
    window.spoil = new Function("found", "read", source);
    const Real = window.Worker;
    window.Worker = class extends Real {
      set onmessage(handler) {
        super.onmessage = (event) => {
          const { data } = event;
          if (Array.isArray(data.result) && data.result[0]?.guesses) {
            const found = data.result.sort((a, b) => a.quad[0][0] - b.quad[0][0]);
            for (const tile of found) tile.guesses[0].confidence = 0.99;
            const read = (tile, guesses) => { tile.guesses = guesses.map(([kind, confidence]) => ({ tile: { kind, red: false }, confidence })); };
            data.result = window.spoil(found, read) ?? found;
          }
          handler({ data });
        };
      }
    };
  }, spoil);
  await page.goto("http://localhost:4406/?do=hand");
  await photo(page);
  return page;
}
async function photo(page) {
  await page.locator("input[data-photo='Choose photo']").setInputFiles("data/hand.jpg");
  await page.waitForFunction(() => { const p = document.querySelector("section[aria-label=Hand] [role=status]"); return p && !p.textContent.includes("Reading"); });
}
const hand = (page) => page.locator("section[aria-label=Hand] button[aria-expanded]").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
const footer = async (page) => (await page.locator("footer [aria-live]").innerText()).split(/\n+/).filter(Boolean);
const points = async (page) => (await page.locator("footer dd").allInnerTexts()).join();
const tileAt = (page, at) => page.locator("section[aria-label=Hand] button[aria-expanded]").nth(at);
const panel = (page) => page.getByRole("group", { name: /^Swap / });
const pick = async (page, name) => {
  await panel(page).getByRole("button", { name: new RegExp(`^${name}(, as now)?$`) }).first().click();
  await panel(page).waitFor({ state: "detached" });
};
const score = (page) => page.getByRole("button", { name: "Score", exact: true }).click();
const LOOK = "Does it match the photo?";
const won = (names) => names.map((name, i) => (i === names.length - 1 ? `${name}, winning tile` : name));

const checks = {
  async "as read"() {
    const page = await scan(390, "");
    expect("as read: hand", await hand(page), won(HAND));
    expect("as read: score waits", [await footer(page), await points(page)], [[LOOK, "Tap a tile to swap it"], ""]);
    expect("as read: every tile has its photo", await page.locator("section[aria-label=Hand] [data-open] svg image").count(), 14);
    await score(page);
    expect("as read: scored", await points(page), "5,800");
    // Changes after that show at once.
    await tileAt(page, 5).click();
    await pick(page, "5 pin");
    expect("as read: a later swap rescored", await points(page), "2,900");
  },
  ...Object.fromEntries([390, 320].map((width) => [`doubtful at ${width}`, async () => {
    const page = await scan(width, `read(found[4], [[12, .55], [11, .3], [14, .1]]); read(found[10], [[${SOU + 5}, .75], [${SOU + 3}, .021]]);`);
    const at = (what) => `doubtful at ${width}: ${what}`;
    expect(at("footer"), await footer(page), [LOOK, "Not sure of 2 tiles, marked ?"]);
    expect(at("only those are marked"), (await hand(page)).filter((name) => name.includes("check this")), ["4 pin, check this", "6 sou, check this"]);
    expect(at("nothing covers the page"), await page.getByRole("dialog").count(), 0);
    expect(at("no advice yet"), await page.getByRole("region", { name: "What to discard" }).count(), 0);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/doubt-${width}.png` });
    await tileAt(page, 10).click();
    expect(at("highlights the same tile in the photo"), await page.locator("[data-open]").evaluateAll((all) => all.findIndex((one) => one.dataset.open === "true")), 10);
    // And back, by tapping the photo.
    await page.locator("[data-open]").nth(4).click();
    expect(at("tapping the photo opens its tile"), await panel(page).getAttribute("aria-label"), "Swap 4 pin");
    await tileAt(page, 10).click();
    expect(at("says what would complete it"), await panel(page).getByText("As 4 sou, the hand would be complete.").count(), 1);
    expect(at("fits"), await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    // It glides there, so look once the page has come to rest.
    await page.evaluate(async () => { for (let last = NaN; last !== scrollY;) { last = scrollY; await new Promise((next) => setTimeout(next, 200)); } });
    expect(at("likely tiles are in view"), await panel(page).getByRole("group", { name: "Likely tiles" }).evaluate((el) =>
      el.getBoundingClientRect().bottom < document.querySelector("footer").getBoundingClientRect().top), true);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/doubt-${width}-swap.png` });
    await pick(page, "4 sou");
    await score(page);
    expect(at("right in place, and no marks"), await hand(page), won(HAND));
    expect(at("scored"), await points(page), "5,800");
  }])),
  async "a doubtful tile that would complete the hand"() {
    const page = await scan(390, `read(found[10], [[${SOU + 5}, .6], [${SOU + 3}, .35]]);`);
    expect("completed: it is filled in, and still marked", (await hand(page)).filter((name) => name.includes("check this")), ["4 sou, check this"]);
    expect("completed: nothing else to say", await page.locator("section[aria-label=Hand] [role=status]").first().textContent(), "");
  },
  async "wrong with no hint"() {
    const page = await scan(390, `read(found[10], [[${SOU + 5}, 1]]);`);
    await score(page);
    expect("wrong with no hint: offers a discard", (await footer(page))[0], "Not a winning hand");
    // Tap it in the photo.
    await page.locator("[data-border]").nth(10).click();
    await pick(page, "4 sou");
    expect("wrong with no hint: fixed in place", [await hand(page), await points(page)], [won(HAND), "5,800"]);
  },
  async "five of a kind"() {
    const page = await scan(390, `read(found[9], [[${SOU + 7}, .9]]); read(found[10], [[${SOU + 7}, .85]]); read(found[13], [[${SOU + 7}, .97]]);`);
    expect("five of a kind", [await footer(page), await page.getByRole("button", { name: "Score", exact: true }).count()], [["More than four 8 sou"], 0]);
    expect("five of a kind: marks the least sure", (await hand(page))[10], "8 sou, check this");
  },
  async "one too many"() {
    const page = await scan(390, "const w = found[1].quad[0][0] - found[0].quad[0][0]; return [{ ...found[0], guesses: found[0].guesses.map((guess) => ({ ...guess, tile: { ...guess.tile } })), quad: found[0].quad.map(([x, y]) => [x - w, y - w * .07]) }, ...found];");
    expect("one too many: footer", await footer(page), ["Remove 1 tile"]);
    expect("one too many: none is dimmed yet", await page.locator("[data-border][data-outcome=unused]").count(), 0);
    await tileAt(page, 0).click();
    await panel(page).getByRole("button", { name: "Remove" }).click();
    expect("one too many: keeps the winning tile", await hand(page), won(HAND));
    expect("one too many: left out is dimmed", await page.locator("[data-border][data-outcome=unused]").count(), 1);
  },
  async "one missed"() {
    const page = await scan(390, "return found.filter((_, i) => i !== 10);");
    expect("one missed: footer", await footer(page), ["Add 1 more tile"]);
    await page.locator("section[aria-label=Hand] button:not([aria-expanded])").and(page.getByRole("button", { name: "4 sou", exact: true })).click();
    expect("one missed: the winning tile stays", (await hand(page)).filter((name) => name.includes("winning")), ["5 sou, winning tile"]);
    await score(page);
    expect("one missed: scored", await points(page), "5,800");
  },
  async "no gap"() {
    const page = await scan(390, "const w = found[1].quad[0][0] - found[0].quad[0][0]; const gap = found[13].quad[0][0] - found[12].quad[0][0] - w; found[13].quad = found[13].quad.map(([x, y]) => [x - gap, y]);");
    expect("no gap: asks", await footer(page), ["Which tile won? Tap it, then “Winning tile”."]);
    expect("no gap: marks none", (await hand(page)).filter((name) => name.includes("winning")), []);
    expect("no gap: can't score yet", await page.getByRole("button", { name: /^(Score|Show win)$/ }).count(), 0);
    await tileAt(page, 9).click();
    await panel(page).getByRole("button", { name: "Winning tile" }).click();
    expect("no gap: chosen, and put last", [(await hand(page)).at(-1), (await hand(page)).length], ["3 sou, winning tile", 14]);
    await score(page);
    expect("no gap: scored", await points(page) !== "", true);
  },
  async "caught"() {
    const page = await scan(390, "");
    await page.waitForFunction(() => !document.querySelector("[data-tumbling]"));
    await page.waitForTimeout(400);
    // Hold a tile up in the air, take it from there, and drop it on the fifth place.
    const [from, to] = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll("[data-hand] > [data-loose]")], middle = (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      const to = middle(tiles[4]);
      tiles[1].animate([{ transform: "translate(90px, -110px)" }, { transform: "translate(90px, -110px)" }], { duration: 5000 });
      return [middle(tiles[1]), to];
    });
    const touch = await page.context().newCDPSession(page);
    const finger = (type, x, y) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await finger("touchStart", ...from);
    await page.waitForTimeout(350);
    for (let i = 1; i <= 8; i++) { await finger("touchMove", from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await page.waitForTimeout(20); }
    await finger("touchEnd");
    await page.waitForTimeout(350);
    expect("caught in the air: lands under the finger", (await hand(page)).slice(0, 5), [HAND[0], ...HAND.slice(2, 5), HAND[1]]);
  },
  async "dragged"() {
    const page = await scan(390, "");
    const touch = await page.context().newCDPSession(page);
    const middle = async (at) => { const b = await tileAt(page, at).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const finger = (type, at) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
    const drag = async (from, to, shot) => {
      const a = await middle(from), b = await middle(to);
      await finger("touchStart", a);
      for (let i = 1; i <= 10; i++) { await finger("touchMove", [a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10]); await page.waitForTimeout(20); }
      if (shot) { await page.waitForTimeout(250); await page.screenshot({ path: `${out}/dragging.png` }); }
      await finger("touchEnd");
      await page.waitForTimeout(350);
    };
    await tileAt(page, 7).scrollIntoViewIfNeeded();
    // The tiles fly in from the photo first.
    await page.waitForFunction(() => !document.querySelector("[data-tumbling]"));
    await page.waitForTimeout(400);
    await drag(1, 4, true);
    const moved = [HAND[0], ...HAND.slice(2, 5), HAND[1], ...HAND.slice(5)];
    expect("dragged: along the row", await hand(page), won(moved));
    expect("dragged: isn't a tap", await panel(page).count(), 0);
    await drag(10, 13);
    expect("dragged: to the end wins", (await hand(page)).slice(-2), [HAND[13], `${HAND[10]}, winning tile`]);
    await drag(12, 13);
    expect("dragged: and back", (await hand(page)).at(-1), won(HAND).at(-1));
    expect("dragged: nothing left out of place", await page.locator("[data-hand] > [data-loose]").evaluateAll((all) => all.filter((one) => one.style.transform || one.dataset.lifted !== undefined).length), 0);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/winning.png` });
    const label = await tileAt(page, 13).evaluate((el) => getComputedStyle(el, "::before").content);
    expect("dragged: the winner is named", label, '"Winning"');
    const names = await hand(page), top = await page.evaluate(() => scrollY), from = await middle(10);
    await finger("touchStart", from);
    for (let i = 1; i <= 10; i++) { await finger("touchMove", [from[0], from[1] - i * 12]); await page.waitForTimeout(16); }
    await finger("touchEnd");
    await page.waitForTimeout(300);
    expect("dragged: up and down scrolls instead", [await hand(page), await page.evaluate(() => scrollY) > top], [names, true]);
    // Held still first, it can go to the other row.
    await page.evaluate(() => document.querySelector("[data-hand]").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(400);
    const held = await middle(8), above = await middle(1);
    await finger("touchStart", held);
    await page.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) { await finger("touchMove", [held[0] + (above[0] - held[0]) * i / 8, held[1] + (above[1] - held[1]) * i / 8]); await page.waitForTimeout(20); }
    await finger("touchEnd");
    await page.waitForTimeout(350);
    expect("dragged: up a row after a hold", (await hand(page))[1], names[8]);
    await score(page);
    expect("dragged: scored", await points(page), "5,800");
  },
  async "mid-game"() {
    const page = await scan(390, `const w = found[1].quad[0][0] - found[0].quad[0][0]; const gap = found[13].quad[0][0] - found[12].quad[0][0] - w; found[13].quad = found[13].quad.map(([x, y]) => [x - gap, y]); read(found[10], [[27, 1]]);`);
    await score(page);
    expect("mid-game: goes straight to the discard", await footer(page), ["Not a winning hand", "Best discard: East"]);
  },
  async "sideways phone"() {
    const page = await scan(844, `read(found[4], [[12, .55], [11, .3]]);`, 390);
    expect("sideways: bottom bar leaves room", await page.locator("footer").evaluate((el) => el.offsetHeight <= 90), true);
    await page.screenshot({ path: `${out}/doubt-sideways.png` });
  },
  async "cleared by mistake"() {
    const page = await scan(390, `read(found[4], [[12, .55], [11, .3]]);`);
    const before = [await hand(page), await footer(page)];
    await page.getByRole("button", { name: "Clear" }).click();
    expect("clear: empties it", await hand(page), []);
    await page.getByRole("button", { name: "Undo clear" }).click();
    expect("clear: undone, marks and all", [await hand(page), await footer(page)], before);
    expect("clear: undone with its photo", await page.locator("section[aria-label=Hand] [data-open] svg image").count(), 14);
    await page.goto("http://localhost:4406/?do=hand");
    expect("reload: forgets a hand nobody checked", await hand(page), []);
    await photo(page);
    await score(page);
    expect("score: takes the marked tiles as right", await hand(page), won(HAND));
    await page.reload();
    expect("reload: keeps a checked hand", await hand(page), won(HAND));
    await page.getByRole("button", { name: "Clear" }).click();
    await page.locator("section[aria-label=Hand] button:not([aria-expanded])").and(page.getByRole("button", { name: "East", exact: true })).click();
    expect("clear: no undo once a new hand is started", await page.getByRole("button", { name: "Undo clear" }).count(), 0);
  },
  async "nothing found"() {
    const page = await scan(390, "");
    await page.evaluate(() => { window.spoil = () => []; });
    await photo(page);
    expect("nothing found: the last hand is gone", [await hand(page), await footer(page)], [[], ["Add 14 more tiles"]]);
  },
};
try {
  const jobs = Object.entries(checks);
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      await job[1]().catch((error) => { failed++; console.log("FAIL", job[0], String(error).slice(0, 700)); });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
} finally {
  await browser.close();
  server.httpServer.close();
}
process.exit(failed ? 1 : 0);
