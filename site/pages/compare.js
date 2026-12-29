import { appSheetHtml } from "../app-sheet.js";
import { mountPager } from "../pager.js";
import { mountSheet } from "../sheet.js";

const COMPARE_COPY = {
  zh: {
    typeTabsAria: "產品類型",
    app: "產品",
    rows: {
      pricing: "價格",
      bestFor: "適合",
      highlight: "特色",
    },
  },
  en: {
    typeTabsAria: "App types",
    app: "App",
    rows: {
      pricing: "Pricing",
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
  const { SHELL_I18N, APP_TYPES, t, pricingName, taiwanNote, phraseHtml, sortByName } = ctx.i18n;
  const esc = ctx.escapeHtml;
  const { logoSvg, appLogoKey } = ctx.brand;
  const copy = COMPARE_COPY[lang];
  const rows = copy.rows;
  const pageTitle = t(SHELL_I18N.nav.compare, lang);

  const tools = await ctx.fetchData("tools");
  if (ctx.isStale()) return;

  const companies = Array.isArray(tools?.companies) ? tools.companies.filter(Boolean) : [];
  const groups = APP_TYPES.map((type) => ({
    type,
    items: sortByName(
      companies.flatMap((company) =>
        (Array.isArray(company.apps) ? company.apps : [])
          .filter((a) => a?.type === type.id && a.compare?.best_for && a.compare?.highlight)
          .map((app) => ({ company, app }))
      ),
      ({ app }) => app.name
    ),
  })).filter((group) => group.items.length >= 2);
  if (groups.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  // 網址有指定類型時照做；沒有指定，或只是資料更新而重畫，就留在原本的類型
  if (ctx.segments[0] && !ctx.isRefresh) currentType = ctx.segments[0];
  const start = Math.max(0, groups.findIndex(({ type }) => type.id === currentType));

  /** 一個產品一列，整列點了打開產品視窗。電腦排成對齊的欄位，手機把特色和適合疊在名稱下面。 */
  const compareListHtml = ({ items }) => `
      <div class="block cmp">
        <div class="cmp-head" aria-hidden="true"><span></span><span>${esc(copy.app)}</span><span>${esc(rows.pricing)}</span><span>${esc(rows.highlight)}</span><span>${esc(rows.bestFor)}</span></div>
        ${items
          .map(({ company, app }) => {
            const taiwan = taiwanNote(app, lang);
            return `
        <button type="button" class="cmp-row" data-app="${esc(app.id)}" aria-haspopup="dialog">
          ${logoSvg(appLogoKey(app.id, company.id), app.name)}
          <span class="cmp-name">${esc(app.name)}</span>
          <span class="cmp-price">${esc(pricingName(app.pricing, lang))}${taiwan ? `<b class="cmp-tw">${esc(taiwan)}</b>` : ""}</span>
          <span class="cmp-fact"><span class="cmp-label">${esc(rows.highlight)}</span><span>${phraseHtml(t(app.compare.highlight, lang), lang)}</span></span>
          <span class="cmp-fact"><span class="cmp-label">${esc(rows.bestFor)}</span><span>${phraseHtml(t(app.compare.best_for, lang), lang)}</span></span>
        </button>`;
          })
          .join("")}
      </div>`;

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
    </div>
    <div class="board-tabs" role="tablist" data-keep-scroll="types" aria-label="${esc(copy.typeTabsAria)}">
      ${groups.map(({ type }, i) => `<button type="button" role="tab" id="type-tab-${type.id}" aria-selected="${i === start}" aria-controls="type-panel-${type.id}" class="board-tab">${esc(type[lang])}</button>`).join("")}
    </div>
    <div class="pager">
      ${groups.map((group) => `<div class="pager-page" id="type-panel-${group.type.id}" role="tabpanel" aria-labelledby="type-tab-${group.type.id}">${compareListHtml(group)}</div>`).join("")}
    </div>
  `;

  const found = new Map(groups.flatMap(({ items }) => items).map((item) => [item.app.id, item]));
  const sheet = mountSheet(container, {
    html: (id) => {
      const item = found.get(id);
      return item ? appSheetHtml(ctx, item.app, { companyId: item.company.id, sub: item.company.company }) : "";
    },
    opener: (id) => container.querySelector(`.cmp-row[data-app="${CSS.escape(id)}"]`),
    isRefresh: ctx.isRefresh,
  });
  container.querySelector(".pager").addEventListener("click", (event) => {
    const row = event.target.closest(".cmp-row");
    if (row) sheet.open(row.dataset.app, row);
  });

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
