const BRIEF_COPY = {
  zh: {
    contentDatePrefix: "內容日期：",
    highlights: "本週焦點",
    filterAria: "新聞類別篩選",
    allCategories: "全部",
    noCategoryItems: "今天這個類別沒有新聞條目。",
    sourceLink: "原文連結",
  },
  en: {
    contentDatePrefix: "Content date: ",
    highlights: "Highlights",
    filterAria: "Filter by news category",
    allCategories: "All",
    noCategoryItems: "No news items in this category today.",
    sourceLink: "Original source",
  },
};

let lastCategory = "all"; // 資料更新後重畫時，保留讀者選的類別

function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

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
    TEASER_ICON_SVG,
    t,
    formatDate,
    formatWeek,
    catName,
    sourceName,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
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

  const dateText = brief.date ? formatDate(brief.date, lang) : "";
  const dateHtml = dateText
    ? `<span class="page-date">${esc(copy.contentDatePrefix)}${esc(dateText)}</span>`
    : "";

  const highlightsHtml = hasHighlights
    ? `
      <section class="highlights-block">
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.highlights)}</h2>
          ${highlights.week ? `<span class="sec-meta">${esc(formatWeek(highlights.week, lang))}</span>` : ""}
        </div>
        <div class="highlights-list">
          ${highlights.items
            .map((item) => {
              const safeUrl = sanitizeHttpUrl(item?.url);
              const inner = `
                <h3 class="hl-title">${esc(t(item?.title, lang))}</h3>
                <p class="teaser">${TEASER_ICON_SVG}<span>${esc(t(item?.teaser, lang))}</span></p>
              `;
              return safeUrl
                ? `<a class="highlight-item" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
                : `<div class="highlight-item">${inner}</div>`;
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
          ? `<a class="news-link" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(copy.sourceLink)}</a>`
          : "";
        return `
          <article class="news-item${isTarget ? " is-target" : ""}" id="news-${esc(item.id)}">
            <div class="news-meta">
              <span class="cat-label">${esc(catName(item.category, lang))}</span>
              <span class="news-source">${esc(sourceName(item.source))}</span>
            </div>
            <h2 class="news-headline">${esc(t(item.title, lang))}</h2>
            <p class="teaser">${TEASER_ICON_SVG}<span>${esc(t(item.teaser, lang))}</span></p>
            <p class="news-summary">${esc(t(item.summary, lang))}</p>
            ${linkHtml}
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
    ${highlightsHtml}
    <div class="filter-bar" data-keep-scroll="brief-filter" role="tablist" aria-label="${esc(copy.filterAria)}">
      ${filterButtonsHtml}
    </div>
    <div class="news-list" id="brief-news-list" role="tabpanel" aria-labelledby="brief-tab-${esc(activeCategory)}">
      ${renderNewsItemsHtml()}
    </div>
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
