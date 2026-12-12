import * as i18n from "./i18n.js";

const { SHELL_I18N, t, escapeHtml } = i18n;

const STORAGE_LANG_KEY = "ai-all-along:lang";
const STORAGE_THEME_KEY = "ai-all-along:theme";
const VALID_SLUG_RE = /^[a-z][a-z0-9-]*$/;
const KNOWN_PAGES = new Set(["home", "brief", "ranking", "tools", "terms", "about"]);
const THEME_MODES = ["auto", "light", "dark"];
const THEME_COLORS = { light: "#F3EAE0", dark: "#0F0E0D" };

let lang = readStoredValue(STORAGE_LANG_KEY, ["zh", "en"], "zh");
let themeMode = readStoredValue(STORAGE_THEME_KEY, THEME_MODES, "auto");
let renderSeq = 0;
let firstVisitModuleCache;
let dataBasePrefix = "./data";

const dataCache = new Map();
const missingCssPages = new Set();
const missingJsPages = new Set();
const loadedCssPages = new Map();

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
export async function fetchData(kind, { fresh = false } = {}) {
  if (typeof kind !== "string" || !VALID_SLUG_RE.test(kind)) {
    return null;
  }

  const sample = isSampleMode();
  const cacheKey = `${sample ? "sample" : "prod"}:${kind}`;
  if (!fresh && dataCache.has(cacheKey)) {
    return dataCache.get(cacheKey);
  }

  const subPath = sample ? `sample/${kind}/latest.json` : `${kind}/latest.json`;
  const candidates = [`${dataBasePrefix}/${subPath}`];
  if (dataBasePrefix === "./data" && isLocalSiteSubdir()) {
    candidates.push(`../data/${subPath}`);
  }

  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) continue;
      const payload = await res.json();
      if (url.startsWith("../data/")) {
        dataBasePrefix = "../data";
      }
      dataCache.set(cacheKey, payload);
      return payload;
    } catch {
      // Missing file, offline error, or invalid JSON
    }
  }

  return null;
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

  const deskThemeBtn = document.getElementById("desk-theme");
  const mobThemeBtn = document.getElementById("mob-theme");
  if (deskThemeBtn) {
    deskThemeBtn.innerHTML = `${icon}<span>${escapeHtml(label)}</span>`;
    deskThemeBtn.setAttribute("aria-label", `${t(controls.themeAria, lang)}: ${label}`);
  }
  if (mobThemeBtn) {
    mobThemeBtn.textContent = label;
    mobThemeBtn.setAttribute("aria-label", `${t(controls.themeAria, lang)}: ${label}`);
  }

  const themeColorMeta = document.getElementById("theme-color-meta");
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", THEME_COLORS[getEffectiveTheme()]);
  }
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

  const taglineEl = document.getElementById("side-tagline");
  if (taglineEl) taglineEl.textContent = t(SHELL_I18N.tagline, lang);

  const sideNav = document.getElementById("side-nav");
  if (sideNav) sideNav.setAttribute("aria-label", t(SHELL_I18N.navAria.primary, lang));

  const mobNav = document.getElementById("mobile-bottom-nav");
  if (mobNav) mobNav.setAttribute("aria-label", t(SHELL_I18N.navAria.mobile, lang));

  const langText = t(SHELL_I18N.controls.switchToOtherLang, lang);
  const langAria = t(SHELL_I18N.controls.langAria, lang);
  for (const id of ["desk-lang", "mob-lang"]) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.textContent = langText;
      btn.setAttribute("aria-label", langAria);
    }
  }

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const parts = el.dataset.i18n.split(".");
    let node = SHELL_I18N;
    for (const part of parts) {
      node = node?.[part];
    }
    if (node) el.textContent = t(node, lang);
  });

  for (const brandId of ["desk-brand", "mob-brand"]) {
    const brand = document.getElementById(brandId);
    if (brand) {
      if (activePage === "home") {
        brand.setAttribute("aria-current", "page");
      } else {
        brand.removeAttribute("aria-current");
      }
    }
  }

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
}

export function comingSoonHtml(title = "") {
  const safeTitle = title ? escapeHtml(title) : "";
  return `
    ${safeTitle ? `<div class="page-head"><h1 class="page-title">${safeTitle}</h1></div>` : ""}
    <p class="coming-soon">${escapeHtml(t(SHELL_I18N.comingSoon, lang))}</p>
  `;
}

export function renderComingSoon(container, title = "") {
  if (!container) return;
  container.innerHTML = comingSoonHtml(title);
}

async function loadPageCss(page) {
  for (const [key, link] of loadedCssPages.entries()) {
    link.disabled = key !== page;
  }

  if (loadedCssPages.has(page) || missingCssPages.has(page)) {
    return;
  }

  await new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `./pages/${page}.css`;
    link.dataset.pageCss = page;

    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (ok) {
        loadedCssPages.set(page, link);
      } else {
        missingCssPages.add(page);
        link.remove();
      }
      resolve();
    };

    const timer = window.setTimeout(() => finish(true), 1500);
    link.addEventListener("load", () => {
      window.clearTimeout(timer);
      finish(true);
    });
    link.addEventListener("error", () => {
      window.clearTimeout(timer);
      finish(false);
    });

    document.head.appendChild(link);
  });
}

async function loadPageModule(page) {
  if (missingJsPages.has(page)) {
    return null;
  }
  try {
    return await import(`./pages/${page}.js`);
  } catch {
    missingJsPages.add(page);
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
function buildContext(route, seq) {
  return {
    page: route.page,
    subPath: route.subPath,
    segments: route.segments,
    lang,
    themeMode,
    effectiveTheme: getEffectiveTheme(),
    isSample: isSampleMode(),
    isStale: () => seq !== renderSeq,
    navigate,
    fetchData,
    bindTablist,
    renderComingSoon,
    comingSoonHtml,
    escapeHtml,
    i18n,
  };
}

async function renderCurrentRoute({ preserveScroll = false } = {}) {
  const seq = ++renderSeq;
  const route = parseRoute();

  const pageContainer = document.getElementById("page-content");
  const firstVisitSlot = document.getElementById("first-visit-slot");
  const activeEl = document.activeElement;
  const focusWasInContent = Boolean(
    activeEl &&
      ((pageContainer && pageContainer.contains(activeEl)) ||
        (firstVisitSlot && firstVisitSlot.contains(activeEl)))
  );

  applyShellChrome(route.page);

  if (!pageContainer) return;

  const [, pageMod] = await Promise.all([
    loadPageCss(route.page),
    loadPageModule(route.page),
  ]);
  if (seq !== renderSeq) return;

  const ctx = buildContext(route, seq);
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

  if (focusWasInContent) {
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

  if (!preserveScroll && !route.subPath) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function registerServiceWorkerIfPresent() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    return;
  }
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
  renderCurrentRoute({ preserveScroll: true });
}

function toggleTheme() {
  const nextIdx = (THEME_MODES.indexOf(themeMode) + 1) % THEME_MODES.length;
  themeMode = THEME_MODES[nextIdx];
  writeStoredValue(STORAGE_THEME_KEY, themeMode);
  applyTheme();
}

function bindEvents() {
  window.addEventListener("hashchange", () => {
    renderCurrentRoute({ preserveScroll: false });
  });

  if (typeof darkMedia.addEventListener === "function") {
    darkMedia.addEventListener("change", () => {
      if (themeMode === "auto") applyTheme();
    });
  }

  for (const id of ["desk-lang", "mob-lang"]) {
    document.getElementById(id)?.addEventListener("click", toggleLang);
  }
  for (const id of ["desk-theme", "mob-theme"]) {
    document.getElementById(id)?.addEventListener("click", toggleTheme);
  }

  for (const id of ["desk-brand", "mob-brand"]) {
    document.getElementById(id)?.addEventListener("click", (e) => {
      const route = parseRoute();
      if (route.page === "home" && !route.subPath) {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  document.getElementById("skip-to-content")?.addEventListener("click", () => {
    const main = document.getElementById("main-canvas");
    if (main) main.focus();
  });
}

bindEvents();
registerServiceWorkerIfPresent();
renderCurrentRoute({ preserveScroll: true });
