// Plays whole games against the computer on the page itself, with time running faster. Pictures go in runs/screens/play.
//   npm run build && node tools/check-play.mjs [folder of the build]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

mkdirSync("runs/screens/play", { recursive: true });
const server = await preview({ preview: { port: 4482, strictPort: true }, logLevel: "error", build: { outDir: process.argv[2] ?? "dist" } });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  failed ||= !ok;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
};

/** How long a game lasts is down to luck, so not every one has to. */
let ended = 0;
async function game(width, height, deep, muted) {
  const at = `${width}x${height}${deep ? " in 3D" : ""}`;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block", reducedMotion: "reduce", locale: "en-US" });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(([deep, muted]) => {
    localStorage.setItem("chombo.muted", muted ? "yes" : "no");
    localStorage.setItem("chombo.voice", "anime");
    // Everything that is played, by its file or as a click or a chime, and how loud it gets at the speakers.
    window.heard = []; window.loudest = 0; window.called = []; window.offered = [];
    const named = new WeakMap(), { fetch: get } = window;
    window.fetch = async (...asked) => {
      const answer = await get(...asked), name = /sounds\/(.+)\.mp3/.exec(String(asked[0]))?.[1];
      if (name) { const read = answer.arrayBuffer.bind(answer); answer.arrayBuffer = async () => { const bytes = await read(); named.set(bytes, name); return bytes; }; }
      return answer;
    };
    const { decodeAudioData } = BaseAudioContext.prototype, { start } = AudioBufferSourceNode.prototype, { connect } = AudioNode.prototype;
    BaseAudioContext.prototype.decodeAudioData = async function (bytes) { const name = named.get(bytes), sound = await decodeAudioData.call(this, bytes); named.set(sound, name); return sound; };
    AudioBufferSourceNode.prototype.start = function (...when) {
      window.heard.push([performance.now(), named.get(this.buffer) ?? (this.buffer.duration > 0.3 ? "chime" : "click")]);
      return start.apply(this, when);
    };
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        const ear = this.context.createAnalyser(), samples = new Float32Array(2048);
        connect.call(this, ear);
        setInterval(() => { ear.getFloatTimeDomainData(samples); for (const one of samples) window.loudest = Math.max(window.loudest, Math.abs(one)); }, 40);
      }
      return connect.call(this, to, ...rest);
    };
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches("[data-board] > strong[data-place]")) window.called.push([performance.now(), node.textContent.toLowerCase()]);
        for (const one of [node, ...node.querySelectorAll("button")]) if (one.matches("[data-win=true]")) window.offered.push(performance.now());
      }
    }).observe(document, { childList: true, subtree: true });
    if (!localStorage.getItem("chombo.graphics")) localStorage.setItem("chombo.graphics", JSON.stringify({ chosen: deep || "flat" }));
    const real = window.setTimeout;
    window.setTimeout = (run, wait, ...rest) => real(run, wait >= 100 && wait <= 700 ? wait / 12 : wait, ...rest);
  }, [deep, muted]);
  const shoot = (name) => page.screenshot({ path: `runs/screens/play/${width}x${height}-${name}.png` });
  await page.goto("http://localhost:4482/");
  await page.getByRole("button", { name: "Play mahjong" }).tap();
  await page.getByRole("button", { name: "East only" }).tap();
  await page.locator("[data-hand] > button").first().waitFor();

  if (deep) {
    await page.locator("main[data-deep=on]").waitFor();
    expect(`${at}: the table is drawn`, await page.locator("main > canvas:not([hidden])").evaluate((canvas) => canvas.width > innerWidth), true);
  }

  /** What is wrong with the table as it stands. */
  const faults = () => page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push("bigger than the screen");
    for (const e of document.querySelectorAll("[data-hand] > button, [data-name], section[aria-label] button, header button")) {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) out.push(`off the screen: ${e.ariaLabel ?? e.textContent}`);
    }
    // Everybody's discards must stay clear of each other.
    const ponds = [...document.querySelectorAll("[data-board] ol")].map((pond) => [...pond.children].map((e) => e.getBoundingClientRect()));
    for (const [i, one] of ponds.entries()) for (const other of ponds.slice(i + 1)) {
      if (one.some((a) => other.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2))) out.push("discards on top of each other");
    }
    // Names stay readable on the flat table. In 3D its tiles are drawn elsewhere.
    if (!document.querySelector("main[data-deep=on]")) {
      const tiles = [...document.querySelectorAll("[data-board] [data-meld] > *, [data-board] [data-hand-of] > *")].filter((e) => !e.closest("[data-meld]")?.getAnimations().length).map((e) => e.getBoundingClientRect());
      for (const name of document.querySelectorAll("[data-name]")) {
        const a = name.getBoundingClientRect();
        if (tiles.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2)) out.push(`tiles over a name: ${name.textContent}`);
      }
    }
    if (/NaN|undefined|\[object/.test(document.body.innerText)) out.push("nonsense");
    return [...new Set(out)];
  });

  /** Everything heard since the page was last loaded. */
  const listen = () => page.evaluate(() => {
    const within = (from, to, ...names) => window.heard.some(([at, name]) => at >= from && at <= to && names.includes(name));
    const wins = window.heard.filter(([, name]) => /\/(ron|tsumo)$/.test(name)).map(([at]) => at);
    return {
      kinds: [...new Set(window.heard.map(([, name]) => name))], loudest: window.loudest,
      silent: window.called.filter(([at, what]) => !within(at - 200, at + 2000, `anime/${what}`)).map(([, what]) => what),
      quiet: window.offered.filter((at) => !within(at - 400, at + 400, "chime")).length,
      twice: wins.filter((at, i) => i > 0 && at - wins[i - 1] < 900).length, calls: window.called.length, wins: wins.length,
    };
  });
  const wrong = new Set(), sums = new Set(), seen = {};
  let hands = 0, reloaded = false;
  const until = Date.now() + 55000;
  while (Date.now() < until) {
    const now = await page.evaluate(() => {
      const has = (name) => [...document.querySelectorAll("button")].some((e) => e.textContent.trim() === name && !e.disabled);
      return {
        win: document.querySelector("[role=dialog]") !== null, over: has("Play again"), next: has("Next hand"),
        ask: ["Tsumo", "Ron", "Riichi", "Skip"].find(has) ?? null, mine: /Your turn|Hint|Tap it again|Furiten|Choose a tile/.test(document.querySelector("[role=status]")?.textContent ?? ""),
      };
    });
    if (now.win) {
      if (!seen.win) { seen.win = true; await page.waitForTimeout(900); await shoot("win"); }
      await page.keyboard.press("Escape"); await page.waitForTimeout(150); continue;
    }
    if (now.over || now.next) {
      hands++;
      (await faults()).forEach((fault) => wrong.add(`after a hand: ${fault}`));
      sums.add(await page.evaluate(() => {
        const points = [...document.querySelectorAll("section[aria-label=Points] li b")].reduce((sum, e) => sum + Number(e.textContent.replace(/,/g, "")), 0);
        return points + 1000 * Number(/(\d+) stick/.exec(document.querySelector("[data-board]").innerText)?.[1] ?? 0);
      }));
      if (!seen.result) { seen.result = true; await shoot("result"); }
      if (now.over) break;
      await page.getByRole("button", { name: "Next hand" }).tap();
      continue;
    }
    if (now.ask) {
      if (!seen[now.ask]) { seen[now.ask] = true; await shoot(now.ask); (await faults()).forEach((fault) => wrong.add(`${now.ask}: ${fault}`)); }
      await page.getByRole("button", { name: now.ask, exact: true }).tap().catch(() => {});
      if (now.ask === "Riichi") {
        await page.locator("[data-hand] > button:not([data-off=true])").last().tap().catch(() => {});
        await page.locator("[data-hand] > button[data-lifted=true]").tap({ timeout: 1000 }).catch(() => {});
      }
      continue;
    }
    if (now.mine) {
      if (!seen.turn && await page.locator("[data-board] ol > li").count() > 44) { seen.turn = true; await shoot("turn"); (await faults()).forEach((fault) => wrong.add(`turn: ${fault}`)); }
      if (!reloaded && await page.locator("[data-board] ol > li").count() > 8) {
        reloaded = true;
        const before = await page.locator("[data-hand] > button").evaluateAll((all) => all.map((e) => e.ariaLabel));
        await page.reload(); await page.locator("[data-hand] > button").first().waitFor();
        expect(`${at}: the hand is kept through a reload`, await page.locator("[data-hand] > button").evaluateAll((all) => all.map((e) => e.ariaLabel)), before);
        // Turned on its side and back, halfway through choosing a tile.
        await page.locator("[data-hand] > button").nth(3).tap();
        await page.setViewportSize({ width: height, height: width }); await page.waitForTimeout(300);
        expect(`${at}: turning the phone keeps the hand and the lifted tile`, [
          await page.locator("[data-hand] > button").evaluateAll((all) => all.map((e) => e.ariaLabel)), await page.locator("[data-hand] > button").nth(3).getAttribute("data-lifted"), await faults(),
        ], [before, "true", []]);
        await page.setViewportSize({ width, height }); await page.waitForTimeout(200);
        continue;
      }
      // Throw what the hint says, which wins hands now and then.
      if (!seen.hints) {
        seen.hints = true;
        await page.getByRole("button", { name: "Menu" }).tap(); await page.getByRole("menuitem", { name: "Show hints" }).tap();
        await page.locator("[data-best=true]").first().waitFor({ timeout: 4000 }).catch(() => wrong.add("no hint"));
      }
      const pick = page.locator("[data-hand] > button[data-best=true]:not([data-off=true]), [data-hand] > button[data-drew=true]:not([data-off=true])").first();
      const one = await pick.count() ? pick : page.locator("[data-hand] > button:not([data-off=true])").last();
      await one.tap({ timeout: 1500 }).catch(() => {});
      await page.locator("[data-hand] > button[data-lifted=true]").tap({ timeout: 1500 }).catch(() => {});
      continue;
    }
    await page.waitForTimeout(40);
  }
  ended += await page.getByRole("button", { name: "Play again" }).count();
  // Looks are chosen from the game's own menu, shown at once and kept.
  if (await page.locator("[role=dialog]").count()) await page.keyboard.press("Escape");
  const pick = async (list, one) => { await page.getByRole("button", { name: "Menu" }).tap(); await page.getByRole("menuitem", { name: list, exact: true }).tap(); await page.getByRole("menuitem", { name: one, exact: true }).tap(); };
  await pick("Table", "Crimson"); await pick("Tiles", "Midnight"); await pick("Calls", "Ink");
  const sample = await page.locator("[data-called-out=pon][data-calls=ink]").waitFor({ state: "attached", timeout: 2000 }).then(() => true, () => false);
  expect(`${at}: the table, tiles and calls can be changed, and a call is shown off`, [
    sample, await page.evaluate(() => ["table", "tiles", "calls"].map((key) => localStorage.getItem(`chombo.${key}`))), await page.evaluate(() => getComputedStyle(document.querySelector("main")).backgroundImage.includes("111, 26, 36")),
  ], [true, ["crimson", "midnight", "ink"], true]);
  expect(`${at}: ${hands} hands, and no points lost`, [hands > 1, [...sums]], [true, [100000]]);
  expect(`${at}: nothing sticks out or overlaps (${Object.keys(seen).join(", ")})`, [...wrong], []);
  const { kinds, loudest, silent, quiet, twice, calls, wins } = await listen();
  expect(`${at}: ${calls} calls and ${wins} wins are said once, and every chance to win chimes`, [silent, quiet, twice, calls > 0, kinds.includes("chime"), kinds.includes("click")], [[], 0, 0, true, true, true]);
  expect(`${at}: ${muted ? "silent when muted" : "it can be heard"} (${kinds.join(", ")})`, muted ? loudest < 0.001 : loudest > 0.02, true);
  if (deep) {
    expect(`${at}: it keeps up`, await page.locator("main[data-deep=on]").count(), 1);
    await page.locator("main > canvas:not([hidden])").evaluate((canvas) => canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
    await page.locator("main[data-deep=off]").waitFor();
    expect(`${at}: the flat table takes over when the graphics give up`, await page.locator("[data-board] ol").first().evaluate((e) => getComputedStyle(e.closest("section")).opacity), "1");
  }
  while (await page.getByRole("dialog").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(150); }
  await page.getByRole("button", { name: "Home" }).tap();
  await page.getByRole("button", { name: /Play mahjong|Back to your mahjong game/ }).waitFor();
  expect(`${at}: no errors`, errors, []);
  await context.close();
}
await Promise.all([game(393, 659, "high", false), game(375, 553, "", false), game(844, 390, "", true), game(734, 340, "medium", true)].map((one) => one.catch((error) => expect("finished", error.message.slice(0, 300), "without errors"))));
expect("a game was played to the end", ended > 0, true);
await browser.close();
server.httpServer.close();
process.exit(failed ? 1 : 0);
