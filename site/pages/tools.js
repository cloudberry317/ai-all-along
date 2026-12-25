const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];

const TOOLS_COPY = {
  zh: {
    viewTabsAria: "檢視方式",
    filterAria: "產品類型篩選",
    allTypes: "全部",
    overview: "模型與產品",
    models: "模型",
    apps: "產品",
    compare: "比較",
    newThisWeek: "本週新增",
    officialSite: "官方網站",
    appType: "類型",
    recentUpdates: "最近更新",
    allModels: "查看全部模型",
    modelsBy: (brand) => `${brand} 模型`,
    close: "關閉",
    modelKinds: { language: "語言", image: "圖像", video: "影片" },
    previousModels: "前一代",
    noModels: "目前沒有上榜的模型。",
    noAppTypeItems: "目前沒有這個類型的產品。",
    modelsListAria: "各家公司模型列表",
    appsListAria: "各家公司產品列表",
    compareRows: {
      company: "公司",
      pricing: "價格",
      platforms: "支援平台",
      bestFor: "適合對象",
      highlight: "主要特色",
    },
  },
  en: {
    viewTabsAria: "Views",
    filterAria: "Filter by app type",
    allTypes: "All",
    overview: "Models & Apps",
    models: "Models",
    apps: "Apps",
    compare: "Compare",
    newThisWeek: "New this week",
    officialSite: "Official site",
    appType: "Type",
    recentUpdates: "Recent updates",
    allModels: "See all models",
    modelsBy: (brand) => `${brand} models`,
    close: "Close",
    modelKinds: { language: "Language", image: "Image", video: "Video" },
    previousModels: "Previous versions",
    noModels: "No ranked models yet.",
    noAppTypeItems: "No apps in this type yet.",
    modelsListAria: "Models by company",
    appsListAria: "Apps by company",
    compareRows: {
      company: "Company",
      pricing: "Pricing",
      platforms: "Platforms",
      bestFor: "Best for",
      highlight: "Highlight",
    },
  },
};

let lastSubPath = null;
let savedState = {
  view: "overview",
  mobTab: "models",
  appType: "all",
};

/** 公司區塊放幾個模型：語言 3 個，圖像、影片各 1 個（2026-12-25 擁有者決定）。 */
const MODELS_SHOWN = { language: 3, image: 1, video: 1 };
const MODEL_KINDS = Object.keys(MODELS_SHOWN);

/** 目前打開細節的產品或公司：{ kind: "app" | "maker", id }。 */
let openItem = null;
let sheetScroll = 0;

const MAIN_BOARD = BOARD_ORDER[0];

/** 用來排順序的那一張排行：上了主要排行（AI 代理）就用它，否則用名次最好的；同名次時照 BOARD_ORDER。 */
function keyRank(ranks) {
  const order = (r) => (BOARD_ORDER.includes(r.board) ? BOARD_ORDER.indexOf(r.board) : BOARD_ORDER.length);
  const list = (Array.isArray(ranks) ? ranks : []).filter(Boolean);
  return list.find((r) => r.board === MAIN_BOARD) || list.sort((a, b) => a.rank - b.rank || order(a) - order(b))[0] || null;
}

/** 模型的排法：先列上了主要排行的（依名次），再依其他排行的最好名次。和 make_tools.py 相同。 */
function sortModels(models) {
  const key = (m) => {
    const r = keyRank(m.ranks);
    return r ? (r.board === MAIN_BOARD ? 0 : 1000) + r.rank : Infinity;
  };
  return models.filter(Boolean).sort((a, b) => key(a) - key(b) || 0);
}

/** 模型的種類；舊資料沒有 kind，從上榜的排行看。 */
function modelKind(m) {
  if (MODEL_KINDS.includes(m.kind)) return m.kind;
  const board = keyRank(m.ranks)?.board;
  return board === "images" ? "image" : board === "video" ? "video" : "language";
}

/** 一家公司的現行模型，依種類分組。 */
function currentModels(models, kind) {
  return sortModels(models).filter((m) => m.previous !== true && modelKind(m) === kind);
}

/** 往下拉超過這個距離（px）或放開時夠快（px/ms），就關掉視窗。 */
const SWIPE_CLOSE_PX = 100;
const SWIPE_CLOSE_SPEED = 0.5;
const SWIPE_OUT_MS = 180;

/** 手指往下拉關掉視窗。內容已經捲到最上面、又是往下拉時才算，其他時候照常捲動。 */
function closeOnSwipeDown(sheet) {
  let start = null; // 手指按下的位置；null 表示這次不算
  let dragging = false;
  let distance = 0;
  let speed = 0; // 最後一段的速度，往下是正的
  let movedAt = 0;

  const release = (close) => {
    start = null;
    if (!dragging) return;
    dragging = false;
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sheet.style.transition = animate ? `transform ${SWIPE_OUT_MS}ms ease-out` : "";
    sheet.style.transform = close ? "translateY(100%)" : "";
    if (close) window.setTimeout(() => sheet.close(), animate ? SWIPE_OUT_MS : 0);
  };

  sheet.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length > 1) return release(false);
      const { clientX: x, clientY: y } = event.touches[0];
      const inside = y >= sheet.getBoundingClientRect().top;
      start = inside && sheet.scrollTop <= 0 ? { x, y } : null;
      distance = 0;
      speed = 0;
      movedAt = event.timeStamp;
    },
    { passive: true }
  );
  sheet.addEventListener(
    "touchmove",
    (event) => {
      if (!start) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!dragging) {
        if (dy <= Math.abs(dx) && Math.hypot(dx, dy) < 4) return; // 手指微動，還看不出方向
        // 第一下的方向決定是拉視窗還是捲內容
        if (dy <= Math.abs(dx) || !event.cancelable) {
          start = null;
          return;
        }
        dragging = true;
        sheet.style.transition = "none";
      }
      event.preventDefault();
      const next = Math.max(0, dy);
      speed = (next - distance) / Math.max(1, event.timeStamp - movedAt);
      movedAt = event.timeStamp;
      distance = next;
      sheet.style.transform = `translateY(${distance}px)`;
    },
    { passive: false }
  );
  sheet.addEventListener("touchend", (event) => {
    const flicked = distance > 30 && speed > SWIPE_CLOSE_SPEED && event.timeStamp - movedAt < 100;
    release(distance > SWIPE_CLOSE_PX || flicked);
  });
  sheet.addEventListener("touchcancel", () => release(false));
}

// 打開視窗時多記一筆瀏覽紀錄，手機的返回鍵就會先關掉視窗，不會離開這一頁
window.addEventListener("popstate", () => document.querySelector(".sheet[open]")?.close());

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
    APP_TYPES,
    t,
    appTypeName,
    pricingName,
    platformsText,
    formatTaipeiDate,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const { sanitizeHttpUrl, spaced, phraseHtml, formatDate } = ctx.i18n;
  const { logoSvg, appLogoKey, organizationInfo, CHEVRON } = ctx.brand;
  const copy = TOOLS_COPY[lang];
  // 只有資料裡有官方網址的產品才顯示；開新分頁
  const siteLink = (app, className = "site-link") => {
    const url = sanitizeHttpUrl(app?.url);
    return url && url.startsWith("https://")
      ? `<a class="${className}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(copy.officialSite)}<span class="sr-only"> ${esc(app.name)}</span></a>`
      : "";
  };
  const pageTitle = t(SHELL_I18N.nav.tools, lang);

  const tools = await ctx.fetchData("tools");
  if (ctx.isStale()) return;

  const companies = Array.isArray(tools?.companies) ? tools.companies.filter(Boolean) : [];
  if (companies.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const subPath = typeof ctx.subPath === "string" ? ctx.subPath : "";
  const seg = typeof ctx.segments?.[0] === "string" ? ctx.segments[0].trim() : "";
  // 網址有指定分頁時，每次點進來都要照做；沒有指定就保留上次看的分頁
  if (subPath !== lastSubPath || (seg && !ctx.isRefresh)) {
    lastSubPath = subPath;
    if (seg === "compare") {
      savedState.view = "compare";
      savedState.mobTab = "compare";
    } else if (seg === "apps") {
      savedState.view = "overview";
      savedState.mobTab = "apps";
    } else if (seg === "models") {
      savedState.view = "overview";
      savedState.mobTab = "models";
    } else {
      savedState = { view: "overview", mobTab: "models", appType: "all" };
    }
  }

  let activeView = savedState.view;
  let activeMobTab = savedState.mobTab;
  let activeAppType = savedState.appType;

  // 沒有任何產品的類型不列在篩選裡
  const usedTypes = APP_TYPES.filter((type) =>
    companies.some((c) => Array.isArray(c.apps) && c.apps.some((a) => a?.type === type.id))
  );
  if (!usedTypes.some((type) => type.id === activeAppType)) activeAppType = "all";

  // 頁首日期用這一頁自己的更新時間（台灣日期），不用模型排行的週次
  const updatedText = formatTaipeiDate(tools?.generated_at, lang);
  const weekHtml = updatedText ? `<span class="page-date">${esc(updatedText)}</span>` : "";


  const brandHtml = (c) =>
    `${esc(c.brand)}${c.company && c.company !== c.brand ? ` <span class="company-name">${esc(c.company)}</span>` : ""}`;

  /** 一個模型：名稱和一行定位。label 是右邊的種類，只有公司區塊的圖像、影片模型才有。 */
  const modelHtml = (m, label = "") => {
    const position = m?.previous === true ? "" : t(m?.positioning, lang);
    return `
      <li class="model-row">
        <span class="model-name">${esc(m?.name)}</span>
        ${label ? `<span class="model-kind">${esc(label)}</span>` : ""}
        ${position ? `<span class="model-position">${phraseHtml(position, lang)}</span>` : ""}
      </li>`;
  };

  const renderModelsColumnHtml = () => {
    const modelCompanies = companies.filter(
      (c) => Array.isArray(c.models) && c.models.length > 0
    );

    if (modelCompanies.length === 0) {
      return `<p class="sec-meta">${esc(copy.noModels)}</p>`;
    }

    return `<div class="company-blocks">${modelCompanies
      .map((c) => {
        const [languageRows, ...mediaRows] = MODEL_KINDS.map((kind) =>
          currentModels(c.models, kind)
            .slice(0, MODELS_SHOWN[kind])
            .map((m) => modelHtml(m, kind === "language" ? "" : copy.modelKinds[kind]))
            .join("")
        );
        const lists = [languageRows, mediaRows.join("")].filter(Boolean);
        return `
          <section class="block company-block" id="maker-models-${esc(c.id)}">
            <h3 class="company-title">${logoSvg(organizationInfo(c.id).logo, c.brand)}<button type="button" class="company-open" data-maker-id="${esc(c.id)}" aria-haspopup="dialog">${brandHtml(c)}<span class="sr-only"> ${esc(copy.allModels)}</span></button>${CHEVRON}</h3>
            ${lists.map((rows) => `<ul class="model-list">${rows}</ul>`).join("")}
          </section>`;
      })
      .join("")}</div>`;
  };

  const renderAppsListHtml = () => {
    const entries = companies.flatMap((c) =>
      (Array.isArray(c.apps) ? c.apps.filter(Boolean) : [])
        .filter((a) => activeAppType === "all" || a.type === activeAppType)
        .map((a) => ({ company: c, app: a }))
    );

    if (entries.length === 0) {
      return `<p class="sec-meta">${esc(copy.noAppTypeItems)}</p>`;
    }

    return `<div class="app-tiles">${entries
      .map(
        ({ company: c, app: a }) => `
          <button type="button" class="block app-tile" data-app-id="${esc(a.id)}" aria-haspopup="dialog">
            ${logoSvg(appLogoKey(a.id, c.id), a.name)}
            <span class="app-tile-name">${esc(a.name)}</span>
            <span class="app-tile-type">${esc(appTypeName(a.type, lang))}</span>
            ${a.is_new === true ? `<span class="new-mark">${esc(copy.newThisWeek)}</span>` : ""}
          </button>`
      )
      .join("")}</div>`;
  };

  const sheetHeadHtml = (logo, title, company) => `
      <div class="sheet-head">
        ${logo}
        <div>
          <h2 class="sheet-title" id="app-sheet-title">${esc(title)}</h2>
          <p class="sheet-company">${esc(company)}</p>
        </div>
        <button type="button" class="sheet-close" data-close-sheet aria-label="${esc(copy.close)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`;

  /** 點公司後打開的細節：全部的現行模型依種類分組，被取代的放在最後的「前一代」。 */
  const makerSheetHtml = (c) => {
    const groups = [
      ...MODEL_KINDS.map((kind) => [copy.modelKinds[kind], currentModels(c.models, kind)]),
      [copy.previousModels, sortModels(c.models).filter((m) => m.previous === true)],
    ];
    return `
      ${sheetHeadHtml(logoSvg(organizationInfo(c.id).logo, c.brand), copy.modelsBy(c.brand), c.company)}
      ${groups
        .filter(([, models]) => models.length > 0)
        .map(
          ([title, models]) => `
      <h3 class="model-group">${esc(title)}</h3>
      <ul class="model-list">${models.map((m) => modelHtml(m)).join("")}</ul>`
        )
        .join("")}`;
  };

  /** 點產品後從下方打開的細節。 */
  const appSheetHtml = ({ company: c, app: a }) => {
    const updates = Array.isArray(a.updates) ? a.updates.filter((u) => t(u?.title, lang)) : [];
    const updateHtml = (u) => {
      const url = sanitizeHttpUrl(u.url);
      const title = esc(spaced(t(u.title, lang)));
      return `<li><time datetime="${esc(u.date)}">${esc(formatDate(u.date, lang))}</time>${
        url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : `<span>${title}</span>`
      }</li>`;
    };
    return `
      ${sheetHeadHtml(logoSvg(appLogoKey(a.id, c.id), a.name), a.name, c.company)}
      <p class="sheet-desc">${esc(spaced(t(a.blurb, lang)))}</p>
      <dl class="sheet-facts">
        ${[
          [copy.appType, appTypeName(a.type, lang)],
          [copy.compareRows.pricing, pricingName(a.pricing, lang)],
          [copy.compareRows.platforms, platformsText(a.platforms, lang)],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`)
          .join("")}
      </dl>
      ${updates.length ? `<h3 class="block-title">${esc(copy.recentUpdates)}</h3><ul class="sheet-updates">${updates.map(updateHtml).join("")}</ul>` : ""}
      ${siteLink(a, "pill-link")}`;
  };

  const renderCompareHtml = () => {
    const rows = copy.compareRows;
    const sections = APP_TYPES.map((type) => {
      const items = [];
      for (const c of companies) {
        const apps = Array.isArray(c.apps) ? c.apps : [];
        for (const a of apps) {
          if (a && a.type === type.id && a.compare && a.compare.best_for && a.compare.highlight) {
            items.push({ company: c, app: a });
          }
        }
      }
      return { type, items };
    }).filter((s) => s.items.length >= 2);

    if (sections.length === 0) {
      return `<p class="coming-soon">${esc(t(SHELL_I18N.comingSoon, lang))}</p>`;
    }

    return `
      <div class="compare-sections">
        ${sections
          .map(
            ({ type, items }) => `
              <section class="compare-section">
                <h2 class="sec-title compare-type-title">${esc(type[lang])}</h2>

                <div class="block compare-table-wrap" tabindex="0" role="region" aria-label="${esc(type[lang])}">
                  <table class="compare-table">
                    <thead>
                      <tr>
                        <th scope="col"></th>
                        ${items.map(({ app, company }) => `<th scope="col">${logoSvg(appLogoKey(app.id, company.id), app.name)}<span>${esc(app.name)}</span></th>`).join("")}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row">${esc(rows.company)}</th>
                        ${items.map(({ company }) => `<td>${esc(company.company)}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.pricing)}</th>
                        ${items.map(({ app }) => `<td>${esc(pricingName(app.pricing, lang))}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.platforms)}</th>
                        ${items.map(({ app }) => `<td>${esc(platformsText(app.platforms, lang))}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.bestFor)}</th>
                        ${items.map(({ app }) => `<td>${esc(t(app.compare.best_for, lang))}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.highlight)}</th>
                        ${items.map(({ app }) => `<td>${esc(t(app.compare.highlight, lang))}</td>`).join("")}
                      </tr>
                      ${
                        items.some(({ app }) => siteLink(app))
                          ? `<tr><th scope="row">${esc(copy.officialSite)}</th>${items.map(({ app }) => `<td>${siteLink(app)}</td>`).join("")}</tr>`
                          : ""
                      }
                    </tbody>
                  </table>
                </div>

                <div class="block compare-list">
                  ${items
                    .map(
                      ({ company, app }) => `
                        <details class="compare-item" id="compare-${esc(app.id)}">
                          <summary>
                            ${logoSvg(appLogoKey(app.id, company.id), app.name)}
                            <span class="compare-item-app">
                              <span class="compare-item-name">${esc(app.name)}</span>
                              <span class="compare-item-price">${esc(pricingName(app.pricing, lang))}</span>
                            </span>
                            <span class="compare-item-for"><span class="sr-only">${esc(rows.bestFor)} </span>${esc(t(app.compare.best_for, lang))}</span>
                            ${CHEVRON}
                          </summary>
                          <dl class="compare-item-body">
                            ${[
                              [rows.highlight, t(app.compare.highlight, lang)],
                              [rows.platforms, platformsText(app.platforms, lang)],
                              [rows.company, company.company],
                            ]
                              .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
                              .join("")}
                          </dl>
                          ${siteLink(app)}
                        </details>
                      `
                    )
                    .join("")}
                </div>
              </section>
            `
          )
          .join("")}
      </div>
    `;
  };

  const renderOverviewHtml = () => {
    const filterButtonsHtml = [
      `<button type="button" class="filter-btn${activeAppType === "all" ? " active" : ""}" role="tab" aria-selected="${activeAppType === "all" ? "true" : "false"}" aria-controls="makers-apps-scroll" data-app-type="all">${esc(copy.allTypes)}</button>`,
      ...usedTypes.map((a) => {
        const isActive = activeAppType === a.id;
        return `<button type="button" class="filter-btn${isActive ? " active" : ""}" role="tab" aria-selected="${isActive ? "true" : "false"}" aria-controls="makers-apps-scroll" data-app-type="${esc(a.id)}">${esc(a[lang])}</button>`;
      }),
    ].join("");

    return `
      <div class="makers-split">
        <section class="makers-col${activeMobTab !== "models" ? " mob-hidden" : ""}" aria-label="${esc(copy.models)}">
          <div class="makers-col-head">
            <h2 class="makers-col-title">${esc(copy.models)}</h2>
          </div>
          <div class="makers-col-scroll" data-keep-scroll="models" tabindex="0" role="region" aria-label="${esc(copy.modelsListAria)}">
            ${renderModelsColumnHtml()}
          </div>
        </section>

        <section class="makers-col${activeMobTab !== "apps" ? " mob-hidden" : ""}" aria-label="${esc(copy.apps)}">
          <div class="makers-col-head">
            <h2 class="makers-col-title">${esc(copy.apps)}</h2>
          </div>
          <div class="filter-bar makers-col-filter" data-keep-scroll="app-types" role="tablist" aria-label="${esc(copy.filterAria)}">
            ${filterButtonsHtml}
          </div>
          <div class="makers-col-scroll" data-keep-scroll="apps" id="makers-apps-scroll" tabindex="0" role="region" aria-label="${esc(copy.appsListAria)}">
            ${renderAppsListHtml()}
          </div>
        </section>
      </div>
    `;
  };

  const renderBodyHtml = () =>
    activeView === "compare" ? renderCompareHtml() : renderOverviewHtml();

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      ${weekHtml}
    </div>

    <div class="board-tabs makers-tabs-desk" role="tablist" aria-label="${esc(copy.viewTabsAria)}">
      <button type="button" role="tab" aria-selected="${activeView === "overview" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeView === "overview" ? " active" : ""}" data-makers-desk="overview">${esc(copy.overview)}</button>
      <button type="button" role="tab" aria-selected="${activeView === "compare" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeView === "compare" ? " active" : ""}" data-makers-desk="compare">${esc(copy.compare)}</button>
    </div>

    <div class="board-tabs makers-tabs-mob" role="tablist" aria-label="${esc(copy.viewTabsAria)}">
      <button type="button" role="tab" aria-selected="${activeMobTab === "models" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeMobTab === "models" ? " active" : ""}" data-makers-mob="models">${esc(copy.models)}</button>
      <button type="button" role="tab" aria-selected="${activeMobTab === "apps" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeMobTab === "apps" ? " active" : ""}" data-makers-mob="apps">${esc(copy.apps)}</button>
      <button type="button" role="tab" aria-selected="${activeMobTab === "compare" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeMobTab === "compare" ? " active" : ""}" data-makers-mob="compare">${esc(copy.compare)}</button>
    </div>

    <div id="makers-panel">
      ${renderBodyHtml()}
    </div>
    <dialog class="sheet" aria-labelledby="app-sheet-title"></dialog>
  `;

  const deskTabs = container.querySelector(".makers-tabs-desk");
  const mobTabs = container.querySelector(".makers-tabs-mob");
  const panel = container.querySelector("#makers-panel");

  const sheet = container.querySelector(".sheet");
  sheet.addEventListener("scroll", () => {
    sheetScroll = sheet.scrollTop;
  });
  const itemHtml = ({ kind, id }) => {
    if (kind === "maker") {
      const maker = companies.find((c) => c.id === id && c.models?.length);
      return maker ? makerSheetHtml(maker) : "";
    }
    const company = companies.find((c) => c.apps?.some((a) => a?.id === id));
    return company ? appSheetHtml({ company, app: company.apps.find((a) => a?.id === id) }) : "";
  };
  const openSheet = (item, scrollTop = 0) => {
    const html = itemHtml(item);
    openItem = html ? item : null;
    if (!html) return;
    sheet.innerHTML = html;
    sheet.style.transform = "";
    sheet.showModal();
    sheet.scrollTop = scrollTop;
    sheetScroll = scrollTop;
  };
  panel.addEventListener("click", (event) => {
    const { appId, makerId } = event.target.closest(".app-tile, .company-open")?.dataset || {};
    if (!appId && !makerId) return;
    openSheet(appId ? { kind: "app", id: appId } : { kind: "maker", id: makerId });
    if (sheet.open) history.pushState({ ...history.state, sheet: true }, "");
  });
  sheet.addEventListener("close", () => {
    // 重畫過頁面時，瀏覽器找不到原本的按鈕，自己把焦點還給它
    if (openItem) panel.querySelector(`[data-${openItem.kind}-id="${CSS.escape(openItem.id)}"]`)?.focus({ preventScroll: true });
    openItem = null;
    // 不是按返回鍵關的：把打開時多記的那一筆收回來
    if (history.state?.sheet) history.back();
    // 從連結直接打開的：關掉後網址也改回清單，重新載入才不會又打開
    if (window.location.hash.startsWith("#/tools/apps/")) history.replaceState(history.state, "", "#/tools/apps");
  });
  // 看到一半時資料更新而重畫：把同一個細節再打開
  if (ctx.isRefresh && openItem) openSheet(openItem, sheetScroll);
  else {
    openItem = null;
    if (seg === "apps" && ctx.segments[1] && !ctx.isRefresh) openSheet({ kind: "app", id: ctx.segments[1] });
    // 視窗開著時重新載入：視窗已經關了，把多記的那一筆收回來
    if (history.state?.sheet && !sheet.open) history.back();
  }
  closeOnSwipeDown(sheet);
  // 按關閉鍵或點視窗外面都能關掉；點到視窗裡的空白處不關
  sheet.addEventListener("click", (event) => {
    const box = sheet.getBoundingClientRect();
    const outside =
      event.target === sheet &&
      (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
    if (outside || event.target.closest("[data-close-sheet]")) sheet.close();
  });

  const syncTabStates = () => {
    deskTabs?.querySelectorAll(".board-tab[data-makers-desk]").forEach((btn) => {
      const isActive = btn.dataset.makersDesk === activeView;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.setAttribute("tabindex", isActive ? "0" : "-1");
    });
    mobTabs?.querySelectorAll(".board-tab[data-makers-mob]").forEach((btn) => {
      const isActive = btn.dataset.makersMob === activeMobTab;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.setAttribute("tabindex", isActive ? "0" : "-1");
    });
    savedState = {
      view: activeView,
      mobTab: activeMobTab,
      appType: activeAppType,
    };
  };

  const bindFilterHandlers = () => {
    const filterBar = panel?.querySelector(".makers-col-filter");
    const appsScroll = panel?.querySelector("#makers-apps-scroll");
    if (!filterBar || !appsScroll) return;

    filterBar.addEventListener("click", (event) => {
      const btn = event.target.closest(".filter-btn[data-app-type]");
      if (!btn || !filterBar.contains(btn)) return;

      const nextType = btn.dataset.appType || "all";
      if (nextType === activeAppType) return;

      activeAppType = nextType;
      savedState.appType = activeAppType;

      filterBar.querySelectorAll(".filter-btn[data-app-type]").forEach((el) => {
        const isActive = el.dataset.appType === activeAppType;
        el.classList.toggle("active", isActive);
        el.setAttribute("aria-selected", isActive ? "true" : "false");
        el.setAttribute("tabindex", isActive ? "0" : "-1");
      });

      appsScroll.innerHTML = renderAppsListHtml();
      appsScroll.scrollTop = 0;
    });

    if (filterBar) ctx.bindTablist(filterBar, ".filter-btn[data-app-type]");
  };

  bindFilterHandlers();
  if (deskTabs) ctx.bindTablist(deskTabs, ".board-tab[data-makers-desk]");
  if (mobTabs) ctx.bindTablist(mobTabs, ".board-tab[data-makers-mob]");

  if (deskTabs && panel) {
    deskTabs.addEventListener("click", (event) => {
      const btn = event.target.closest(".board-tab[data-makers-desk]");
      if (!btn || !deskTabs.contains(btn)) return;

      const nextView = btn.dataset.makersDesk;
      if (nextView === activeView) return;

      activeView = nextView;
      if (activeView === "compare") {
        activeMobTab = "compare";
      } else if (activeMobTab === "compare") {
        activeMobTab = "models";
      }
      syncTabStates();
      panel.innerHTML = renderBodyHtml();
      bindFilterHandlers();
    });
  }

  if (mobTabs && panel) {
    mobTabs.addEventListener("click", (event) => {
      const btn = event.target.closest(".board-tab[data-makers-mob]");
      if (!btn || !mobTabs.contains(btn)) return;

      const nextMobTab = btn.dataset.makersMob;
      if (nextMobTab === activeMobTab) return;

      const prevView = activeView;
      activeMobTab = nextMobTab;
      activeView = activeMobTab === "compare" ? "compare" : "overview";
      syncTabStates();

      if (activeView === "overview" && prevView === "overview") {
        const cols = panel.querySelectorAll(".makers-col");
        cols[0]?.classList.toggle("mob-hidden", activeMobTab !== "models");
        cols[1]?.classList.toggle("mob-hidden", activeMobTab !== "apps");
      } else {
        panel.innerHTML = renderBodyHtml();
        bindFilterHandlers();
      }
    });
  }
}
