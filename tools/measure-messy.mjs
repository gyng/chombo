// How well are messy photos read? Prints what went wrong, and keeps what was found for later looks.
//   python tools/make_messy_photos.py && node tools/measure-messy.mjs [part of a name]
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const folder = process.env.PHOTOS ?? "data/messy", truth = JSON.parse(readFileSync(`${folder}/truth.json`, "utf8"));
const names = Object.keys(truth).filter((name) => name.includes(process.argv[2] ?? ""));
const port = Number(process.env.PORT ?? 4436);
const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };
const server = await createServer({ server: { port, strictPort: true, headers }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const seen = {}, queue = [...names];
await Promise.all(Array.from({ length: Number(process.env.PAGES ?? 2) }).map(async () => {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(30000);
  if (process.env.LOG) { page.on("console", (m) => console.log(m.text().slice(0, 300))); page.on("pageerror", (e) => console.log(String(e))); }
  await page.goto(`http://localhost:${port}/manifest.webmanifest`);
  while (queue.length > 0) {
    const name = queue.shift();
    if (process.env.LOG) console.log(new Date().toISOString().slice(17, 22), name);
    seen[name] = await page.evaluate(async ({ data, layout, src }) => {
      const { scan } = await import(`${src}/scan/scan.ts`), { tileName } = await import(`${src}/score/tiles.ts`), { doubtsIn } = await import(`${src}/app/checks.ts`), { EMPTY, possible, toHand, toSituation } = await import(`${src}/hand/draft.ts`), { scoreHand } = await import(`${src}/score/score.ts`);
      const photo = await (await fetch(`data:image/jpeg;base64,${data}`)).blob();
      const { found, change, reads, winnerClear, message, width, height } = await scan(photo, { target: "hand", layout });
      // As marked in the app.
      const wins = (own) => {
        const hand = toHand(own), scored = hand && scoreHand(hand, toSituation(own));
        return !scored || scored.ok || scored.problem === "noYaku" || scored.problem === "badSituation";
      };
      const draft = { ...EMPTY, ...change };
      const asked = new Set(doubtsIn(draft, reads, new Set(), possible(draft).ura, wins).map(({ tile }) => tile));
      const all = (tiles) => tiles?.map(tileName) ?? [];
      return {
        width, height, found: found.map(({ quad, guesses, edges }) => ({
          // What the app shows, which may be less sure than the reader was.
          shown: asked.has(guesses[0].tile) ? Math.min(0.5, guesses[0].confidence) : guesses[0].confidence, quad, edges, guesses: guesses.map(({ tile, confidence }) => [tileName(tile), +confidence.toFixed(4)]) })),
        hand: all(change.concealed), winner: change.winning == null || !change.concealed ? null : tileName(change.concealed[change.winning]), melds: change.melds?.map(({ tiles }) => all(tiles)) ?? [], dora: all(change.dora), riichi: (change.riichi ?? "none") !== "none" || (change.ura?.length ?? 0) > 0, clear: Boolean(winnerClear), message,
      };
    }, { data: readFileSync(`${folder}/${name}.jpg`, "base64"), layout: truth[name].guided ? "hand" : undefined, src: process.env.SRC ?? "/src" });
  }
}));
await browser.close();
await server.close();
writeFileSync(`${folder}/seen.json`, JSON.stringify(seen));

const same = (a, b) => [...a].sort().join() === [...b].sort().join();
const middle = (quad) => [0, 1].map((i) => quad.reduce((sum, p) => sum + p[i], 0) / 4);
const total = {}, count = { tiles: 0, missed: 0, misread: 0, sure: 0, extra: 0 };
for (const name of names) {
  const want = truth[name], got = seen[name], left = [...got.found], notes = [];
  for (const { tile, quad } of want.tiles) {
    const [x, y] = middle(quad), size = Math.hypot(quad[0][0] - quad[1][0], quad[0][1] - quad[1][1]);
    const at = left.findIndex((one) => { const [u, v] = middle(one.quad); return Math.hypot(x - u, y - v) < size * 0.5; });
    count.tiles++;
    if (at < 0) { count.missed++; notes.push(`missed ${tile}`); continue; }
    const { shown: confidence, guesses: [[label]] } = left.splice(at, 1)[0];
    if (label !== tile) { count.misread++; if (confidence >= 0.8) count.sure++; notes.push(`${tile} read as ${label} ${confidence.toFixed(2)}`); }
  }
  count.extra += left.length;
  if (left.length) notes.push(`${left.length} that aren't there`);
  const tiles = notes.length === 0;
  const hand = same(got.hand, [...want.hand, want.winner]), winner = want.separate ? got.winner === want.winner : !got.clear || got.winner === want.winner;
  const melds = same(got.melds.map((m) => [...m].sort().join("")), want.melds.map((m) => [...m].sort().join(""))), dora = same(got.dora, want.dora);
  const sum = (total[want.kind] ??= { photos: 0, right: 0, tiles: 0, hand: 0, winner: 0, melds: 0, dora: 0 });
  sum.photos++;
  for (const [what, ok] of Object.entries({ tiles, hand, winner, melds, dora, right: hand && winner && melds && dora && !got.riichi })) if (ok) sum[what]++;
  // None of the photos has ura dora or riichi in it.
  if (!(hand && winner && melds && dora && !got.riichi) && process.env.ALL !== "0") console.log(name.padEnd(18), [!hand && `hand ${got.hand.length}`, !winner && `winner ${got.winner}, not ${want.winner}`, !melds && `melds ${got.melds.length}/${want.melds.length}`, !dora && `dora ${got.dora.join(" ") || "none"}`, got.riichi && "riichi made up"].filter(Boolean).join("; "), "|", notes.join(", ") || "every tile read");
}
console.table(total);
const right = Object.values(total).reduce((sum, one) => sum + one.right, 0);
console.log(`${right} of ${names.length} hands need no correction. ${count.tiles} tiles: ${count.missed} missed, ${count.misread} misread, ${count.sure} of them surely, ${count.extra} seen that aren't there.`);
