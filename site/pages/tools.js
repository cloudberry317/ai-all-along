import { siteLinkHtml, withTaiwanHtml } from "../app-info.js";
import { mountSheet, sheetHeadHtml } from "../sheet.js";

const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];

const TOOLS_COPY = {
  zh: {
    newMark: "新",
    recentUpdates: "最近更新",
    seeAll: "的產品與全部模型",
    seeProducts: "的產品介紹",
    others: "其他產品",
    models: "模型",
    modelKinds: { language: "語言", image: "圖像", video: "影片" },
    previousModels: "前一代模型：",
    listSeparator: "、",
    pricing: "價格",
    platforms: "支援平台",
  },
  en: {
    newMark: "New",
    recentUpdates: "Recent updates",
    seeAll: "apps and all models",
    seeProducts: "details",
    others: "More products",
    models: "Models",
    modelKinds: { language: "Language", image: "Image", video: "Video" },
    previousModels: "Previous models: ",
    listSeparator: ", ",
    pricing: "Pricing",
    platforms: "Platforms",
  },
};

/** 剛才是不是從公司列表點進公司頁：是的話，「返回」就回到列表原本看到的地方。 */
let openedFromList = false;

/** 公司區塊放幾個語言模型；其他的和圖像、影片模型點開看（2026-12-25 擁有者決定）。 */
const MODELS_SHOWN = 3;
const MODEL_KINDS = ["language", "image", "video"];

const MAIN_BOARD = BOARD_ORDER[0];

/** 產品圖示一行放得下的數量，超過就左右滑。 */
const ICONS_IN_ROW = 4;

/** 產品少的公司合成的「其他產品」用的 id，真的公司不能用這個名稱。 */
const OTHERS_ID = "products";

/** 每一行產品圖示滑到哪裡（公司 id → 位置）：更新資料或返回列表時留在原處。 */
const rowPositions = new Map();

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

/** 可以左右滑的產品圖示：兩端淡出、箭頭捲動、記住滑到哪裡。 */
function mountAppRow(row) {
  const list = row.querySelector(".app-icons");
  const { company } = row.dataset;
  list.scrollLeft = rowPositions.get(company) ?? 0;
  const update = () => {
    if (list.isConnected) rowPositions.set(company, list.scrollLeft);
    row.classList.toggle("more-left", list.scrollLeft > 4);
    row.classList.toggle("more-right", list.scrollLeft < list.scrollWidth - list.clientWidth - 4);
  };
  list.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(list);
  row.addEventListener("click", (event) => {
    const arrow = event.target.closest(".row-arrow");
    if (!arrow) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    list.scrollBy({ left: Number(arrow.dataset.dir) * list.clientWidth * 0.7, behavior });
  });
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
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
  const pageTitle = t(SHELL_I18N.nav.tools, lang);

  const tools = await ctx.fetchData("tools");
  if (ctx.isStale()) return;

  const companies = Array.isArray(tools?.companies) ? tools.companies.filter(Boolean) : [];
  if (companies.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const [seg = "", segId = ""] = (ctx.segments ?? []).map((part) => String(part).trim());

  /** 一個模型：名稱和一行定位。 */
  const modelHtml = (m) => {
    const position = t(m?.positioning, lang);
    return `
      <li class="model-row">
        <span class="model-name">${esc(m?.name)}</span>
        ${position ? `<span class="model-position">${phraseHtml(position, lang)}</span>` : ""}
      </li>`;
  };

  /** 公司頁的全部現行模型，依種類分組；只有語言模型的公司不加小標題。 */
  const modelGroupsHtml = (models) => {
    const groups = MODEL_KINDS.map((kind) => [kind, currentModels(models, kind)]).filter(([, list]) => list.length);
    const listHtml = (list) => `<ul class="model-list">${list.map(modelHtml).join("")}</ul>`;
    if (groups.every(([kind]) => kind === "language")) return groups.map(([, list]) => listHtml(list)).join("");
    return `<div class="model-groups">${groups
      .map(([kind, list]) => `<div class="model-group"><h3 class="model-kind">${esc(copy.modelKinds[kind])}</h3>${listHtml(list)}</div>`)
      .join("")}</div>`;
  };

  const appsOf = (c) => (Array.isArray(c.apps) ? c.apps.filter(Boolean) : []);
  const newMark = (a) => (a.is_new === true ? `<span class="new-mark">${esc(copy.newMark)}</span>` : "");

  /** 產品圖示：圖示、名稱、台灣未開放和「新」。 */
  const appIconHtml = (c, a) =>
    `${logoSvg(appLogoKey(a.id, a.owner ?? c.id), a.name)}<span>${esc(a.name)}${taiwanNote(a, lang) ? `<small class="tw-note">${esc(taiwanNote(a, lang))}</small>` : ""}</span>${newMark(a)}`;

  const companyHref = (c) => `#/tools/company/${encodeURIComponent(c.id)}`;

  /**
   * 產品圖示排一行，點了和點整塊一樣，打開公司頁。超過 4 個時可以左右滑，用滑鼠的裝置多兩個箭頭按鈕；
   * 這時圖示要接得到手勢，整塊的連結蓋不到，所以每個圖示各放一個同樣的連結。
   */
  const appRowHtml = (c) => {
    const apps = appsOf(c);
    const scrolls = apps.length > ICONS_IN_ROW;
    const link = scrolls ? `<a class="icon-link" href="${companyHref(c)}" tabindex="-1" aria-hidden="true"></a>` : "";
    const icons = apps
      .map(
        (a, i) => `
              <li class="app-icon" data-morph="apps:${esc(a.id)}${i ? "" : ` company:${esc(c.id)}`}">${appIconHtml(c, a)}${link}</li>`
      )
      .join("");
    if (!scrolls) return icons ? `<ul class="app-icons">${icons}</ul>` : "";
    const arrow = (dir) => `<button type="button" class="row-arrow" data-dir="${dir}" aria-hidden="true" tabindex="-1">${CHEVRON}</button>`;
    return `<div class="app-row" data-company="${esc(c.id)}"><ul class="app-icons" tabindex="-1">${icons}</ul>${arrow(-1)}${arrow(1)}</div>`;
  };

  /** 一家公司一塊：公司名、產品圖示、主要的語言模型。點哪裡都是打開公司頁。 */
  const companyBlockHtml = (c) => {
    const models = currentModels(c.models ?? [], "language").slice(0, MODELS_SHOWN).map(modelHtml).join("");
    return `
          <section class="block company-block">
            <h2 class="company-title"><a class="company-open" href="${companyHref(c)}">${esc(c.company)}<span class="sr-only"> ${esc(c.id === OTHERS_ID ? copy.seeProducts : copy.seeAll)}</span></a></h2>
            ${appRowHtml(c)}
            ${models ? `<ul class="model-list">${models}</ul>` : ""}
          </section>`;
  };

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
      price && `<div class="fact-price"><dt>${esc(copy.pricing)}</dt><dd>${esc(price)}</dd></div>`,
      platforms.length && `<div><dt class="sr-only">${esc(copy.platforms)}</dt><dd><ul class="fact-platforms">${platforms.map(platformHtml).join("")}</ul></dd></div>`,
    ].filter(Boolean).join("");
    return `
      ${sheetHeadHtml(logoSvg(appLogoKey(a.id, a.owner ?? c.id), a.name), `${esc(a.name)}${a.is_new === true ? ` ${newMark(a)}` : ""}`, withTaiwanHtml(appTypeName(a.type, lang), a, lang), lang)}
      <p class="sheet-desc">${esc(spaced(t(a.blurb, lang)))}</p>
      ${factsHtml ? `<dl class="sheet-facts">${factsHtml}</dl>` : ""}
      ${updates.length ? `<h3 class="block-title">${esc(copy.recentUpdates)}</h3><ul class="sheet-updates">${updates.map(updateHtml).join("")}</ul>` : ""}
      ${siteLinkHtml(a, lang, "pill-link")}`;
  };

  /** 公司頁：代表色的大色塊、產品一個一塊（點開是細節視窗）、全部的現行模型；前一代只用小灰字列名稱。 */
  const companyPageHtml = (c) => {
    const apps = appsOf(c);
    const models = c.models ?? [];
    const currentHtml = modelGroupsHtml(models);
    const previous = models.filter((m) => m.previous === true).map((m) => m.name);
    const cover = ctx.brand.companyCover(c.id);
    const appsHtml = apps
      .map(
        (a) => `
        <li><button type="button" class="block app-tile" data-app="${esc(a.id)}" data-morph="apps:${esc(a.id)}" aria-haspopup="dialog">${logoSvg(appLogoKey(a.id, a.owner ?? c.id), a.name, { flushLeft: true })}<span class="app-tile-text"><span class="app-tile-name">${esc(a.name)}</span><span class="app-tile-type">${esc(appTypeName(a.type, lang))}${taiwanNote(a, lang) ? `<br>${esc(taiwanNote(a, lang))}` : ""}</span></span>${newMark(a)}</button></li>`
      )
      .join("");
    return `
    <div class="company-page">
      <a class="back-link" href="#/tools">${CHEVRON}${esc(pageTitle)}</a>
      <div class="company-cover" data-morph="company:${esc(c.id)}" style="${cover.style}"><h1>${esc(c.company)}</h1>${cover.art}</div>
      ${apps.length ? `<ul class="app-tiles" data-count="${apps.length}">${appsHtml}</ul>` : ""}
      ${
        currentHtml || previous.length
          ? `<section class="block company-models">
        <h2 class="block-title">${esc(copy.models)}</h2>
        ${currentHtml}
        ${previous.length ? `<p class="model-previous">${esc(copy.previousModels)}${previous.map((name) => `<span>${esc(name)}</span>`).join(copy.listSeparator)}</p>` : ""}
      </section>`
          : ""
      }
    </div>`;
  };

  /** 公司頁的產品視窗，點產品方塊打開。 */
  const mountAppSheet = (c, linked) => {
    const sheet = mountSheet(container, {
      html: (id) => {
        const app = appsOf(c).find((a) => a.id === id);
        return app ? appSheetHtml(c, app) : "";
      },
      opener: (id) => container.querySelector(`[data-app="${CSS.escape(id)}"]`),
      isRefresh: ctx.isRefresh,
      linked,
      settled: ctx.settled,
    });
    container.querySelector(".app-tiles")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-app]");
      if (button) sheet.open(button.dataset.app, button);
    });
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
    mountAppSheet(c, seg === "apps" ? segId : "");
  };

  // 產品少的公司合成一塊「其他產品」，點進去的頁面和公司頁一樣（大色塊用新聞類別「產品」的配色）
  const grouped = companies.filter((c) => c.grouped === true);
  const others = grouped.flatMap((c) => appsOf(c).map((a) => ({ ...a, owner: c.id })));
  const blocks = companies.filter((c) => c.grouped !== true);
  if (others.length) blocks.push({ id: OTHERS_ID, company: copy.others, apps: others });

  // 合進「其他產品」的公司，以前的網址也打開這一頁
  const companyId = grouped.some((c) => c.id === segId) ? OTHERS_ID : segId;
  const company = blocks.find((c) =>
    seg === "company" ? c.id === companyId : seg === "apps" && appsOf(c).some((a) => a.id === segId)
  );
  if (company) {
    renderCompanyPage(company);
    return;
  }
  openedFromList = false;
  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
    </div>
    <div class="company-blocks">${blocks.map(companyBlockHtml).join("")}</div>
  `;

  container.querySelector(".company-blocks").addEventListener("click", (event) => {
    const link = event.target.closest(".company-open, .icon-link");
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) openedFromList = true;
  });
  container.querySelectorAll(".app-row").forEach(mountAppRow);
}
