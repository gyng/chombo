import { createHash } from "node:crypto";
import type { Plugin } from "vite";

/** Runs in the browser, beside the page. `SMALL` and `ALL` are filled in below. */
const worker = (SMALL: readonly string[], ALL: readonly string[]) => {
  const scope = self as unknown as {
    skipWaiting(): Promise<void>;
    clients: { claim(): Promise<void>; matchAll(which: object): Promise<readonly unknown[]> };
    addEventListener(name: string, listener: (event: never) => void): void;
    registration: { scope: string };
  };
  const base = scope.registration.scope;
  const cache = () => caches.open("chombo");
  /** With these, browsers let the page use several cores at once. The host cannot send them, but this can. */
  const alone = async (reply: Promise<Response>) => {
    const { status, statusText, headers, body, type } = await reply;
    if (status !== 200 || type === "opaque") return reply;
    const more = new Headers(headers);
    more.set("Cross-Origin-Opener-Policy", "same-origin");
    more.set("Cross-Origin-Embedder-Policy", "require-corp");
    return new Response(body, { status, statusText, headers: more });
  };
  scope.addEventListener("install", (event: { waitUntil(work: Promise<unknown>): void }) => {
    event.waitUntil(cache().then((kept) => kept.addAll(SMALL.map((path) =>
      // The browser may still hold an old page, which would ask for files that are gone.
      new Request(base + path, { cache: path.startsWith("assets/") ? "default" : "no-cache" })))));
  });
  scope.addEventListener("activate", (event: { waitUntil(work: Promise<unknown>): void }) => {
    event.waitUntil(cache().then(async (kept) => {
      // Another page may be open on the last version and still want its files. They go next time.
      const open = await scope.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (open.length < 2) for (const { url } of await kept.keys()) {
        const path = url.slice(base.length);
        if (path.startsWith("assets/") && !ALL.includes(path)) await kept.delete(url);
      }
      // Straight away on the first visit, so that the models of the first scan are kept too.
      await scope.clients.claim();
    }));
  });
  // Somebody has agreed to the new version.
  scope.addEventListener("message", (event: { data: "take over" | { script: string }; ports: readonly MessagePort[] }) => {
    if (event.data === "take over") return void scope.skipWaiting();
    const current = ALL.includes(event.data.script.slice(base.length));
    if (current) void scope.skipWaiting();
    event.ports[0]?.postMessage(current);
  });
  scope.addEventListener("fetch", (event: { request: Request; respondWith(reply: Promise<Response>): void; waitUntil(work: Promise<unknown>): void }) => {
    const { request } = event;
    if (request.method === "POST" && request.url === `${base}share`) {
      // A photo from another app's share menu. Leave it where the page will look.
      event.respondWith((async () => {
        const photo = (await request.formData()).get("photo");
        if (photo instanceof File) await (await caches.open("chombo-shared")).put("photo", new Response(photo));
        return Response.redirect(`${base}?do=shared`, 303);
      })());
      return;
    }
    if (request.method !== "GET" || !request.url.startsWith(base)) return;
    const path = request.url.slice(base.length);
    // A shortcut opens the page too, but a picture opened by itself is not the page.
    const isPage = request.mode === "navigate" && (path === "" || path.startsWith("?") || path.startsWith("index.html"));
    const key = isPage ? base : request.url;
    const fetched = async () => {
      const reply = await fetch(request);
      if (reply.status === 200) {
        const copy = reply.clone();
        event.waitUntil(cache().then(async (kept) => {
          // An older version of the same model is of no more use.
          if (path.includes("?v=")) for (const old of await kept.keys()) if (old.url !== key && old.url.split("?")[0] === key.split("?")[0]) await kept.delete(old);
          await kept.put(key, copy);
        }).catch(() => { /* No room. It works, just not offline. */ }));
      }
      return reply;
    };
    const known = () => caches.match(key);
    if (isPage) {
      // Fresh if at all possible, so an update shows at once. But nobody should wait for a signal that is barely there.
      const fresh = fetched();
      event.waitUntil(fresh.catch(() => null));
      const late = new Promise<undefined>((give) => setTimeout(give, 2500));
      event.respondWith(alone(Promise.race([fresh.catch(() => undefined), late]).then(async (reply) =>
        (reply?.ok ? reply : undefined) ?? (await known()) ?? fresh)));
    } else if (path.startsWith("assets/") || path.includes("?v=")) {
      // Never changes under the same name.
      const reply = known().then((old) => old ?? fetched());
      // The scripts that run on the other cores need them too.
      event.respondWith(path.endsWith(".js") ? alone(reply) : reply);
    } else {
      // Drawings and sounds: at once, and checked for next time.
      event.respondWith(known().then((old) => {
        if (!old) return fetched();
        event.waitUntil(fetched().catch(() => null));
        return old;
      }));
    }
  });
};

const DRAWINGS = ["m", "p", "s"].flatMap((suit) => Array.from({ length: 10 }, (_, rank) => `tiles/${rank}${suit}.svg`))
  .concat(Array.from({ length: 7 }, (_, i) => `tiles/${i + 1}z.svg`));

/** The texts and characters of one language are kept once somebody uses it. */
const oneLanguage = (path: string) => /^assets\/((ja|zh)[\w-]*\.js|NotoSans\w+-text)/.test(path);

/** Keeps the app for use without a signal: the small files on the first visit, the models and win effects once they have been used. */
export const offline = (): Plugin => ({
  name: "offline",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const files = Object.values(bundle).filter(({ fileName }) => fileName.startsWith("assets/"));
    const size = (file: (typeof files)[number]) => (file.type === "chunk" ? file.code.length : file.source.length);
    const all = files.map(({ fileName }) => fileName);
    // What the page can't open without, however big it gets.
    const vital = new Set(files.flatMap((file) => (file.type === "chunk" && file.isEntry ? [file.fileName] : [])));
    for (const name of vital) { const file = bundle[name]; if (file?.type === "chunk") for (const needed of file.imports) vital.add(needed); }
    // The home screen has fetched its dragon, a worker, by then anyway.
    const small = ["", "dragon/faces.webp", "dragon/still.webp", ...DRAWINGS, ...files.filter((file) => !oneLanguage(file.fileName) && (vital.has(file.fileName) || size(file) < 600_000 || /^assets\/worker-.*\.js$/.test(file.fileName))).map(({ fileName }) => fileName)];
    const source = `(${worker.toString()})(${JSON.stringify(small)}, ${JSON.stringify(all)});\n`;
    this.emitFile({ type: "asset", fileName: "sw.js", source: `// ${createHash("sha256").update(source).digest("hex").slice(0, 10)}\n${source}` });
  },
});
