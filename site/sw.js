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

const NETWORK_TIMEOUT_MS = 5000; // 網路太慢時先用快取，不讓離線備援等太久
const MAX_CACHE_ENTRIES = 80; // 快取上限（核心檔案以外，舊的先刪）

async function trimCache(cache) {
  const keys = await cache.keys();
  const core = new Set(CORE_ASSETS.map((p) => new URL(p, self.location.href).href));
  const extra = keys.filter((req) => !core.has(req.url));
  const overflow = extra.length - MAX_CACHE_ENTRIES;
  for (let i = 0; i < overflow; i += 1) {
    await cache.delete(extra[i]);
  }
}

async function fetchAndCache(request) {
  const res = await fetch(request);
  if (res.ok) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request.url, res.clone());
      await trimCache(cache);
    } catch {
      // Ignore cache write errors (e.g. storage quota exceeded)
    }
  }
  return res;
}

async function offlineFallback(request) {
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

async function networkFirst(request) {
  const network = fetchAndCache(request);
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS);
  });
  try {
    const first = await Promise.race([network, timeout]);
    if (first) {
      return first;
    }
    // 網路超過時間還沒回來：有快取就先用快取，網路回來後照樣更新快取
    const cached = await caches.match(request.url);
    if (cached) {
      network.catch(() => {});
      return cached;
    }
    return await network;
  } catch {
    return offlineFallback(request);
  } finally {
    clearTimeout(timer);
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
