// The app as something installed: the browser agrees it can be, shortcuts, shared photos, updates and the screen staying on.
//   npm run build && node tools/check-pwa.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg" };
/** Its own server, so that a new version can appear while a page is open. */
const serve = (port) => new Promise((ready) => {
  const site = { url: `http://localhost:${port}/`, worker: (source) => source };
  createServer(async (request, reply) => {
    const path = new URL(request.url, site.url).pathname.slice(1) || "index.html";
    if (path === "index.html" && site.stuck) return;
    const body = await readFile(join("dist", path)).catch(() => null);
    reply.writeHead(body ? 200 : 404, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "no-cache" });
    reply.end(path === "sw.js" && body ? site.worker(String(body)) : body);
  }).listen(port, () => ready(site));
});
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failed = false;
const expect = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
  failed ||= !ok;
};
const open = async (url, options = {}, setup) => {
  if (!url.includes("?")) url += "?do=hand";
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => expect("no errors", String(error), ""));
  if (setup) await page.addInitScript(setup);
  await page.goto(url);
  return page;
};
const ruled = (page) => page.waitForFunction(() => navigator.serviceWorker.controller);
const menu = async (page, name) => {
  await page.getByRole("button", { name: "Menu" }).tap();
  await page.getByRole("menuitem", { name }).tap();
};
const [plain, updating, weak] = await Promise.all([serve(4421), serve(4422), serve(4423)]);

const checks = {
  async installable() {
    const page = await open(plain.url);
    await ruled(page);
    const cdp = await page.context().newCDPSession(page);
    expect("manifest has no errors", (await cdp.send("Page.getAppManifest")).errors, []);
    // A private window, as these are, is never offered it.
    expect("the browser would install it", (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito"), []);
    const manifest = await (await fetch(`${plain.url}manifest.webmanifest`)).json();
    const files = [...manifest.icons, ...manifest.screenshots, ...manifest.shortcuts.flatMap((s) => s.icons)].map(({ src }) => src);
    expect("its pictures exist", (await Promise.all(files.map((src) => fetch(plain.url + src)))).filter((r) => !r.ok).length, 0);
  },
  async offered() {
    const page = await open(plain.url);
    await menu(page, "Settings");
    await page.getByRole("dialog", { name: "Settings" }).waitFor();
    expect("not offered until it can be", await page.getByRole("button", { name: "Install app" }).count(), 0);
    await page.evaluate(() => dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: async () => { window.asked = true; } })));
    await page.getByRole("button", { name: "Install app" }).tap();
    expect("Install app asks the browser", await page.evaluate(() => window.asked), true);
  },
  async apple() {
    const page = await open(plain.url, { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1" });
    await menu(page, "Settings");
    await page.getByRole("button", { name: "Install app" }).tap();
    await page.getByRole("dialog", { name: "Install Chombo" }).waitFor();
    expect("an iPhone gets the steps", await page.getByRole("dialog").getByRole("listitem").count(), 3);
    await page.waitForTimeout(400);
    await page.screenshot({ path: "runs/screens/pwa-steps.png" });
  },
  async shortcuts() {
    const page = await open(`${plain.url}?do=guide`);
    await page.getByRole("dialog", { name: "Reference" }).waitFor();
    expect("a shortcut is forgotten once followed", page.url(), plain.url);
  },
  async sharing() {
    const page = await open(plain.url);
    await ruled(page);
    // What the phone does when a photo is shared to the app.
    await page.evaluate(() => {
      const form = Object.assign(document.createElement("form"), { method: "post", action: "share", enctype: "multipart/form-data" });
      form.append(Object.assign(document.createElement("input"), { type: "file", name: "photo", id: "shared" }));
      document.body.append(form);
    });
    await page.locator("#shared").setInputFiles("dist/examples/simple.jpg");
    await page.evaluate(() => document.querySelector("#shared").form.submit());
    await page.getByRole("button", { name: "Score", exact: true }).tap();
    expect("a shared photo is read", await page.locator("footer dd").first().innerText(), "5,800");
    expect("a shared photo is not kept", await page.evaluate(async () => (await (await caches.open("chombo-shared")).keys()).length), 0);
  },
  async awake() {
    const page = await open(plain.url, {}, () => {
      window.locks = 0;
      navigator.wakeLock.request = async () => { window.locks++; return { release: async () => { window.locks--; } }; };
    });
    expect("the screen may sleep", await page.evaluate(() => window.locks), 0);
    await menu(page, "Keep score"); await page.getByRole("menuitem", { name: "East only" }).tap();
    await page.getByText("East 1").waitFor();
    expect("the screen stays on in a game", await page.evaluate(() => window.locks), 1);
  },
  async weakSignal() {
    const page = await open(weak.url);
    await ruled(page);
    // Opened by itself, this must not be kept as the app.
    await page.goto(`${weak.url}examples/simple.jpg`);
    weak.stuck = true;
    const began = Date.now();
    await page.goto(`${weak.url}?do=hand`);
    await page.getByRole("button", { name: "Scan hand" }).waitFor();
    expect("opens though the network never answers", Date.now() - began < 10000, true);
  },
  async photosLetGo() {
    const page = await open(plain.url, {}, () => {
      window.held = new Set();
      const make = URL.createObjectURL, drop = URL.revokeObjectURL;
      URL.createObjectURL = (what) => { const url = make.call(URL, what); window.held.add(url); return url; };
      URL.revokeObjectURL = (url) => { window.held.delete(url); drop.call(URL, url); };
    });
    for (let hand = 0; hand < 3; hand++) {
      await page.getByRole("button", { name: "Simple" }).tap();
      await page.getByRole("button", { name: "Score", exact: true }).tap();
      await page.getByRole("button", { name: "Clear", exact: true }).tap();
      await page.getByRole("button", { name: "Undo clear" }).waitFor();
    }
    await page.waitForTimeout(500);
    expect("only the photo that can come back is held", await page.evaluate(() => window.held.size), 1);
    await page.getByRole("button", { name: "Undo clear" }).tap();
    await page.waitForTimeout(500);
    expect("it comes back whole", await page.evaluate(async () => {
      const urls = [...window.held];
      return [urls.length, (await (await fetch(urls[0])).blob()).size > 1000];
    }), [1, true]);
  },
  async updates() {
    const page = await open(updating.url);
    await ruled(page);
    const look = () => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    const settled = () => page.evaluate(async () => {
      for (;;) {
        const { waiting, installing, active } = await navigator.serviceWorker.getRegistration();
        if (!waiting && !installing && active.state === "activated") return;
        await new Promise((next) => setTimeout(next, 50));
      }
    });
    updating.worker = (source) => `${source}// same page, new worker`;
    await look();
    await settled();
    expect("no notice for a version already open", await page.getByText("A new version is ready").count(), 0);
    // As if the open page were from before.
    const script = (await readFile("dist/index.html", "utf8")).match(/assets\/index-[^"]+\.js/)[0];
    updating.worker = (source) => source.replaceAll(`"${script}"`, `"assets/index-next.js"`).replace(/kept\.addAll\(SMALL/, "kept.addAll(SMALL.filter((path) => !path.includes('index-next'))");
    await look();
    await page.getByText("A new version is ready").waitFor();
    expect("it links to what is new", await page.getByRole("link", { name: "What’s new" }).count(), 1);
    await page.screenshot({ path: "runs/screens/whats-new-notice.png" });
    await page.waitForTimeout(400);
    await page.screenshot({ path: "runs/screens/pwa-update.png" });
    await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Update" }).tap()]);
    await settled();
    expect("Update brings in the new one", await page.evaluate(() => navigator.serviceWorker.controller !== null), true);
  },
};
await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => expect(name, error.message.slice(0, 400), ""))));
await browser.close();
console.log(failed ? "some failed" : "all passed");
process.exit(failed ? 1 : 0);
