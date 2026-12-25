import { sheetHeadHtml } from "./news-tile.js";

const COPY = {
  zh: { original: (source) => `閱讀原文（${source}）`, next: "下一則", close: "關閉" },
  en: { original: (source) => `Read the original (${source})`, next: "Next", close: "Close" },
};

/** 新聞的小視窗：全站的新聞點下去都開這一個，說明和原文連結都在裡面。 */
export function mountNewsSheet(container, ctx, stories) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { t, spaced, sanitizeHttpUrl, sourceName, catName, formatMonthDay } = ctx.i18n;
  const esc = ctx.escapeHtml;
  const copy = COPY[lang];
  const sheet = document.createElement("dialog");
  sheet.className = "sheet news-sheet";
  sheet.setAttribute("aria-labelledby", "news-sheet-title");
  container.append(sheet);

  const show = (index) => {
    const item = stories[index];
    if (!item) return;
    const url = sanitizeHttpUrl(item.url);
    const meta = [catName(item.category, lang), formatMonthDay(item.date, lang)].filter(Boolean);
    sheet.innerHTML = `
      ${sheetHeadHtml(item, ctx, lang, meta, copy.close)}
      <p class="sheet-desc">${esc(spaced(t(item.summary, lang) || t(item.teaser, lang)))}</p>
      <div class="news-sheet-actions">
        ${url ? `<a class="pill-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(copy.original(sourceName(item.source)))}</a>` : ""}
        ${stories[index + 1] ? `<button type="button" class="pill-quiet" data-next="${index + 1}">${esc(copy.next)}</button>` : ""}
      </div>`;
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  };

  container.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-story]");
    if (opener) {
      event.preventDefault();
      show(stories.findIndex((item) => item.id === opener.dataset.story));
    }
  });
  sheet.addEventListener("click", (event) => {
    const next = event.target.closest("[data-next]");
    if (next) show(Number(next.dataset.next));
    else if (event.target === sheet || event.target.closest("[data-close-sheet]")) sheet.close();
  });
  return { show: (id) => show(stories.findIndex((item) => item.id === id)) };
}
