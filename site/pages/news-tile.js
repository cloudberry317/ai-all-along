/** 一則新聞一塊：圖示和標題，整塊可點。首頁和每日精選共用。 */
export function newsTileHtml(item, ctx, lang, href, external) {
  const { t, phraseHtml } = ctx.i18n;
  const inner = `${ctx.brand.newsIcon(item)}<h3 class="news-headline">${phraseHtml(t(item?.title, lang), lang)}</h3>`;
  if (!href) return `<div class="block tile">${inner}</div>`;
  const target = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a class="block tile" href="${ctx.escapeHtml(href)}"${target}>${inner}</a>`;
}
