/** 本週焦點的一張小封面（首頁和每日精選共用）：上方色塊、下方標題和來源。 */
export function focusCardHtml(item, ctx, lang) {
  const { t, phraseHtml, catName, sourceName } = ctx.i18n;
  const { coverArt, coverStyle } = ctx.brand;
  const esc = ctx.escapeHtml;
  return `
    <span class="mini-art" style="${coverStyle(item)}">${coverArt(item)}</span>
    <h3 class="news-headline">${phraseHtml(t(item?.title, lang), lang)}</h3>
    <span class="news-meta"><span class="cat-label">${esc(catName(item?.category, lang))}</span>${esc(sourceName(item?.source))}</span>`;
}
