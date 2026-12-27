import { mountPager } from "../pager.js";
import { mountSheet, sheetHeadHtml } from "../sheet.js";

const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];

const TOOLS_COPY = {
  zh: {
    viewTabsAria: "檢視方式",
    typeTabsAria: "產品類型",
    app: "產品",
    companies: "公司",
    compare: "比較",
    newMark: "新",
    officialSite: "官方網站",
    recentUpdates: "最近更新",
    seeAll: "的產品與全部模型",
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
    typeTabsAria: "App types",
    app: "App",
    companies: "Companies",
    compare: "Compare",
    newMark: "New",
    officialSite: "Official site",
    recentUpdates: "Recent updates",
    seeAll: "apps and all models",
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

/** 剛才是不是從公司列表點進公司頁：是的話，「返回」就回到列表原本看到的地方。 */
let openedFromList = false;

/** 同類比較目前看的產品類型。 */
let compareType = "";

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
    taiwanNote,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const { sanitizeHttpUrl, spaced, phraseHtml, formatShortDate } = ctx.i18n;
  const { logoSvg, appLogoKey, CHEVRON, PLATFORM_ICONS } = ctx.brand;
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

  const [seg = "", segId = ""] = (ctx.segments ?? []).map((part) => String(part).trim());
  // 網址有指定分頁時照做；沒有指定，或只是資料更新而重畫，就留在原本的分頁
  if (seg && !ctx.isRefresh) view = seg === "compare" ? "compare" : "companies";
  if (view === "compare" && segId && !ctx.isRefresh) compareType = segId;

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

  /** 「手機 App、電腦版」這種清單只在頓號或逗號後面換行，不拆開名稱。 */
  const keepItemsHtml = (value) =>
    esc(value).replace(/[^、,]+[、,]?/g, (part) => {
      const name = part.trim();
      // 三個詞以上的英文名稱（Built into other apps）做記號，比較表格窄的時候可以換行
      const long = lang === "en" && name.split(" ").length > 2 ? " keep-long" : "";
      return `<span class="keep${long}">${name}</span>${lang === "zh" ? "<wbr>" : " "}`;
    });

  const appsOf = (c) => (Array.isArray(c.apps) ? c.apps.filter(Boolean) : []);
  const newMark = (a) => (a.is_new === true ? `<span class="new-mark">${esc(copy.newMark)}</span>` : "");

  /** 名稱下面的小灰字後面接「・台灣未開放」；能用的產品不寫。 */
  const withTaiwan = (text, a) => esc([text, taiwanNote(a, lang)].filter(Boolean).join(lang === "zh" ? "・" : " · "));

  /** 一家公司一塊：公司名、產品圖示、主要的語言模型。點哪裡都是打開公司頁。 */
  const companyBlockHtml = (c) => {
    const icons = appsOf(c)
      .map(
        (a, i) => `
              <li class="app-icon" data-morph="apps:${esc(a.id)}${i ? "" : ` company:${esc(c.id)}`}">${logoSvg(appLogoKey(a.id, c.id), a.name)}<span>${esc(a.name)}${taiwanNote(a, lang) ? `<small class="tw-note">${esc(taiwanNote(a, lang))}</small>` : ""}</span>${newMark(a)}</li>`
      )
      .join("");
    const models = currentModels(c.models ?? [], "language").slice(0, MODELS_SHOWN).map(modelHtml).join("");
    return `
          <section class="block company-block">
            <h2 class="company-title"><a class="company-open" href="#/tools/company/${encodeURIComponent(c.id)}">${esc(c.company)}<span class="sr-only"> ${esc(copy.seeAll)}</span></a></h2>
            ${icons ? `<ul class="app-icons">${icons}</ul>` : ""}
            ${models ? `<ul class="model-list">${models}</ul>` : ""}
          </section>`;
  };

  const renderCompaniesHtml = () => `<div class="company-blocks">${companies.map(companyBlockHtml).join("")}</div>`;

  /** 最近更新的日期；不是今年的帶年份，中文在年份後面換行才放得下。 */
  const updateDateHtml = (date) => {
    const year = String(date ?? "").slice(0, 4);
    const day = esc(formatShortDate(date, lang));
    if (year === String(new Date().getFullYear())) return day;
    return lang === "zh" ? `${esc(year)}/<wbr>${day}` : `${day}, ${esc(year)}`;
  };

  /** 產品的細節視窗：介紹、價格、支援平台、最近更新、官方網站。 */
  const appSheetHtml = (c, a) => {
    const updates = Array.isArray(a.updates) ? a.updates.filter((u) => t(u?.title, lang)) : [];
    const updateHtml = (u) => {
      const url = sanitizeHttpUrl(u.url);
      const row = `<time datetime="${esc(u.date)}">${updateDateHtml(u.date)}</time><span>${esc(spaced(t(u.title, lang)))}</span>`;
      return `<li>${url ? `<a class="update-row" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${row}</a>` : `<div class="update-row">${row}</div>`}</li>`;
    };
    const price = pricingName(a.pricing, lang);
    const platforms = Array.isArray(a.platforms) ? a.platforms.filter(Boolean) : [];
    const platformHtml = (p) => `<li>${PLATFORM_ICONS[p] ?? ""}<span>${phraseHtml(platformsText([p], lang), lang)}</span></li>`;
    const factsHtml = [
      price && `<div class="fact-price"><dt>${esc(copy.compareRows.pricing)}</dt><dd>${esc(price)}</dd></div>`,
      platforms.length && `<div><dt class="sr-only">${esc(copy.compareRows.platforms)}</dt><dd><ul class="fact-platforms">${platforms.map(platformHtml).join("")}</ul></dd></div>`,
    ].filter(Boolean).join("");
    return `
      ${sheetHeadHtml(logoSvg(appLogoKey(a.id, c.id), a.name), `${esc(a.name)}${a.is_new === true ? ` ${newMark(a)}` : ""}`, withTaiwan(appTypeName(a.type, lang), a), lang)}
      <p class="sheet-desc">${esc(spaced(t(a.blurb, lang)))}</p>
      ${factsHtml ? `<dl class="sheet-facts">${factsHtml}</dl>` : ""}
      ${updates.length ? `<h3 class="block-title">${esc(copy.recentUpdates)}</h3><ul class="sheet-updates">${updates.map(updateHtml).join("")}</ul>` : ""}
      ${siteLink(a, "pill-link")}`;
  };

  /** 公司頁：代表色的大色塊、產品一個一塊（點開是細節視窗）、全部的現行模型；前一代只用小灰字列名稱。 */
  const companyPageHtml = (c) => {
    const apps = appsOf(c);
    const models = c.models ?? [];
    const current = MODEL_KINDS.flatMap((kind) => currentModels(models, kind));
    const previous = models.filter((m) => m.previous === true).map((m) => m.name);
    const cover = ctx.brand.companyCover(c.id);
    const appsHtml = apps
      .map(
        (a) => `
        <li><button type="button" class="block app-tile" data-app="${esc(a.id)}" data-morph="apps:${esc(a.id)}" aria-haspopup="dialog">${logoSvg(appLogoKey(a.id, c.id), a.name, { flushLeft: true })}<span class="app-tile-text"><span class="app-tile-name">${esc(a.name)}</span><span class="app-tile-type">${esc(appTypeName(a.type, lang))}${taiwanNote(a, lang) ? `<br>${esc(taiwanNote(a, lang))}` : ""}</span></span>${newMark(a)}</button></li>`
      )
      .join("");
    return `
    <div class="company-page">
      <a class="back-link" href="#/tools">${CHEVRON}${esc(pageTitle)}</a>
      <div class="company-cover" data-morph="company:${esc(c.id)}" style="${cover.style}"><h1>${esc(c.company)}</h1>${cover.art}</div>
      ${apps.length ? `<ul class="app-tiles" data-count="${apps.length}">${appsHtml}</ul>` : ""}
      ${
        current.length || previous.length
          ? `<section class="block company-models">
        <h2 class="block-title">${esc(copy.models)}</h2>
        ${current.length ? `<ul class="model-list">${current.map(modelHtml).join("")}</ul>` : ""}
        ${previous.length ? `<p class="model-previous">${esc(copy.previousModels)}${previous.map((name) => `<span>${esc(name)}</span>`).join(copy.listSeparator)}</p>` : ""}
      </section>`
          : ""
      }
    </div>`;
  };

  // 已經按了別頁、舊頁面還沒換掉的時候不寫網址，才不會把換頁取消
  const writeTabHash = (hash) => {
    if (/^#\/tools(\/compare(\/|$)|$)/.test(window.location.hash)) history.replaceState(history.state, "", hash);
  };

  const renderCompanyPage = (c) => {
    container.innerHTML = companyPageHtml(c);
    document.title = `${c.company} — ${SHELL_I18N.siteName}`;
    // 從產品網址（#/tools/apps/<id>）進來的，換成公司頁的網址：關掉視窗後重新載入，才不會又打開
    history.replaceState(
      { ...history.state, ...(openedFromList ? { fromList: true } : {}) },
      "",
      `#/tools/company/${encodeURIComponent(c.id)}`
    );
    openedFromList = false;

    container.querySelector(".back-link").addEventListener("click", (event) => {
      if (!history.state?.fromList || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      history.back();
    });
    const sheet = mountSheet(container, {
      html: (id) => {
        const app = appsOf(c).find((a) => a.id === id);
        return app ? appSheetHtml(c, app) : "";
      },
      opener: (id) => container.querySelector(`[data-app="${CSS.escape(id)}"]`),
      isRefresh: ctx.isRefresh,
      linked: seg === "apps" ? segId : "",
      settled: ctx.settled,
    });
    container.querySelector(".app-tiles")?.addEventListener("click", (event) => {
      const tile = event.target.closest("[data-app]");
      if (tile) sheet.open(tile.dataset.app, tile);
    });
  };

  const company = companies.find((c) =>
    seg === "company" ? c.id === segId : seg === "apps" && appsOf(c).some((a) => a.id === segId)
  );
  if (company) {
    renderCompanyPage(company);
    return;
  }
  openedFromList = false;

  /** 同類比較：一次看一種產品類型，產品由上往下排，數量不限；左右滑或按類型切換。 */
  const compareGroups = APP_TYPES.map((type) => ({
    type,
    items: companies.flatMap((company) =>
      appsOf(company)
        .filter((a) => a.type === type.id && a.compare?.best_for && a.compare?.highlight)
        .map((app) => ({ company, app }))
    ),
  })).filter((group) => group.items.length >= 2);
  const compareStart = () => Math.max(0, compareGroups.findIndex(({ type }) => type.id === compareType));

  const compareTableHtml = ({ type, items }) => {
    const rows = copy.compareRows;
    return `
      <div class="block compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr>${[copy.app, rows.bestFor, rows.highlight, rows.pricing, rows.platforms].map((label) => `<th scope="col">${esc(label)}</th>`).join("")}<th scope="col"><span class="sr-only">${esc(copy.officialSite)}</span></th></tr>
          </thead>
          <tbody>
            ${items
              .map(
                ({ company, app }) => `
            <tr>
              <th scope="row"><span class="compare-app">${logoSvg(appLogoKey(app.id, company.id), app.name)}<span><span class="compare-item-name">${esc(app.name)}</span><span class="compare-item-sub">${withTaiwan(company.company, app)}</span></span></span></th>
              <td>${esc(t(app.compare.best_for, lang))}</td>
              <td>${esc(t(app.compare.highlight, lang))}</td>
              <td>${esc(pricingName(app.pricing, lang))}</td>
              <td>${keepItemsHtml(platformsText(app.platforms, lang))}</td>
              <td>${siteLink(app)}</td>
            </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  };

  const compareListHtml = ({ items }) => {
    const rows = copy.compareRows;
    return `
      <div class="block compare-list">
        ${items
          .map(
            ({ company, app }) => `
        <details class="compare-item" id="compare-${esc(app.id)}">
          <summary data-compare="${esc(app.id)}">
            ${logoSvg(appLogoKey(app.id, company.id), app.name)}
            <span class="compare-item-app">
              <span class="compare-item-name">${esc(app.name)}</span>
              <span class="compare-item-sub">${esc(pricingName(app.pricing, lang))}${taiwanNote(app, lang) ? `<br>${esc(taiwanNote(app, lang))}` : ""}</span>
            </span>
            <span class="compare-item-for"><span class="sr-only">${esc(rows.bestFor)} </span>${phraseHtml(t(app.compare.best_for, lang), lang)}</span>
            ${CHEVRON}
          </summary>
          <dl class="compare-item-body">
            ${[
              [rows.highlight, esc(t(app.compare.highlight, lang))],
              [rows.platforms, keepItemsHtml(platformsText(app.platforms, lang))],
              [rows.company, esc(company.company)],
            ]
              .map(([k, html]) => `<div><dt>${esc(k)}</dt><dd>${html}</dd></div>`)
              .join("")}
          </dl>
          ${siteLink(app)}
        </details>`
          )
          .join("")}
      </div>`;
  };

  const renderCompareHtml = () => {
    if (compareGroups.length === 0) return `<p class="coming-soon">${esc(t(SHELL_I18N.comingSoon, lang))}</p>`;
    const start = compareStart();
    return `
      <div class="type-tabs" role="tablist" data-keep-scroll="types" aria-label="${esc(copy.typeTabsAria)}">
        ${compareGroups.map(({ type }, i) => `<button type="button" role="tab" id="type-tab-${type.id}" aria-selected="${i === start}" aria-controls="type-panel-${type.id}" class="type-tab${i === start ? " active" : ""}">${esc(type[lang])}</button>`).join("")}
      </div>
      <div class="pager">
        ${compareGroups.map((group) => `<div class="pager-page" id="type-panel-${group.type.id}" role="tabpanel" aria-labelledby="type-tab-${group.type.id}">${compareTableHtml(group)}${compareListHtml(group)}</div>`).join("")}
      </div>`;
  };

  const bindCompare = () => {
    const pager = panel.querySelector(".pager");
    if (!pager) return;
    ctx.bindTablist(panel.querySelector(".type-tabs"), ".type-tab");
    mountPager(pager, {
      tabs: [...panel.querySelectorAll(".type-tab")],
      start: compareStart(),
      onShow: (index) => {
        compareType = compareGroups[index].type.id;
        // 網址跟著分頁走：重新整理或分享連結時，看到的是同一種產品
        writeTabHash(`#/tools/compare/${encodeURIComponent(compareType)}`);
      },
    });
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

  panel.addEventListener("click", (event) => {
    const link = event.target.closest(".company-open");
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) openedFromList = true;
  });

  bindCompare();
  ctx.bindTablist(tabs, ".board-tab");
  tabs.addEventListener("click", (event) => {
    const next = event.target.closest(".board-tab")?.dataset.view;
    if (!next || next === view) return;
    view = next;
    // 網址跟著現在的分頁，從公司頁返回才會回到這裡；比較的網址由 bindCompare 補上產品類型
    writeTabHash(view === "compare" ? "#/tools/compare" : "#/tools");
    tabs.querySelectorAll(".board-tab").forEach((btn) => {
      const isActive = btn.dataset.view === view;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    panel.setAttribute("aria-labelledby", `makers-tab-${view}`);
    panel.innerHTML = renderBodyHtml();
    bindCompare();
  });
}
