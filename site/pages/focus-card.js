/** 本週焦點的一塊（首頁和每日精選共用）：公司顏色、圖示和標題，整塊可點。 */
export function focusCardHtml(item, ctx, lang, href, external) {
  const { t, phraseHtml } = ctx.i18n;
  const { coverArt, coverStyle } = ctx.brand;
  const esc = ctx.escapeHtml;
  const inner = `${coverArt(item)}<h3 class="news-headline">${phraseHtml(t(item?.title, lang), lang)}</h3>`;
  if (!href) return `<div class="mini-cover" style="${coverStyle(item)}">${inner}</div>`;
  const target = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a class="mini-cover" style="${coverStyle(item)}" href="${esc(href)}"${target}>${inner}</a>`;
}
