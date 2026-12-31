const CACHE_PREFIX = "ai-all-along-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const SW_PATH = new URL("./sw.js", self.location.href).pathname;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./app.js",
  "./i18n.js",
  "./app-sheet.js",
  "./brand.js",
  "./logos.js",
  "./model-apps.js",
  "./motion.js",
  "./nav-slide.js",
  "./pager.js",
  "./fonts/figtree-latin.woff2",
  "./theme.css",
  "./desktop.css",
  "./first-visit.js",
  "./sheet.js",
  "./pages/news-sheet.js",
  ...["home", "brief", "ranking", "tools", "compare", "settings"].flatMap((page) => [
    `./pages/${page}.js`,
    `./pages/${page}.css`,
  ]),
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        // no-cache：和伺服器確認版本，頁面剛下載過、沒有變的檔案不用再下載一次
        cache.addAll(CORE_ASSETS.map((path) => new Request(path, { cache: "no-cache" })))
      )
      .then(() => self.skipWaiting())
  );
});

// 換版時把舊快取裡的內容資料搬過來，離線的人才不會突然看不到內容
async function moveData(oldName) {
  const [from, to] = await Promise.all([caches.open(oldName), caches.open(CACHE_NAME)]);
  for (const req of await from.keys()) {
    if (!new URL(req.url).pathname.includes("/data/") || (await to.match(req.url))) continue;
    const res = await from.match(req);
    if (res) await to.put(req.url, res);
  }
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            // 同一個網域（github.io）上的其他網站也看得到這裡的快取，只清自己的
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => moveData(key).finally(() => caches.delete(key)))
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

// 更新鍵（app.js 的 refreshData）用 cache: "reload" 讀 data/，代表一定要網路上的最新版。
function isForcedDataRefresh(request, url) {
  return request.cache === "reload" && url.pathname.includes("/data/");
}

async function fetchAndCache(request) {
  // 程式和樣式每次都向伺服器確認版本，避免剛上新版時新舊檔案混在一起
  const revalidate = request.mode !== "navigate" && request.cache === "default";
  const res = await (revalidate ? fetch(request, { cache: "no-cache" }) : fetch(request));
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

/** 先給了舊內容，後來網路上的又不一樣：告訴頁面換上新的。 */
async function notifyIfChanged(before, network) {
  try {
    const [oldText, res] = await Promise.all([before.text(), network]);
    if (!res.ok || (await res.text()) === oldText) return;
    const pages = await self.clients.matchAll({ type: "window" });
    pages.forEach((page) => page.postMessage({ type: "data-changed" }));
  } catch {
    // 網路最後還是沒回來：維持舊內容
  }
}

async function networkFirst(request, event) {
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
      const isData = new URL(request.url).pathname.includes("/data/");
      event.waitUntil(isData ? notifyIfChanged(cached.clone(), network) : network.catch(() => {}));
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

  event.respondWith(
    isForcedDataRefresh(request, url)
      ? fetchAndCache(request).catch(() => Response.error())
      : networkFirst(request, event)
  );
});
