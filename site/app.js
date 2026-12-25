import * as i18n from "./i18n.js";
import * as brand from "./brand.js";

const { SHELL_I18N, t, escapeHtml } = i18n;

const STORAGE_LANG_KEY = "ai-all-along:lang";
const STORAGE_THEME_KEY = "ai-all-along:theme";
const VALID_SLUG_RE = /^[a-z][a-z0-9-]*$/;
const KNOWN_PAGES = new Set(["home", "brief", "ranking", "tools", "terms", "about"]);
const THEME_MODES = ["auto", "light", "dark"];
const SCROLL_SAVE_MS = 200;
const THEME_COLORS = { light: "#FBEBD0", dark: "#1B4429" };

let lang = readStoredValue(STORAGE_LANG_KEY, ["zh", "en"], "zh");
let themeMode = readStoredValue(STORAGE_THEME_KEY, THEME_MODES, "auto");
let renderSeq = 0;
let firstVisitModuleCache;
let dataBasePrefix = "./data";

const DATA_KINDS = ["brief", "highlights", "ranking", "tools", "terms"];
const AUTO_REFRESH_MS = 10 * 60 * 1000; // 切回網站時，距離上次檢查超過這個時間才重抓
const REFRESH_NOTE_MS = 4000;
const THEME_NOTE_MS = 2000;
const LOADING_DELAY_MS = 120;
const FETCH_TIMEOUT_MS = 12000; // 比 sw.js 的 5 秒長，讓一般讀取先有機會退回快取

const dataCache = new Map();
const failedKinds = new Set(); // 因為連線問題讀不到的資料和頁面（和「還沒有內容」不同）
let lastCheckedAt = Date.now();
let refreshing = null;
let refreshNote = "";
let pageKinds = new Set(); // 目前頁面用到哪些資料
let refreshNoteTimer = 0;
let themeNote = ""; // 按深淺色鍵後短暫出現的說明
let themeNoteTimer = 0;
let scrollSaveTimer = 0;
let navigating = false; // 換頁還沒畫好時不記捲動位置，免得記到別頁的

let shownPage = ""; // 畫面上目前是哪一頁的內容

const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");

function readStoredValue(key, allowed, fallback) {
  try {
    const val = localStorage.getItem(key);
    return allowed.includes(val) ? val : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredValue(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in private browsing or restricted contexts
  }
}

export function isSampleMode() {
  return new URLSearchParams(window.location.search).get("sample") === "1";
}

function isLocalSiteSubdir() {
  return (
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
    /(?:^|\/)site\/(?:index\.html)?$/.test(window.location.pathname)
  );
}

/**
 * Shared JSON data loader per docs/data-format.md & ADR 0007.
 * Reads `data/<kind>/latest.json` by default, or `data/sample/<kind>/latest.json`
 * ONLY when `?sample=1` is present in the URL. Never falls back to sample data.
 */
export async function fetchData(kind) {
  if (typeof kind !== "string" || !VALID_SLUG_RE.test(kind)) {
    return null;
  }
  const cacheKey = dataCacheKey(kind);
  if (dataCache.has(cacheKey)) {
    return dataCache.get(cacheKey);
  }
  const { payload, offline } = await loadKind(kind);
  // 等待期間更新鍵可能已經放進更新的版本，不要用較早送出的結果蓋掉
  if (dataCache.has(cacheKey)) {
    return dataCache.get(cacheKey);
  }
  if (payload) {
    dataCache.set(cacheKey, payload);
    failedKinds.delete(cacheKey);
    updateStamp();
  } else if (offline) {
    failedKinds.add(cacheKey);
  } else {
    failedKinds.delete(cacheKey);
  }
  return payload;
}

function dataCacheKey(kind) {
  return `${isSampleMode() ? "sample" : "prod"}:${kind}`;
}

/**
 * 讀一份資料檔。`fresh` 用 cache: "reload"，sw.js 看到就只走網路、不拿舊快取來頂替，
 * 這樣更新鍵才能如實分辨「已是最新」和「連不上」。
 */
async function loadKind(kind, { fresh = false } = {}) {
  const subPath = isSampleMode() ? `sample/${kind}/latest.json` : `${kind}/latest.json`;
  const candidates = [`${dataBasePrefix}/${subPath}`];
  if (dataBasePrefix === "./data" && isLocalSiteSubdir()) {
    candidates.push(`../data/${subPath}`);
  }

  let offline = false;
  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        cache: fresh ? "reload" : "no-cache",
        signal: AbortSignal.timeout?.(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        if (res.status !== 404) offline = true;
        continue;
      }
      const payload = await res.json();
      if (url.startsWith("../data/")) {
        dataBasePrefix = "../data";
      }
      return { payload, offline: false };
    } catch {
      offline = true;
    }
  }
  return { payload: null, offline };
}

/**
 * 重新抓網站上最新發布的資料（不會觸發重新產生新聞）。
 * 回傳 "updated"、"current" 或 "failed"；失敗的檔案保留畫面上原本的內容。
 */
function refreshData() {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function doRefresh() {
  const results = await Promise.all(
    DATA_KINDS.map(async (kind) => ({ kind, ...(await loadKind(kind, { fresh: true })) }))
  );

  let changed = false; // 有任何新內容：決定顯示哪句結果
  let rerender = [...failedKinds].some((key) => key.startsWith("page:")); // 目前頁面要不要重畫
  for (const { kind, payload, offline } of results) {
    const key = dataCacheKey(kind);
    if (payload) {
      const known = dataCache.has(key);
      const differs = known && JSON.stringify(dataCache.get(key)) !== JSON.stringify(payload);
      if (differs || failedKinds.has(key)) {
        changed = true;
        if (pageKinds.has(kind)) rerender = true;
      }
      dataCache.set(key, payload);
    }
    if (!offline) failedKinds.delete(key);
  }

  const failed = results.some((r) => r.offline);
  lastCheckedAt = failed ? 0 : Date.now(); // 失敗時，恢復連線或切回來就馬上再試
  updateStamp();
  if (rerender) await renderCurrentRoute({ preserveScroll: true, isRefresh: true });
  if (failed) return "failed";
  return changed ? "updated" : "current";
}

async function onRefreshClick() {
  window.clearTimeout(refreshNoteTimer);
  refreshNote = "refreshing";
  updateStamp();
  // 閃一下就結束會讓人以為沒按到，至少轉半秒
  const [result] = await Promise.all([
    refreshData(),
    new Promise((resolve) => window.setTimeout(resolve, 500)),
  ]);
  refreshNote = result;
  updateStamp();
  refreshNoteTimer = window.setTimeout(() => {
    refreshNote = "";
    updateStamp();
  }, REFRESH_NOTE_MS);
}

/** 手機把 App 留在背景好幾天時，切回來要自動看到新內容。 */
function refreshIfStale() {
  if (document.visibilityState !== "visible") return;
  if (failedKinds.size === 0 && Date.now() - lastCheckedAt < AUTO_REFRESH_MS) return;
  refreshData();
}

/** 更新鍵旁的內容更新時間，以及按下更新後短暫出現的結果。 */
function updateStamp() {
  const copy = SHELL_I18N.refresh;
  const busy = refreshNote === "refreshing";
  // 用每日精選的時間：排行或產品剛更新、新聞卻是昨天的時候，不能寫成「今天更新」
  const when = i18n.formatUpdatedAt(dataCache.get(dataCacheKey("brief"))?.generated_at, lang);
  const stamp = when ? t(copy.updatedAt, lang).replace("{when}", when) : "";

  document.querySelectorAll("[data-refresh-text]").forEach((el) => {
    if (el.textContent !== stamp) el.textContent = stamp;
  });
  const toast = document.getElementById("refresh-toast");
  if (toast) {
    const note = refreshNote ? t(copy[refreshNote], lang) : themeNote;
    if (toast.textContent !== note) toast.textContent = note;
    toast.classList.toggle("is-shown", Boolean(note));
  }
  document.querySelectorAll("[data-refresh-btn]").forEach((btn) => {
    btn.classList.toggle("is-busy", busy);
    btn.setAttribute("aria-disabled", busy ? "true" : "false");
    btn.setAttribute("aria-label", t(copy.aria, lang));
  });
}

export function parseRoute(hash = window.location.hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  if (!raw) {
    return { page: "home", subPath: "", segments: [] };
  }

  const parts = raw.split("/").filter((seg, idx) => idx === 0 || seg !== "");
  const pageCandidate = parts[0] || "";
  if (!VALID_SLUG_RE.test(pageCandidate) || !KNOWN_PAGES.has(pageCandidate)) {
    // 不認得的網址（例如 #/foo）回到首頁
    return { page: "home", subPath: "", segments: [] };
  }

  const segments = parts.slice(1).map((seg) => {
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  });

  return {
    page: pageCandidate,
    subPath: segments.join("/"),
    segments,
  };
}

export function navigate(target) {
  const clean = String(target || "").replace(/^#?\/?/, "");
  const nextHash = !clean || clean === "home" ? "#/" : `#/${clean}`;
  if (window.location.hash === nextHash) {
    renderCurrentRoute({ preserveScroll: false });
  } else {
    window.location.hash = nextHash;
  }
}

function getEffectiveTheme() {
  if (themeMode === "light" || themeMode === "dark") return themeMode;
  return darkMedia.matches ? "dark" : "light";
}

// 深淺色按鈕的圖示用 SVG：「◐」等文字符號在某些字型下很小
const THEME_ICONS = {
  auto: '<svg class="theme-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor"/></svg>',
  light: '<svg class="theme-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/></svg>',
  dark: '<svg class="theme-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
};

function applyTheme() {
  const root = document.documentElement;
  const controls = SHELL_I18N.controls;

  let icon = THEME_ICONS.auto;
  let label = t(controls.themeAuto, lang);
  if (themeMode === "auto") {
    root.removeAttribute("data-theme");
  } else if (themeMode === "light") {
    root.setAttribute("data-theme", "light");
    icon = THEME_ICONS.light;
    label = t(controls.themeLight, lang);
  } else {
    root.setAttribute("data-theme", "dark");
    icon = THEME_ICONS.dark;
    label = t(controls.themeDark, lang);
  }

  const themeBtn = document.getElementById("theme-btn");
  if (themeBtn) {
    themeBtn.innerHTML = `${icon}<span class="theme-label">${escapeHtml(label)}</span>`;
    themeBtn.setAttribute("aria-label", `${t(controls.themeAria, lang)}: ${label}`);
  }
  syncThemeColor();
}

/** 手機狀態列的顏色跟著淺色／深色。 */
function syncThemeColor() {
  document
    .getElementById("theme-color-meta")
    ?.setAttribute("content", THEME_COLORS[getEffectiveTheme()]);
}

function getPageTitle(page) {
  if (KNOWN_PAGES.has(page)) {
    return t(SHELL_I18N.nav[page], lang);
  }
  return page;
}

function applyShellChrome(activePage) {
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";

  const pageTitle = getPageTitle(activePage);
  document.title =
    activePage === "home" || !KNOWN_PAGES.has(activePage)
      ? SHELL_I18N.siteName
      : `${pageTitle} — ${SHELL_I18N.siteName}`;

  const skipBtn = document.getElementById("skip-to-content");
  if (skipBtn) skipBtn.textContent = t(SHELL_I18N.navAria.skipToContent, lang);

  const headNav = document.getElementById("head-nav");
  if (headNav) headNav.setAttribute("aria-label", t(SHELL_I18N.navAria.primary, lang));

  const mobNav = document.getElementById("mobile-bottom-nav");
  if (mobNav) mobNav.setAttribute("aria-label", t(SHELL_I18N.navAria.mobile, lang));

  const langText = t(SHELL_I18N.controls.switchToOtherLang, lang);
  const langAria = t(SHELL_I18N.controls.langAria, lang);
  const langBtn = document.getElementById("lang-btn");
  if (langBtn) {
    langBtn.textContent = langText;
    langBtn.setAttribute("aria-label", langAria);
  }

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const parts = el.dataset.i18n.split(".");
    let node = SHELL_I18N;
    for (const part of parts) {
      node = node?.[part];
    }
    if (node) el.textContent = t(node, lang);
  });

  const brandLink = document.getElementById("brand");
  if (activePage === "home") brandLink?.setAttribute("aria-current", "page");
  else brandLink?.removeAttribute("aria-current");

  document.querySelectorAll("[data-page-btn]").forEach((el) => {
    const isActive = el.dataset.pageBtn === activePage;
    el.classList.toggle("active", isActive);
    if (isActive) {
      el.setAttribute("aria-current", "page");
    } else {
      el.removeAttribute("aria-current");
    }
  });

  applyTheme();
  updateStamp();
}

export function comingSoonHtml(title = "") {
  const safeTitle = title ? escapeHtml(title) : "";
  const message = failedKinds.size > 0 ? SHELL_I18N.loadFailed : SHELL_I18N.comingSoon;
  return `
    ${safeTitle ? `<div class="page-head"><h1 class="page-title">${safeTitle}</h1></div>` : ""}
    <p class="coming-soon">${escapeHtml(t(message, lang))}</p>
  `;
}

export function renderComingSoon(container, title = "") {
  if (!container) return;
  container.innerHTML = comingSoonHtml(title);
}

async function loadPageModule(page) {
  // 失敗不記住：斷線時打不開的頁面，恢復連線後要能再試
  try {
    const mod = await import(`./pages/${page}.js`);
    failedKinds.delete(`page:${page}`);
    return mod;
  } catch {
    failedKinds.add(`page:${page}`);
    return null;
  }
}

async function loadFirstVisitModule() {
  if (firstVisitModuleCache !== undefined) {
    return firstVisitModuleCache;
  }
  try {
    firstVisitModuleCache = await import("./first-visit.js");
  } catch {
    firstVisitModuleCache = null;
  }
  return firstVisitModuleCache;
}

async function runFirstVisitHook(ctx) {
  const slot = document.getElementById("first-visit-slot");
  if (!slot) return;

  const mod = await loadFirstVisitModule();
  if (ctx.isStale()) return;

  const fn = mod && (typeof mod.render === "function" ? mod.render : typeof mod.default === "function" ? mod.default : null);
  if (!fn) {
    slot.innerHTML = "";
    slot.hidden = true;
    return;
  }

  try {
    await fn(slot, ctx);
  } catch (err) {
    console.error("Failed to render first-visit tip:", err);
    slot.innerHTML = "";
    slot.hidden = true;
  }
}

function syncTablistFocus(tablist, selector) {
  const tabs = [...tablist.querySelectorAll(selector)];
  if (tabs.length === 0) return tabs;
  let activeIdx = tabs.findIndex(
    (el) => el.getAttribute("aria-selected") === "true" || el.classList.contains("active")
  );
  if (activeIdx === -1) activeIdx = 0;
  tabs.forEach((el, idx) => {
    el.setAttribute("tabindex", idx === activeIdx ? "0" : "-1");
  });
  return tabs;
}

export function bindTablist(tablist, selector) {
  if (!tablist) return;
  syncTablistFocus(tablist, selector);

  tablist.addEventListener("click", (event) => {
    const btn = event.target.closest(selector);
    if (!btn || !tablist.contains(btn)) return;
    window.requestAnimationFrame(() => syncTablistFocus(tablist, selector));
  });

  tablist.addEventListener("keydown", (event) => {
    const tabs = [...tablist.querySelectorAll(selector)];
    const idx = tabs.indexOf(document.activeElement);
    if (idx === -1 || tabs.length === 0) return;

    let nextIdx = -1;
    if (event.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIdx = 0;
    else if (event.key === "End") nextIdx = tabs.length - 1;

    if (nextIdx !== -1) {
      event.preventDefault();
      tabs.forEach((el, i) => {
        el.setAttribute("tabindex", i === nextIdx ? "0" : "-1");
      });
      tabs[nextIdx].focus();
      if (typeof tabs[nextIdx].scrollIntoView === "function") {
        tabs[nextIdx].scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      tabs[nextIdx].click();
    }
  });
}

/**
 * Context passed to `site/pages/<name>.js` and `site/first-visit.js`:
 * `export async function render(container, ctx) { ... }`
 */
function buildContext(route, seq, isRefresh) {
  return {
    isRefresh, // 同一頁因為資料更新而重畫：頁面要保留篩選、不要再捲到指定條目
    page: route.page,
    subPath: route.subPath,
    segments: route.segments,
    lang,
    themeMode,
    effectiveTheme: getEffectiveTheme(),
    isSample: isSampleMode(),
    isStale: () => seq !== renderSeq,
    navigate,
    loadFailed: (kind) => failedKinds.has(dataCacheKey(kind)),
    fetchData: (kind) => {
      if (seq === renderSeq) pageKinds.add(kind);
      return fetchData(kind);
    },
    bindTablist,
    renderComingSoon,
    comingSoonHtml,
    escapeHtml,
    i18n,
    brand,
  };
}

/** 重畫後找回同一個按鈕或連結用的選擇器；沒有可辨識的屬性就回傳空字串。 */
function focusSelector(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const attr = [...el.attributes].find((a) => a.name.startsWith("data-") || a.name === "href");
  return attr ? `${el.localName}[${attr.name}="${CSS.escape(attr.value)}"]` : "";
}

function showLoading(container, page) {
  shownPage = page;
  const tip = document.getElementById("first-visit-slot");
  if (tip && page !== "home") tip.hidden = true; // 提示只屬於首頁
  container.innerHTML = `
    <div class="page-head"><h1 class="page-title">${escapeHtml(getPageTitle(page))}</h1></div>
    <p class="sec-meta" role="status">${escapeHtml(t(SHELL_I18N.loading, lang))}</p>`;
  window.scrollTo({ top: 0, behavior: "instant" });
}

/** 第一頁畫好後，先把其他頁的程式和內容準備好：切換時不用等網路，更新時間正確，離線也看得到。 */
function warmUpPages() {
  KNOWN_PAGES.forEach((page) => loadPageModule(page));
  DATA_KINDS.forEach((kind) => fetchData(kind));
}

/** `scrollTop`：按上一頁或重新載入時，要回到的捲動位置。 */
async function renderCurrentRoute({ preserveScroll = false, isRefresh = false, scrollTop = 0 } = {}) {
  if (isRefresh && navigating) {
    // 換頁還沒畫好就遇到資料更新或切換語言：照換頁的方式畫完，才不會丟掉要去的位置
    isRefresh = false;
    preserveScroll = false;
    scrollTop = savedScroll();
  }
  const seq = ++renderSeq;
  pageKinds = new Set();
  const route = parseRoute();

  const pageContainer = document.getElementById("page-content");
  const firstVisitSlot = document.getElementById("first-visit-slot");
  const activeEl = document.activeElement;
  const focusWasInContent = Boolean(
    activeEl &&
      ((pageContainer && pageContainer.contains(activeEl)) ||
        (firstVisitSlot && firstVisitSlot.contains(activeEl)))
  );

  const keepFocus = isRefresh && focusWasInContent ? focusSelector(activeEl) : "";
  const keepScroll = isRefresh
    ? [...(pageContainer?.querySelectorAll("[data-keep-scroll]") ?? [])].map((el) => [
        el.dataset.keepScroll,
        el.scrollTop,
        el.scrollLeft,
      ])
    : [];
  const keepOpen = isRefresh
    ? [...(pageContainer?.querySelectorAll("details[open][id]") ?? [])].map((el) => el.id)
    : [];

  applyShellChrome(route.page);

  if (!pageContainer) return;

  // 網路慢、新頁面還沒好時，先換成新頁面的標題，不讓上一頁留在畫面上
  const loadingTimer =
    shownPage && shownPage !== route.page
      ? window.setTimeout(() => {
          if (seq === renderSeq) showLoading(pageContainer, route.page);
        }, LOADING_DELAY_MS)
      : 0;

  const pageMod = await loadPageModule(route.page);
  if (seq !== renderSeq) return;

  const ctx = buildContext(route, seq, isRefresh);
  await runFirstVisitHook(ctx);
  if (seq !== renderSeq) return;

  const renderFn =
    pageMod &&
    (typeof pageMod.render === "function"
      ? pageMod.render
      : typeof pageMod.default === "function"
        ? pageMod.default
        : null);

  if (renderFn) {
    try {
      const output = await renderFn(pageContainer, ctx);
      if (seq !== renderSeq) return;
      if (typeof output === "string") {
        pageContainer.innerHTML = output;
      }
    } catch (err) {
      console.error(`Failed to render page "${route.page}":`, err);
      if (seq !== renderSeq) return;
      renderComingSoon(pageContainer, getPageTitle(route.page));
    }
  } else {
    renderComingSoon(pageContainer, getPageTitle(route.page));
  }

  window.clearTimeout(loadingTimer);
  shownPage = route.page;
  syncThemeColor();

  // 先恢復展開的區塊，捲動位置才會對
  for (const id of keepOpen) {
    const el = document.getElementById(id);
    if (el instanceof HTMLDetailsElement) el.open = true;
  }

  for (const [name, top, left] of keepScroll) {
    const el = pageContainer.querySelector(`[data-keep-scroll="${name}"]`);
    if (el) {
      el.scrollTop = top;
      el.scrollLeft = left;
    }
  }

  const sameEl = keepFocus ? pageContainer.querySelector(keepFocus) : null;
  if (sameEl) {
    sameEl.focus({ preventScroll: true });
  } else if (focusWasInContent) {
    const targetEl = pageContainer.querySelector(".is-target");
    if (targetEl) {
      if (!targetEl.hasAttribute("tabindex")) {
        targetEl.setAttribute("tabindex", "-1");
      }
      targetEl.focus({ preventScroll: true });
    } else {
      document.getElementById("main-canvas")?.focus({ preventScroll: true });
    }
  }

  // 有指定條目的頁面會自己捲到那一則
  if (!preserveScroll && !pageContainer.querySelector(".is-target")) {
    window.scrollTo({ top: scrollTop, behavior: "instant" });
  }
  navigating = false;
}

/** 把目前的捲動位置記在這一筆瀏覽紀錄裡，按上一頁時才能回到原本看到的地方。 */
function saveScroll() {
  window.clearTimeout(scrollSaveTimer);
  if (navigating) return;
  history.replaceState({ ...history.state, scrollTop: window.scrollY }, "");
}

function savedScroll() {
  return Number(history.state?.scrollTop) || 0;
}

function registerServiceWorkerIfPresent() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    return;
  }
  // 第一次來時，資料在 service worker 接手前就讀完了，沒有存下來：接手後再讀一次，離線才看得到
  if (!navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => DATA_KINDS.forEach((kind) => loadKind(kind)),
      { once: true }
    );
  }
  // 網路慢時先顯示了舊內容，新的到了再換上
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "data-changed") refreshData();
  });
  window.addEventListener("load", async () => {
    try {
      const res = await fetch("./sw.js", { method: "HEAD", cache: "no-store" });
      if (res.ok) {
        await navigator.serviceWorker.register("./sw.js", { scope: "./" });
      }
    } catch {
      // sw.js not created yet or registration unavailable
    }
  });
}

function toggleLang() {
  lang = lang === "zh" ? "en" : "zh";
  writeStoredValue(STORAGE_LANG_KEY, lang);
  themeNote = "";
  renderCurrentRoute({ preserveScroll: true, isRefresh: true }); // 保留篩選和展開的內容
}

function toggleTheme() {
  // 從「系統」按下去一定先換成相反的顏色，第一下就看得出變化
  const system = darkMedia.matches ? "dark" : "light";
  const order = ["auto", system === "dark" ? "light" : "dark", system];
  themeMode = order[(order.indexOf(themeMode) + 1) % order.length];
  writeStoredValue(STORAGE_THEME_KEY, themeMode);
  applyTheme();

  themeNote = t(SHELL_I18N.controls.themeNotes[themeMode], lang);
  updateStamp();
  window.clearTimeout(themeNoteTimer);
  themeNoteTimer = window.setTimeout(() => {
    themeNote = "";
    updateStamp();
  }, THEME_NOTE_MS);
}

function bindEvents() {
  window.addEventListener("hashchange", () => {
    window.clearTimeout(scrollSaveTimer);
    navigating = true;
    renderCurrentRoute({ scrollTop: savedScroll() }); // 新開的頁面沒有紀錄，從最上面開始
  });
  // 換頁後才畫內容，瀏覽器自己恢復的位置會不對，由這裡處理
  history.scrollRestoration = "manual";
  window.addEventListener(
    "scroll",
    () => {
      window.clearTimeout(scrollSaveTimer);
      scrollSaveTimer = window.setTimeout(saveScroll, SCROLL_SAVE_MS);
    },
    { passive: true }
  );
  document.addEventListener("click", saveScroll, true);
  window.addEventListener("pagehide", saveScroll);

  if (typeof darkMedia.addEventListener === "function") {
    darkMedia.addEventListener("change", () => {
      if (themeMode === "auto") applyTheme();
    });
  }

  document.getElementById("lang-btn")?.addEventListener("click", toggleLang);
  document.getElementById("theme-btn")?.addEventListener("click", toggleTheme);

  document.querySelectorAll("[data-refresh-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (refreshNote !== "refreshing") onRefreshClick();
    });
  });
  document.addEventListener("visibilitychange", refreshIfStale);
  window.addEventListener("pageshow", refreshIfStale);
  window.addEventListener("online", refreshIfStale);

  // 點到的新聞或名詞和目前網址相同時，瀏覽器不會換頁：重畫一次，照樣捲到那一則
  document.addEventListener("click", (e) => {
    const link = e.target.closest?.('a[href^="#/"]');
    if (!link || link.getAttribute("href") !== window.location.hash || !parseRoute().subPath) return;
    e.preventDefault();
    renderCurrentRoute();
  });

  // 已經在這一頁時，再按一次就回到最上面
  document.querySelectorAll("#brand, [data-page-btn]").forEach((el) => {
    el.addEventListener("click", (e) => {
      const route = parseRoute();
      if (route.page === (el.dataset.pageBtn || "home") && !route.subPath) {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  });

  document.getElementById("skip-to-content")?.addEventListener("click", () => {
    const main = document.getElementById("main-canvas");
    if (main) main.focus();
  });
}

/** 剛上新版時，手機可能還留著舊的 index.html，裡面沒有各頁樣式的連結：補上。 */
function ensurePageStyles() {
  for (const page of KNOWN_PAGES) {
    const href = `./pages/${page}.css`;
    if (document.querySelector(`link[href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.append(link);
  }
}

ensurePageStyles();
bindEvents();
registerServiceWorkerIfPresent();
renderCurrentRoute({ scrollTop: savedScroll() }).then(warmUpPages);
