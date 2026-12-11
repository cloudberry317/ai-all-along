const CACHE_NAME = "ai-all-along-v1";
const SW_PATH = new URL("./sw.js", self.location.href).pathname;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./app.js",
  "./i18n.js",
  "./theme.css",
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    if (res.ok) {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request.url, res.clone());
      } catch {
        // Ignore cache write errors (e.g. storage quota exceeded)
      }
    }
    return res;
  } catch {
    const cached = await caches.match(request.url);
    if (cached) {
      return cached;
    }
    if (request.mode === "navigate") {
      const fallback =
        (await caches.match("./index.html")) ||
        (await caches.match("./"));
      if (fallback) {
        return fallback;
      }
    }
    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === SW_PATH) {
    return;
  }

  event.respondWith(networkFirst(request));
});
