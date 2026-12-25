// 右上角的斜箭頭：會離開本站、開啟原文
const EXTERNAL_ICON =
  '<svg class="tile-external" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 16L17 7M9 7h8v8"/></svg>';
const EXTERNAL_LABEL = { zh: "（開啟原文網站）", en: " (opens the original site)" };

/** 一則新聞一塊：圖示和標題，整塊可點。首頁和每日精選共用。 */
export function newsTileHtml(item, ctx, lang, href, external) {
  const { t, phraseHtml } = ctx.i18n;
  const inner = `${ctx.brand.newsIcon(item)}<h3 class="news-headline">${phraseHtml(t(item?.title, lang), lang)}</h3>`;
  if (!href) return `<div class="block tile">${inner}</div>`;
  const target = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a class="block tile" href="${ctx.escapeHtml(href)}"${target}>${inner}${external ? `${EXTERNAL_ICON}<span class="sr-only">${EXTERNAL_LABEL[lang]}</span>` : ""}</a>`;
}
