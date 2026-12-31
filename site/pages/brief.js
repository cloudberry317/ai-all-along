import { mountNewsSheet } from "./news-sheet.js";

const EXPIRED = {
  zh: "找不到這則新聞。以下是最新的每日精選。",
  en: "Couldn't find that story. Here are the newest picks.",
};

const UNREACHABLE = {
  zh: "這則新聞暫時讀不到，請稍後再打開連結。以下是最新的每日精選。",
  en: "Couldn't load that story. Try the link again later. Here are the newest picks.",
};

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t, phraseHtml, formatMonthDay, formatWeekday, catName } = ctx.i18n;
  const esc = ctx.escapeHtml;
  const pageTitle = t(SHELL_I18N.nav.brief, lang);

  const brief = await ctx.fetchData("brief");
  if (ctx.isStale()) return;
  if (!Array.isArray(brief?.items) || brief.items.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const items = brief.items.filter(Boolean).slice(0, 10).map((item) => ({ ...item, date: brief.date }));
  // 從分享的連結打開某一則
  const wanted = (ctx.segments?.[0] ?? "").trim().replace(/^news-/, "");
  const stories = [...items];
  let unreachable = false; // 連不上，不是真的沒有這則
  if (wanted && !items.some((item) => item.id === wanted)) {
    // 本週焦點和「本週提醒」的新聞可能是前幾天的：不列在清單裡，但連結要打得開，「下一則」接今天的
    const highlights = await ctx.fetchData("highlights");
    if (ctx.isStale()) return;
    const story = [highlights?.items, highlights?.alerts].flatMap((rows) => (Array.isArray(rows) ? rows : [])).find((item) => item?.id === wanted);
    if (story) stories.unshift(story);
    else {
      // 分享出去的舊連結：id 裡有那一天的日期，去讀那一天的每日精選
      const date = wanted.match(/-(\d{4}-\d{2}-\d{2})-\d+$/)?.[1];
      const past = date ? await ctx.fetchBriefOf(date) : null;
      if (ctx.isStale()) return;
      const old = (Array.isArray(past?.payload?.items) ? past.payload.items : []).find((item) => item?.id === wanted);
      if (old) stories.unshift({ ...old, date: past.payload.date });
      unreachable = Boolean(past?.offline);
    }
  }
  const expired = wanted && !ctx.isRefresh && !ctx.loadFailed("highlights") && !stories.some((item) => item.id === wanted);

  container.innerHTML = `
    <h1 class="brief-date"><span class="sr-only">${esc(pageTitle)} </span>${esc(formatMonthDay(brief.date, lang))} <span class="brief-weekday">${esc(formatWeekday(brief.date, lang))}</span></h1>
    ${expired ? `<p class="brief-expired" role="status">${esc((unreachable ? UNREACHABLE : EXPIRED)[lang])}</p>` : ""}
    <div class="news-list">
      ${items
        .map(
          (item) => `
        <a class="block news-item" href="#/brief/${encodeURIComponent(item.id)}" data-story="${esc(item.id)}" aria-haspopup="dialog">
          ${ctx.brand.newsThumb(item)}
          <span class="news-item-text">
            <h2 class="news-headline">${phraseHtml(t(item.title, lang), lang)}</h2>
            <span class="news-cat">${esc(catName(item.category, lang))}</span>
          </span>
        </a>`
        )
        .join("")}
    </div>`;

  // 重畫時不再理會網址，看到一半的視窗才不會被換掉
  mountNewsSheet(container, ctx, stories, { linked: ctx.isRefresh ? "" : wanted, listHash: "#/brief" });
}
