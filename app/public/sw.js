// Hand-rolled service worker (no vite-plugin-pwa — approved dependency set).
// Strategy:
//  - install: precache the app shell — static shell URLs plus every built
//    asset referenced by index.html (parsed at install time, since hashed
//    filenames are only known in the built output).
//  - navigation requests: network-first, falling back to the cached shell so
//    a reload with no network still boots the app (offline, D-3).
//  - other same-origin GETs: cache-first, populating the runtime cache on
//    first fetch.
// Dev-server modules (/src, /node_modules, @vite, @react-refresh) are never
// cached — they are unhashed and would go stale; the SW is only registered
// in production builds anyway (see src/main.tsx).
//
// Cache writes go through putClean(), which strips response headers (notably
// `Vary: Origin`, which some static servers send and which would make later
// Cache.match() lookups with an Origin header miss).
//
// Cache versioning (D-20): BUILD_VERSION is stamped into this file at build
// time by the `version-service-worker` Vite plugin (see vite.config.ts) — the
// git sha in CI, else a build timestamp. Every cache name carries it, so each
// deploy yields a NEW generation: the changed sw.js bytes make browsers
// reinstall the SW, install() precaches the fresh shell, and activate()
// deletes the previous generation's caches. That pruning is what un-pins
// unhashed files (icons/manifest — stable URLs) that cache-first would
// otherwise serve stale forever, and it bounds cache growth (closes D-11 m3/m4).

const BUILD_VERSION = "__BUILD_VERSION__";
const SHELL_CACHE = `jc-scoreboard-shell-${BUILD_VERSION}`;
const RUNTIME_CACHE = `jc-scoreboard-runtime-${BUILD_VERSION}`;
const SHELL_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];
const DEV_MODULE_RE = /^\/(src|node_modules|@vite|@react-refresh)/;

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

// Per-deploy cache pruning: with versioned names, everything not in the
// current generation is from an older deploy and is safe to delete.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (DEV_MODULE_RE.test(url.pathname)) return; // never cache dev modules
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});

/**
 * Match a request against the CURRENT generation's caches only.
 *
 * `caches.match(request)` searches every cache in `caches.keys()` order and
 * returns the first hit — so an older deploy's cache that lingers (the old
 * worker can repopulate its caches during the skipWaiting handoff) can shadow
 * fresh bytes for a cache-first read. Scoping the lookup to this build's
 * caches makes stale reads impossible regardless of pruning timing; the
 * activate prune then just reclaims storage.
 */
async function matchCurrent(request) {
  const shell = await caches.open(SHELL_CACHE);
  const hit = await shell.match(request);
  if (hit) return hit;
  const runtime = await caches.open(RUNTIME_CACHE);
  return runtime.match(request);
}

/** Store a response without server headers (see header note above). */
async function putClean(cache, request, response) {
  const contentType = response.headers.get("Content-Type") || undefined;
  const body = await response.blob();
  await cache.put(
    request,
    new Response(body, contentType ? { headers: { "Content-Type": contentType } } : undefined),
  );
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE);
  for (const url of SHELL_URLS) {
    const res = await fetch(url);
    if (res.ok) await putClean(cache, url, res);
  }
  // Pull in the built assets (hashed /assets/*.js|css) referenced by the
  // entry HTML so the whole app shell is available offline immediately.
  try {
    const res = await fetch("/index.html");
    if (!res.ok) return;
    const html = await res.text();
    const assetUrls = [
      ...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
    ].map((m) => m[1]);
    for (const assetUrl of assetUrls) {
      const assetRes = await fetch(assetUrl);
      if (assetRes.ok) await putClean(cache, assetUrl, assetRes);
    }
  } catch {
    // Best effort: runtime cache still covers assets after first load.
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await putClean(cache, request, response.clone());
      return response;
    }
    // Non-ok network response (e.g. a transient 5xx): never cache it —
    // fall back to the cached shell when one exists, else surface the error.
    const cached =
      (await matchCurrent(request)) || (await matchCurrent("/index.html"));
    if (cached) return cached;
    return response;
  } catch (err) {
    const cached =
      (await matchCurrent(request)) || (await matchCurrent("/index.html"));
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cached = await matchCurrent(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(RUNTIME_CACHE);
    await putClean(cache, request, response.clone());
  }
  return response;
}