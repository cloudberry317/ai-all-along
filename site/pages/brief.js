import { focusCardHtml } from "./focus-card.js";

const BRIEF_COPY = {
  zh: {
    expired: "這則新聞已不在最新一期。以下是最新的每日精選。",
    highlights: "本週焦點",
    filterAria: "新聞類別篩選",
    allCategories: "全部",
    noCategoryItems: "今天沒有這個類別的新聞。",
    sourceLink: (source) => `閱讀原文（${source}）`,
  },
  en: {
    expired: "That story is no longer in the latest edition. Here are the newest picks.",
    highlights: "Highlights",
    filterAria: "Filter by news category",
    allCategories: "All",
    noCategoryItems: "No news items in this category today.",
    sourceLink: (source) => `Read the original (${source})`,
  },
};

let lastCategory = "all"; // 資料更新後重畫時，保留讀者選的類別

function resolveTargetId(segments, items) {
  const raw = Array.isArray(segments) && typeof segments[0] === "string" ? segments[0].trim() : "";
  if (!raw) return null;
  const matched = items.find(
    (item) => item && item.id && (raw === item.id || raw === `news-${item.id}`)
  );
  return matched ? matched.id : null;
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
    CATEGORIES,
    t,
    spaced,
    phraseHtml,
    formatCoverDate,
    sanitizeHttpUrl,
    formatWeek,
    catName,
    sourceName,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const { newsThumb } = ctx.brand;
  const text = (value) => esc(spaced(t(value, lang)));
  const copy = BRIEF_COPY[lang];
  const pageTitle = t(SHELL_I18N.nav.brief, lang);

  const [brief, highlights] = await Promise.all([
    ctx.fetchData("brief"),
    ctx.fetchData("highlights"),
  ]);
  if (ctx.isStale()) return;

  if (!brief || !Array.isArray(brief.items) || brief.items.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const items = brief.items.slice(0, 10);
  const hasHighlights =
    highlights && Array.isArray(highlights.items) && highlights.items.length > 0;

  let activeCategory = ctx.isRefresh ? lastCategory : "all";
  lastCategory = activeCategory;
  let highlightTargetId = ctx.isRefresh ? null : resolveTargetId(ctx.segments, items);

  // 連結指到前幾天的新聞時說清楚，不要默默顯示別的內容
  const isExpired = Boolean(ctx.segments?.[0]) && !ctx.isRefresh && highlightTargetId === null;
  const dateText = formatCoverDate(brief.date, lang);
  const dateHtml = dateText
    ? `<span class="page-date">${esc(dateText)}</span>`
    : "";

  const highlightsHtml = hasHighlights
    ? `
      <section class="brief-focus">
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.highlights)}</h2>
          ${highlights.week ? `<span class="sec-meta">${esc(formatWeek(highlights.week, lang))}</span>` : ""}
        </div>
        <div class="mini-covers" data-keep-scroll="brief-focus">
          ${highlights.items
            .filter(Boolean)
            .map((item) => {
              const inner = focusCardHtml(item, ctx, lang);
              const safeUrl = sanitizeHttpUrl(item.url);
              return safeUrl
                ? `<a class="mini-cover" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
                : `<div class="mini-cover">${inner}</div>`;
            })
            .join("")}
        </div>
      </section>
    `
    : "";

  const filterButtonsHtml = [
    { id: "all", [lang]: copy.allCategories },
    ...CATEGORIES,
  ]
    .map((cat) => {
      const isActive = cat.id === activeCategory;
      return `<button type="button" class="filter-btn${isActive ? " active" : ""}" id="brief-tab-${esc(cat.id)}" role="tab" aria-selected="${isActive ? "true" : "false"}" aria-controls="brief-news-list" data-cat="${esc(cat.id)}">${esc(cat[lang])}</button>`;
    })
    .join("");

  const renderNewsItemsHtml = () => {
    const filtered =
      activeCategory === "all"
        ? items
        : items.filter((item) => item && item.category === activeCategory);

    if (filtered.length === 0) {
      return `<p class="sec-meta">${esc(copy.noCategoryItems)}</p>`;
    }

    return filtered
      .map((item) => {
        const isTarget = highlightTargetId !== null && item.id === highlightTargetId;
        const safeUrl = sanitizeHttpUrl(item.url);
        const linkHtml = safeUrl
          ? `<a class="news-link" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(copy.sourceLink(sourceName(item.source)))}</a>`
          : "";
        return `
          <article class="news-item${isTarget ? " is-target" : ""}" id="news-${esc(item.id)}">
            ${newsThumb(item)}
            <div>
              <span class="cat-label">${esc(catName(item.category, lang))}</span>
              <h2 class="news-headline">${phraseHtml(t(item.title, lang), lang)}</h2>
              <p class="teaser">${text(item.teaser)}</p>
              <p class="news-summary">${text(item.summary)}</p>
              ${linkHtml}
            </div>
          </article>
        `;
      })
      .join("");
  };

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      ${dateHtml}
    </div>
    ${isExpired ? `<p class="brief-expired" role="status">${esc(copy.expired)}</p>` : ""}
    <div class="filter-bar" data-keep-scroll="brief-filter" role="tablist" aria-label="${esc(copy.filterAria)}">
      ${filterButtonsHtml}
    </div>
    <div class="news-list" id="brief-news-list" role="tabpanel" aria-labelledby="brief-tab-${esc(activeCategory)}">
      ${renderNewsItemsHtml()}
    </div>
    ${highlightsHtml}
  `;

  const filterBar = container.querySelector(".filter-bar");
  const newsListEl = container.querySelector(".news-list");

  if (filterBar && newsListEl) {
    ctx.bindTablist?.(filterBar, ".filter-btn[data-cat]");
    filterBar.addEventListener("click", (event) => {
      const btn = event.target.closest(".filter-btn[data-cat]");
      if (!btn || !filterBar.contains(btn)) return;

      const nextCat = btn.dataset.cat || "all";
      activeCategory = nextCat;
      lastCategory = nextCat;
      highlightTargetId = null;

      filterBar.querySelectorAll(".filter-btn[data-cat]").forEach((el) => {
        const isActive = el.dataset.cat === activeCategory;
        el.classList.toggle("active", isActive);
        el.setAttribute("aria-selected", isActive ? "true" : "false");
      });

      newsListEl.setAttribute("aria-labelledby", `brief-tab-${activeCategory}`);
      newsListEl.innerHTML = renderNewsItemsHtml();
    });
  }

  if (highlightTargetId !== null) {
    const targetEl = container.querySelector(".news-item.is-target");
    if (targetEl) {
      const prefersReduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.requestAnimationFrame(() => {
        if (ctx.isStale()) return;
        targetEl.scrollIntoView({
          behavior: prefersReduced ? "auto" : "smooth",
          block: "center",
        });
      });
    }
  }
}
