import { mountSheet, sheetHeadHtml } from "../sheet.js";

const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];

const TOOLS_COPY = {
  zh: {
    viewTabsAria: "檢視方式",
    companies: "公司",
    compare: "比較",
    newMark: "新",
    officialSite: "官方網站",
    recentUpdates: "最近更新",
    seeAll: "的產品與全部模型",
    appTabsAria: "產品",
    models: "模型",
    modelKinds: { image: "圖像", video: "影片" },
    previousModels: "前一代模型：",
    listSeparator: "、",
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
    companies: "Companies",
    compare: "Compare",
    newMark: "New",
    officialSite: "Official site",
    recentUpdates: "Recent updates",
    seeAll: "apps and all models",
    appTabsAria: "Apps",
    models: "Models",
    modelKinds: { image: "Image", video: "Video" },
    previousModels: "Previous models: ",
    listSeparator: ", ",
    compareRows: {
      company: "Company",
      pricing: "Pricing",
      platforms: "Platforms",
      bestFor: "Best for",
      highlight: "Highlight",
    },
  },
};

/** 目前的分頁：companies 或 compare。離開這一頁再回來時保留。 */
let view = "companies";

/** 公司視窗裡按過的產品；資料更新而重畫時保留，重新打開視窗時清掉。 */
let pickedApp = "";

/** 公司區塊放幾個語言模型；其他的和圖像、影片模型點開看（2026-12-25 擁有者決定）。 */
const MODELS_SHOWN = 3;
const MODEL_KINDS = ["language", "image", "video"];

const MAIN_BOARD = BOARD_ORDER[0];

/** 用來排順序的那一張排行：上了主要排行（AI 代理）就用它，否則用名次最好的；同名次時照 BOARD_ORDER。 */
function keyRank(ranks) {
  const order = (r) => (BOARD_ORDER.includes(r.board) ? BOARD_ORDER.indexOf(r.board) : BOARD_ORDER.length);
  const list = (Array.isArray(ranks) ? ranks : []).filter(Boolean);
  return list.find((r) => r.board === MAIN_BOARD) || list.sort((a, b) => a.rank - b.rank || order(a) - order(b))[0] || null;
}

/** 模型的種類；舊資料沒有 kind，從上榜的排行看。 */
function modelKind(m) {
  if (MODEL_KINDS.includes(m.kind)) return m.kind;
  const board = keyRank(m.ranks)?.board;
  return board === "images" ? "image" : board === "video" ? "video" : "language";
}

/** 一家公司的現行模型，依種類分組。 */
function currentModels(models, kind) {
  return models.filter((m) => m.previous !== true && modelKind(m) === kind);
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
    APP_TYPES,
    t,
    appTypeName,
    pricingName,
    platformsText,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const { sanitizeHttpUrl, spaced, phraseHtml, formatDate } = ctx.i18n;
  const { logoSvg, appLogoKey, CHEVRON } = ctx.brand;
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
  if (!ctx.isRefresh) pickedApp = "";

  const companies = Array.isArray(tools?.companies) ? tools.companies.filter(Boolean) : [];
  if (companies.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const [seg = "", appId = ""] = (ctx.segments ?? []).map((part) => String(part).trim());
  // 網址有指定分頁時照做；沒有指定，或只是資料更新而重畫，就留在原本的分頁
  if (seg && !ctx.isRefresh) view = seg === "compare" ? "compare" : "companies";

  /** 一個模型：名稱和一行定位；圖像、影片模型在右邊標種類。 */
  const modelHtml = (m) => {
    const position = t(m?.positioning, lang);
    const kind = copy.modelKinds[modelKind(m)];
    return `
      <li class="model-row">
        <span class="model-name">${esc(m?.name)}${kind ? ` <span class="model-kind">${esc(kind)}</span>` : ""}</span>
        ${position ? `<span class="model-position">${phraseHtml(position, lang)}</span>` : ""}
      </li>`;
  };

  const appsOf = (c) => (Array.isArray(c.apps) ? c.apps.filter(Boolean) : []);
  const newMark = (a) => (a.is_new === true ? `<span class="new-mark">${esc(copy.newMark)}</span>` : "");

  /** 一家公司一塊：公司名、產品圖示、主要的語言模型。點產品圖示會直接打開那個產品。 */
  const companyBlockHtml = (c) => {
    const icons = appsOf(c)
      .map(
        (a) => `
              <li><button type="button" class="app-icon" data-open="app:${esc(a.id)}" aria-haspopup="dialog">${logoSvg(appLogoKey(a.id, c.id), a.name)}<span>${esc(a.name)}</span>${newMark(a)}</button></li>`
      )
      .join("");
    const models = currentModels(c.models ?? [], "language").slice(0, MODELS_SHOWN).map(modelHtml).join("");
    return `
          <section class="block company-block">
            <h2 class="company-title"><button type="button" class="company-open" data-open="maker:${esc(c.id)}" aria-haspopup="dialog">${esc(c.company)}<span class="sr-only"> ${esc(copy.seeAll)}</span></button>${CHEVRON}</h2>
            ${icons ? `<ul class="app-icons">${icons}</ul>` : ""}
            ${models ? `<ul class="model-list">${models}</ul>` : ""}
          </section>`;
  };

  const renderCompaniesHtml = () => `<div class="company-blocks">${companies.map(companyBlockHtml).join("")}</div>`;

  /** 產品的內容：介紹、價格、支援平台、最近更新、官方網站。 */
  const appBodyHtml = (a) => {
    const updates = Array.isArray(a.updates) ? a.updates.filter((u) => t(u?.title, lang)) : [];
    const updateHtml = (u) => {
      const url = sanitizeHttpUrl(u.url);
      const title = esc(spaced(t(u.title, lang)));
      return `<li><time datetime="${esc(u.date)}">${esc(formatDate(u.date, lang))}</time>${
        url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : `<span>${title}</span>`
      }</li>`;
    };
    return `
        <p class="sheet-desc">${esc(spaced(t(a.blurb, lang)))}</p>
        <dl class="sheet-facts">
          ${[
            [copy.compareRows.pricing, pricingName(a.pricing, lang)],
            [copy.compareRows.platforms, platformsText(a.platforms, lang)],
          ]
            .filter(([, value]) => value)
            .map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`)
            .join("")}
        </dl>
        ${updates.length ? `<h4 class="sheet-updates-title">${esc(copy.recentUpdates)}</h4><ul class="sheet-updates">${updates.map(updateHtml).join("")}</ul>` : ""}
        ${siteLink(a, "pill-link")}`;
  };

  /**
   * 點公司後打開的細節：上面一排產品圖示，按了切換下面那一塊的產品介紹；
   * 再下面一塊是全部的現行模型，前一代只用小灰字列名稱。openApp 是先顯示的產品，沒指定就是第一個。
   */
  const companySheetHtml = (c, openApp = "") => {
    const models = c.models ?? [];
    const current = MODEL_KINDS.flatMap((kind) => currentModels(models, kind));
    const previous = models.filter((m) => m.previous === true).map((m) => m.name);
    const apps = appsOf(c);
    const shown = apps.find((a) => a.id === openApp) ?? apps[0];
    const hasTabs = apps.length > 1;
    const tabsHtml = apps
      .map(
        (a) =>
          `<button type="button" role="tab" id="sheet-tab-${esc(a.id)}" class="sheet-tab" data-app="${esc(a.id)}" aria-controls="sheet-app-${esc(a.id)}" aria-selected="${a === shown}">${logoSvg(appLogoKey(a.id, c.id), a.name)}<span>${esc(a.name)}</span></button>`
      )
      .join("");
    // 只有一個產品時不用切換，圖示放在名稱左邊
    const panelsHtml = apps
      .map(
        (a) => `
      <section class="block sheet-block sheet-app" id="sheet-app-${esc(a.id)}"${hasTabs ? ` role="tabpanel" aria-labelledby="sheet-tab-${esc(a.id)}"` : ""}${a === shown ? "" : " hidden"}>
        <div class="sheet-app-head">
          ${hasTabs ? "" : logoSvg(appLogoKey(a.id, c.id), a.name)}
          <div>
            <h3 class="block-title">${esc(a.name)}${a.is_new === true ? ` ${newMark(a)}` : ""}</h3>
            <p class="sheet-app-type">${esc(appTypeName(a.type, lang))}</p>
          </div>
        </div>
        ${appBodyHtml(a)}
      </section>`
      )
      .join("");
    return `
      ${sheetHeadHtml("", esc(c.company), "", lang)}
      ${hasTabs ? `<div class="sheet-tabs" role="tablist" aria-label="${esc(copy.appTabsAria)}">${tabsHtml}</div>` : ""}
      ${panelsHtml}
      ${
        current.length || previous.length
          ? `<section class="block sheet-block"><h3 class="block-title">${esc(copy.models)}</h3>
        ${current.length ? `<ul class="model-list">${current.map(modelHtml).join("")}</ul>` : ""}
        ${previous.length ? `<p class="model-previous">${esc(copy.previousModels)}${previous.map((name) => `<span>${esc(name)}</span>`).join(copy.listSeparator)}</p>` : ""}
      </section>`
          : ""
      }`;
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

  const renderBodyHtml = () => (view === "compare" ? renderCompareHtml() : renderCompaniesHtml());
  const tabHtml = (id) =>
    `<button type="button" role="tab" id="makers-tab-${id}" aria-selected="${view === id}" aria-controls="makers-panel" class="board-tab${view === id ? " active" : ""}" data-view="${id}">${esc(copy[id])}</button>`;

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
    </div>
    <div class="board-tabs" role="tablist" aria-label="${esc(copy.viewTabsAria)}">${tabHtml("companies")}${tabHtml("compare")}</div>
    <div id="makers-panel" role="tabpanel" aria-labelledby="makers-tab-${view}">${renderBodyHtml()}</div>
  `;

  const tabs = container.querySelector(".board-tabs");
  const panel = container.querySelector("#makers-panel");

  // 視窗的 key：「maker:<公司 id>」，或「app:<產品 id>」（同一家公司的視窗，先顯示那個產品）
  const sheet = mountSheet(container, {
    html: (key) => {
      const id = key.slice(key.indexOf(":") + 1);
      const isApp = key.startsWith("app:");
      const company = companies.find((c) => (isApp ? appsOf(c).some((a) => a.id === id) : c.id === id));
      return company ? companySheetHtml(company, pickedApp || (isApp ? id : "")) : "";
    },
    opener: (key) => panel.querySelector(`[data-open="${CSS.escape(key)}"]`),
    isRefresh: ctx.isRefresh,
    linked: seg === "apps" && appId ? `app:${appId}` : "",
    listHash: "#/tools",
  });
  panel.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open]");
    if (!button) return;
    pickedApp = "";
    sheet.open(button.dataset.open, button);
    bindSheetTabs();
  });

  // 視窗的內容每次打開都是新的，左右鍵切換要重新接上
  const bindSheetTabs = () => ctx.bindTablist(sheet.element.querySelector(".sheet-tabs"), ".sheet-tab");
  bindSheetTabs(); // 從連結直接打開，或資料更新後重新打開
  sheet.element.addEventListener("click", (event) => {
    const picked = event.target.closest(".sheet-tab");
    if (!picked) return;
    pickedApp = picked.dataset.app;
    sheet.element.querySelectorAll(".sheet-tab").forEach((tab) => tab.setAttribute("aria-selected", String(tab === picked)));
    sheet.element.querySelectorAll(".sheet-app").forEach((panel) => {
      panel.hidden = panel.id !== `sheet-app-${pickedApp}`;
    });
  });

  ctx.bindTablist(tabs, ".board-tab");
  tabs.addEventListener("click", (event) => {
    const next = event.target.closest(".board-tab")?.dataset.view;
    if (!next || next === view) return;
    view = next;
    tabs.querySelectorAll(".board-tab").forEach((btn) => {
      const isActive = btn.dataset.view === view;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    panel.setAttribute("aria-labelledby", `makers-tab-${view}`);
    panel.innerHTML = renderBodyHtml();
  });
}
