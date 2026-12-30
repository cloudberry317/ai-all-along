import { appCompanyText, appSheetHtml } from "../app-sheet.js";
import { mountNewsSheet } from "./news-sheet.js";

const HOME_COPY = {
  zh: {
    allPicks: (n) => `全部 ${n} 則`,
    updates: "最近產品更新",
    watch: "本週提醒",
    until: (date) => `${date} 前`,
    highlights: "本週焦點",
  },
  en: {
    allPicks: (n) => `All ${n} picks`,
    updates: "Product updates",
    watch: "This week's reminders",
    until: (date) => `By ${date}`,
    highlights: "Highlights",
  },
};

const MORE_PICKS = 3;
const UPDATE_ITEMS = 3;
const UPDATE_DAYS = 14; // 產品每 3 天檢查一次，只看 7 天常常會空著
/** 產品視窗的 key 加上這個開頭，才不會和新聞的 id 混在一起。 */
const APP_KEY = "app:";
const WATCH_ITEMS = 2;
const FOCUS_ITEMS = 5;

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t, phraseHtml, formatCoverDate, formatShortDate, catName } = ctx.i18n;
  const { coverArt, coverStyle, logoSvg, appLogoKey } = ctx.brand;
  const esc = ctx.escapeHtml;
  const title = (value) => phraseHtml(t(value, lang), lang);
  const copy = HOME_COPY[lang];

  const [brief, highlights, tools, notices] = await Promise.all(
    ["brief", "highlights", "tools", "notices"].map((kind) => ctx.fetchData(kind))
  );
  if (ctx.isStale()) return;

  const list = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);
  const picks = list(brief?.items);
  const pickIds = new Set(picks.map((item) => item.id));
  // 上面已經放了頭條和接著的幾則，本週焦點不重複放；有標日期，所以新的排前面
  const shownIds = new Set(picks.slice(0, 1 + MORE_PICKS).map((item) => item.id));
  // 有期限的先放，剩下的位置放詐騙、資安提醒；上面已經有的新聞不重複放
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // 台灣日期
  const watch = [
    ...list(notices?.notices).filter((n) => n.from <= today && today <= n.until),
    ...list(highlights?.alerts).filter((item) => !shownIds.has(item.id)),
  ].slice(0, WATCH_ITEMS);
  const watchIds = new Set(watch.map((item) => item.id));
  // 沒排進「本週提醒」的提醒，不要就這樣消失，放回本週焦點
  const focus = [...list(highlights?.items), ...list(highlights?.alerts)]
    .filter((item) => !shownIds.has(item.id) && !watchIds.has(item.id))
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")))
    .slice(0, FOCUS_ITEMS);
  // 每個產品只放最新一則；程式開發的產品給工程師用，留在公司頁看。同一天的照公司順序
  const since = new Date(Date.now() + 8 * 3600e3 - UPDATE_DAYS * 86400e3).toISOString().slice(0, 10);
  const apps = list(tools?.companies).flatMap((company) => list(company.apps).map((app) => ({ company, app })));
  const updates = apps
    .map(({ company, app }) => ({ company, app, update: list(app.updates)[0] }))
    .filter(({ app, update }) => app.type !== "coding" && t(update?.title, lang) && update.date >= since)
    .sort((a, b) => b.update.date.localeCompare(a.update.date))
    .slice(0, UPDATE_ITEMS);

  if (picks.length + watch.length + focus.length + updates.length === 0) {
    ctx.renderComingSoon(container, t(SHELL_I18N.nav.home, lang));
    return;
  }

  const lead = picks[0];
  const coverHtml = lead
    ? `
      <a class="block cover" data-story="${esc(lead.id)}" aria-haspopup="dialog" style="${coverStyle(lead)}" href="#/brief/${encodeURIComponent(lead.id || "")}">
        ${coverArt(lead)}
        <h1 class="cover-title">${title(lead.title)}</h1>
        <span class="cover-source">${esc(catName(lead.category, lang))}</span>
      </a>`
    : ctx.loadFailed("brief")
      ? `<p class="coming-soon">${esc(t(SHELL_I18N.loadFailed, lang))}</p>`
      : "";

  /** 一塊新聞清單，一列一則：圖示、標題，本週提醒和本週焦點多一個日期（手機在標題下面，其他在右邊）。 */
  const newsRowsHtml = (items, { heading = "", withDate = false, className = "" } = {}) => `
      <section class="block home-list ${className}">
        ${heading ? `<h2 class="block-title">${esc(heading)}</h2>` : ""}
        ${items
          .map(
            (item) => `
              <a class="home-row" href="${item.until ? esc(ctx.i18n.sanitizeHttpUrl(item.url) || "#/") : `#/brief/${encodeURIComponent(item.id || "")}`}" data-story="${esc(item.id)}" aria-haspopup="dialog">
                ${ctx.brand.newsIcon(item)}
                <span class="home-row-title">${title(item.title)}</span>
                ${withDate ? `<time class="home-row-date" datetime="${esc(item.until || item.date)}">${esc(item.until ? copy.until(formatShortDate(item.until, lang)) : formatShortDate(item.date, lang))}</time>` : ""}
              </a>`
          )
          .join("")}
      </section>`;

  const others = picks.slice(1, 1 + MORE_PICKS);
  const othersHtml = others.length ? newsRowsHtml(others) : "";

  /** 產品更新：標題下面一行小字是產品名稱和日期，點了打開產品視窗。 */
  const updatesHtml = updates.length
    ? `
      <section class="block home-list home-updates">
        <h2 class="block-title">${esc(copy.updates)}</h2>
        ${updates
          .map(
            ({ app, company, update }) => `
              <button type="button" class="home-row" data-story="${esc(APP_KEY + app.id)}" aria-haspopup="dialog">
                ${logoSvg(appLogoKey(app.id, company.id), app.name)}
                <span class="home-row-title">${title(update.title)}</span>
                <span class="home-row-date">${esc(app.name)} · <time datetime="${esc(update.date)}">${esc(formatShortDate(update.date, lang))}</time></span>
              </button>`
          )
          .join("")}
      </section>`
    : "";

  const watchHtml = watch.length ? newsRowsHtml(watch, { heading: copy.watch, withDate: true, className: "home-watch" }) : "";

  const focusHtml = focus.length ? newsRowsHtml(focus, { heading: copy.highlights, withDate: true }) : "";

  const dateText = formatCoverDate(brief?.date, lang);
  container.innerHTML = `
    <div class="home-date">
      ${lead ? "" : `<h1 class="sr-only">${esc(t(SHELL_I18N.nav.home, lang))}</h1>`}
      <span>${esc(dateText)}</span>
      ${picks.length > 1 + MORE_PICKS ? `<a class="sec-action" href="#/brief">${esc(copy.allPicks(picks.length))}</a>` : ""}
    </div>
    <div class="home-grid">
      ${coverHtml || othersHtml ? `<div class="home-news">${coverHtml}${othersHtml}</div>` : ""}
      ${updatesHtml}
      ${watchHtml}
      ${focusHtml}
    </div>
  `;

  // 「下一則」的順序：今天的看完，接著是本週提醒，再來是前幾天的本週焦點
  const stories = [
    ...picks.map((item) => ({ ...item, date: brief.date })),
    ...[...watch, ...focus].filter((item) => !pickIds.has(item.id)),
  ];
  mountNewsSheet(container, ctx, stories, {
    otherHtml: (key) => {
      const found = key.startsWith(APP_KEY) && apps.find(({ app }) => APP_KEY + app.id === key);
      return found ? appSheetHtml(ctx, found.app, { companyId: found.company.id, sub: appCompanyText(found.app, found.company, lang) }) : "";
    },
  });
}
