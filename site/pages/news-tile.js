/** 一則新聞一塊：圖示和標題。點下去開小視窗；另開分頁時到每日精選或原文。 */
export function newsTileHtml(item, ctx, lang, href, dateText = "") {
  const { t, phraseHtml } = ctx.i18n;
  const esc = ctx.escapeHtml;
  return `<a class="block tile" href="${esc(href)}" data-story="${esc(item.id)}">${ctx.brand.newsIcon(item)}${dateText ? `<span class="tile-date">${esc(dateText)}</span>` : ""}<h3 class="news-headline">${phraseHtml(t(item?.title, lang), lang)}</h3></a>`;
}

export function sheetHeadHtml(item, ctx, lang, meta, closeLabel) {
  const { t, phraseHtml } = ctx.i18n;
  const esc = ctx.escapeHtml;
  return `
      <div class="sheet-head">
        ${ctx.brand.newsIcon(item)}
        <div>
          <h2 class="sheet-title" id="news-sheet-title">${phraseHtml(t(item.title, lang), lang)}</h2>
          <p class="sheet-company news-meta">${meta.map((m) => `<span>${esc(m)}</span>`).join("")}</p>
        </div>
        <button type="button" class="sheet-close" data-close-sheet aria-label="${esc(closeLabel)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`;
}
