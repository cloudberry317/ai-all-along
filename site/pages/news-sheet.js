import { mountSheet, sheetHeadHtml } from "../sheet.js";

const COPY = {
  zh: { original: (source) => `閱讀原文（${source}）`, next: "下一則", share: "分享", copied: "已複製連結", copyFailed: "無法複製", until: (date) => `期限 ${date}`, official: (source) => `官方說明（${source}）` },
  en: { original: (source) => `Read the original (${source})`, next: "Next", share: "Share", copied: "Link copied", copyFailed: "Couldn't copy", until: (date) => `Deadline ${date}`, official: (source) => `Official page (${source})` },
};

const SHARE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.7l7.4-4.3M8.3 13.3l7.4 4.3"/></svg>';

/** 這則新聞在本站的連結。提醒（有期限的）沒有自己的頁面，不給分享。 */
function storyUrl(id) {
  return new URL(`#/brief/${encodeURIComponent(id)}`, window.location.href.split("#")[0]).href;
}

let shareTimer = 0;

/** 手機打開系統的分享選單；沒有這個功能的瀏覽器（多半是電腦）改成複製連結，按鈕上寫結果。 */
async function shareStory(button, title, url, copy) {
  if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (error) {
      // 自己關掉分享選單，或選單還開著又按了一次
      if (error?.name === "AbortError" || error?.name === "InvalidStateError") return;
    }
  }
  let result = copy.copied;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    result = copy.copyFailed;
  }
  const label = button.querySelector(".share-label");
  label.textContent = result;
  button.classList.add("is-done"); // 手機平常只有圖示，結果要看得到字
  window.clearTimeout(shareTimer);
  shareTimer = window.setTimeout(() => {
    label.textContent = copy.share;
    button.classList.remove("is-done");
  }, 2000);
}

/**
 * 新聞的細節視窗：全站的新聞點下去都開這一個，有說明、原文連結和下一則。
 * stories 照「下一則」的順序排；linked 是從連結直接打開的那一則。
 * 頁面上要打開的地方加 data-story="<id>"。
 * otherHtml(key)：不是新聞的內容（首頁的產品更新），同一頁才不用放兩個視窗。
 */
export function mountNewsSheet(container, ctx, stories, { linked = "", listHash = "", otherHtml } = {}) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { t, spaced, phraseHtml, sanitizeHttpUrl, sourceName, catName, formatMonthDay } = ctx.i18n;
  const esc = ctx.escapeHtml;
  const copy = COPY[lang];
  const openers = [...container.querySelectorAll("[data-story]")];

  const html = (id) => {
    const index = stories.findIndex((item) => item.id === id);
    if (index < 0) return otherHtml?.(id) ?? "";
    const item = stories[index];
    const url = sanitizeHttpUrl(item.url);
    const next = stories[index + 1];
    const meta = item.until
      ? [copy.until(formatMonthDay(item.until, lang))]
      : [catName(item.category, lang), formatMonthDay(item.date, lang)].filter(Boolean);
    // 舊的本週焦點沒有摘要，改放亮點句
    const text = t(item.summary, lang) || t(item.teaser, lang);
    return `
      ${sheetHeadHtml(ctx.brand.newsIcon(item), phraseHtml(t(item.title, lang), lang), meta.map((m) => `<span>${esc(m)}</span>`).join(""), lang)}
      <p class="sheet-desc">${esc(spaced(text))}</p>
      <div class="news-sheet-actions">
        ${url ? `<a class="pill-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(item.until ? copy.official(item.source) : copy.original(sourceName(item.source)))}</a>` : ""}
        <div class="news-sheet-more">
          ${item.until ? "" : `<button type="button" class="pill-quiet share-btn" data-share="${esc(item.id)}">${SHARE_ICON}<span class="share-label" role="status">${esc(copy.share)}</span></button>`}
          ${next ? `<button type="button" class="pill-quiet" data-next="${esc(next.id)}">${esc(copy.next)}</button>` : ""}
        </div>
      </div>`;
  };

  const sheet = mountSheet(container, {
    html,
    opener: (id) => openers.find((el) => el.dataset.story === id),
    isRefresh: ctx.isRefresh,
    linked,
    listHash,
    settled: ctx.settled,
    // 新聞才套新聞的排法；產品和公司頁、產品比較打開的一樣
    onShow: () => {
      const el = container.querySelector(":scope > .sheet");
      el.classList.toggle("news-sheet", Boolean(el.querySelector(".news-sheet-actions")));
    },
  });
  sheet.element.addEventListener("click", (event) => {
    const share = event.target.closest("[data-share]");
    if (share) {
      const item = stories.find(({ id }) => id === share.dataset.share);
      if (item) shareStory(share, t(item.title, lang), storyUrl(item.id), copy);
      return;
    }
    const next = event.target.closest("[data-next]");
    if (!next) return;
    sheet.replace(next.dataset.next);
    // 按鈕重畫過，焦點要接著放在新的「下一則」；最後一則沒有，就放在關閉鍵
    (sheet.element.querySelector("[data-next]") ?? sheet.element.querySelector("[data-close-sheet]")).focus({
      preventScroll: true,
    });
  });
  for (const el of openers) {
    el.addEventListener("click", (event) => {
      // 用 Ctrl、⌘ 或 Shift 點：照瀏覽器原本的方式另開分頁
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      sheet.open(el.dataset.story, el);
    });
  }
}
