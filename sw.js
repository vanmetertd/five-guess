// Change VERSION whenever you publish a change, so installed phones pick it up.
// (scripts/build_words.py does this for you when it rewrites the word list.)
const VERSION = "3";
const PREFIX = "five-forever-";
const CACHE_NAME = `${PREFIX}v${VERSION}`;
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./words.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon.svg"
];

self.addEventListener("install", (event) => {
  // "reload" skips the browser's HTTP cache so an update never stores old files.
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  // Only remove this app's caches: other github.io projects share the same origin.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === "navigate") return cache.match("./index.html");
        throw err;
      }
    })
  );
});
