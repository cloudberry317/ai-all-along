import { mountNewsSheet } from "./news-sheet.js";

const EXPIRED = {
  zh: "這則新聞已不在最新一期。以下是最新的每日精選。",
  en: "That story is no longer in the latest edition. Here are the newest picks.",
};

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t, phraseHtml, spaced, formatCoverDate, catName } = ctx.i18n;
  const esc = ctx.escapeHtml;
  const pageTitle = t(SHELL_I18N.nav.brief, lang);

  const brief = await ctx.fetchData("brief");
  if (ctx.isStale()) return;
  if (!Array.isArray(brief?.items) || brief.items.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const items = brief.items.filter(Boolean).slice(0, 10).map((item) => ({ ...item, date: brief.date }));
  const wanted = ctx.isRefresh ? "" : (ctx.segments?.[0] ?? "").trim().replace(/^news-/, "");
  const target = items.find((item) => item.id === wanted);

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      <span class="page-date">${esc(formatCoverDate(brief.date, lang))}</span>
    </div>
    ${wanted && !target ? `<p class="brief-expired" role="status">${esc(EXPIRED[lang])}</p>` : ""}
    <div class="news-list">
      ${items
        .map(
          (item) => `
        <a class="block news-item" href="#/brief/${encodeURIComponent(item.id)}" data-story="${esc(item.id)}">
          ${ctx.brand.newsThumb(item)}
          <span class="news-item-text">
            <h2 class="news-headline">${phraseHtml(t(item.title, lang), lang)}</h2>
            <span class="news-cat">${esc(catName(item.category, lang))}</span>
            <span class="news-teaser">${esc(spaced(t(item.teaser, lang)))}</span>
          </span>
        </a>`
        )
        .join("")}
    </div>`;

  const sheet = mountNewsSheet(container, ctx, items);
  if (target) sheet.show(target.id);
}
