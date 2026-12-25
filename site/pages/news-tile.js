/** 一則新聞一塊：圖示和標題，點下去開細節視窗（見 news-sheet.js）。href 給另開分頁的人用。 */
export function newsTileHtml(item, ctx, lang, href, dateText = "") {
  const { t, phraseHtml } = ctx.i18n;
  const esc = ctx.escapeHtml;
  return `<a class="block tile" href="${esc(href)}" data-story="${esc(item.id)}" aria-haspopup="dialog">${ctx.brand.newsIcon(item)}${dateText ? `<span class="tile-date">${esc(dateText)}</span>` : ""}<h3 class="news-headline">${phraseHtml(t(item?.title, lang), lang)}</h3></a>`;
}
