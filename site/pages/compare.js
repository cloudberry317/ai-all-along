import { siteLinkHtml, withTaiwanHtml } from "../app-info.js";
import { mountPager } from "../pager.js";

const COMPARE_COPY = {
  zh: {
    typeTabsAria: "產品類型",
    app: "產品",
    officialSite: "官方網站",
    rows: {
      company: "公司",
      pricing: "價格",
      platforms: "支援平台",
      bestFor: "適合對象",
      highlight: "主要特色",
    },
  },
  en: {
    typeTabsAria: "App types",
    app: "App",
    officialSite: "Official site",
    rows: {
      company: "Company",
      pricing: "Pricing",
      platforms: "Platforms",
      bestFor: "Best for",
      highlight: "Highlight",
    },
  },
};

/** 目前看的產品類型。離開這一頁再回來時保留。 */
let currentType = "";

/** 產品比較：一次看一種產品類型，產品由上往下排，數量不限；左右滑或按類型切換。 */
export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, APP_TYPES, t, pricingName, platformsText, taiwanNote, phraseHtml } = ctx.i18n;
  const esc = ctx.escapeHtml;
  const { logoSvg, appLogoKey, CHEVRON } = ctx.brand;
  const copy = COMPARE_COPY[lang];
  const rows = copy.rows;
  const pageTitle = t(SHELL_I18N.nav.compare, lang);

  const tools = await ctx.fetchData("tools");
  if (ctx.isStale()) return;

  /** 「手機 App、電腦版」這種清單只在頓號或逗號後面換行，不拆開名稱。 */
  const keepItemsHtml = (value) =>
    esc(value).replace(/[^、,]+[、,]?/g, (part) => {
      const name = part.trim();
      // 三個詞以上的英文名稱（Built into other apps）做記號，比較表格窄的時候可以換行
      const long = lang === "en" && name.split(" ").length > 2 ? " keep-long" : "";
      return `<span class="keep${long}">${name}</span>${lang === "zh" ? "<wbr>" : " "}`;
    });

  const companies = Array.isArray(tools?.companies) ? tools.companies.filter(Boolean) : [];
  const groups = APP_TYPES.map((type) => ({
    type,
    items: companies.flatMap((company) =>
      (Array.isArray(company.apps) ? company.apps : [])
        .filter((a) => a?.type === type.id && a.compare?.best_for && a.compare?.highlight)
        .map((app) => ({ company, app }))
    ),
  })).filter((group) => group.items.length >= 2);
  if (groups.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  // 網址有指定類型時照做；沒有指定，或只是資料更新而重畫，就留在原本的類型
  if (ctx.segments[0] && !ctx.isRefresh) currentType = ctx.segments[0];
  const start = Math.max(0, groups.findIndex(({ type }) => type.id === currentType));

  const compareTableHtml = ({ type, items }) => {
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
              <th scope="row"><span class="compare-app">${logoSvg(appLogoKey(app.id, company.id), app.name)}<span><span class="compare-item-name">${esc(app.name)}</span><span class="compare-item-sub">${withTaiwanHtml(company.company, app, lang)}</span></span></span></th>
              <td>${esc(t(app.compare.best_for, lang))}</td>
              <td>${esc(t(app.compare.highlight, lang))}</td>
              <td>${esc(pricingName(app.pricing, lang))}</td>
              <td>${keepItemsHtml(platformsText(app.platforms, lang))}</td>
              <td>${siteLinkHtml(app, lang)}</td>
            </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  };

  const compareListHtml = ({ items }) => {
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
          ${siteLinkHtml(app, lang)}
        </details>`
          )
          .join("")}
      </div>`;
  };

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
    </div>
    <div class="board-tabs" role="tablist" data-keep-scroll="types" aria-label="${esc(copy.typeTabsAria)}">
      ${groups.map(({ type }, i) => `<button type="button" role="tab" id="type-tab-${type.id}" aria-selected="${i === start}" aria-controls="type-panel-${type.id}" class="board-tab">${esc(type[lang])}</button>`).join("")}
    </div>
    <div class="pager">
      ${groups.map((group) => `<div class="pager-page" id="type-panel-${group.type.id}" role="tabpanel" aria-labelledby="type-tab-${group.type.id}">${compareTableHtml(group)}${compareListHtml(group)}</div>`).join("")}
    </div>
  `;

  const tabBar = container.querySelector(".board-tabs");
  ctx.bindTablist(tabBar, ".board-tab");
  mountPager(container.querySelector(".pager"), {
    tabs: [...tabBar.querySelectorAll(".board-tab")],
    start,
    onPick: (index) => {
      currentType = groups[index].type.id;
    },
    onShow: () => {
      // 網址跟著分頁走：重新整理或分享連結時，看到的是同一種產品。
      // 已經按了別頁、舊頁面還沒換掉的時候不寫，才不會把換頁取消（#/tools/compare 是舊網址）
      if (/^#\/(tools\/)?compare(\/|$)/.test(window.location.hash)) {
        history.replaceState(history.state, "", `#/compare/${encodeURIComponent(currentType)}`);
      }
    },
  });
}
