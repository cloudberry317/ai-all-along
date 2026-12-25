const TERMS_COPY = {
  zh: {
    countUnit: "個名詞",
    newThisWeek: "本週新加入",
    termWho: "適用對象",
    termExample: "應用實例",
  },
  en: {
    countUnitSingular: "term",
    countUnitPlural: "terms",
    newThisWeek: "New this week",
    termWho: "Relevant to",
    termExample: "Example",
  },
};

function resolveTargetId(segments, terms) {
  const raw =
    Array.isArray(segments) && typeof segments[0] === "string" ? segments[0].trim() : "";
  if (!raw) return null;
  const matched = terms.find(
    (term) => term && term.id && (raw === term.id || raw === `term-${term.id}`)
  );
  return matched ? matched.id : null;
}

function formatTermCount(count, lang, copy) {
  if (lang === "zh") {
    return `${count} ${copy.countUnit}`;
  }
  const unit = count === 1 ? copy.countUnitSingular : copy.countUnitPlural;
  return `${count} ${unit}`;
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const copy = TERMS_COPY[lang];
  const pageTitle = t(SHELL_I18N.nav.terms, lang);

  const data = await ctx.fetchData("terms");
  if (ctx.isStale()) return;

  if (!data || !Array.isArray(data.terms) || data.terms.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const sortedTerms = [...data.terms].sort((a, b) => {
    const aNew = a?.is_new === true;
    const bNew = b?.is_new === true;
    if (aNew !== bNew) return aNew ? -1 : 1;
    return String(a?.name ?? "").localeCompare(String(b?.name ?? ""), "en", {
      sensitivity: "base",
    });
  });

  const highlightTargetId = ctx.isRefresh ? null : resolveTargetId(ctx.segments, sortedTerms);
  const countText = formatTermCount(sortedTerms.length, lang, copy);

  const termsHtml = sortedTerms
    .map((term) => {
      const termId = term?.id ?? "";
      const isTarget = highlightTargetId !== null && termId === highlightTargetId;
      const idAttr = termId ? ` id="term-${esc(termId)}"` : "";
      const newMarkHtml =
        term?.is_new === true
          ? `<span class="new-mark">${esc(copy.newThisWeek)}</span>`
          : "";

      return `
        <details class="block term-block${isTarget ? " is-target" : ""}"${idAttr}${isTarget ? " open" : ""}>
          <summary>
            <span class="term-text">
              <span class="term-head">
                <h2 class="term-name">${esc(term?.name ?? "")}</h2>
                ${newMarkHtml}
              </span>
              <span class="term-what">${esc(t(term?.what, lang))}</span>
            </span>
            ${ctx.brand.CHEVRON}
          </summary>
          <div class="term-body">
            <h3 class="term-k">${esc(copy.termWho)}</h3>
            <p>${esc(t(term?.who, lang))}</p>
            <h3 class="term-k">${esc(copy.termExample)}</h3>
            <p>${esc(t(term?.example, lang))}</p>
          </div>
        </details>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      <span class="page-date">${esc(countText)}</span>
    </div>
    <div class="terms-list">
      ${termsHtml}
    </div>
  `;

  if (highlightTargetId !== null) {
    const targetEl = container.querySelector(".term-block.is-target");
    if (targetEl && typeof targetEl.scrollIntoView === "function") {
      const prefersReduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior = prefersReduced ? "auto" : "smooth";
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          if (ctx.isStale()) return;
          targetEl.scrollIntoView({ behavior, block: "center" });
        });
      } else {
        targetEl.scrollIntoView({ behavior, block: "center" });
      }
    }
  }
}
