const HOME_COPY = {
  zh: {
    highlights: "本週焦點",
    dailyPicks: "每日精選",
    chatTop5: "聊天排行前 5 名",
    newAppsWeek: "本週新產品",
    newTermsWeek: "本週術語",
    viewAllPicks: (n) => `看全部 ${n} 則`,
    viewAllRankings: (n) => `看 ${n} 張排行`,
    viewAllMakers: "看各家 AI",
    viewAllTerms: "看全部術語",
    newOnBoard: "新上榜",
  },
  en: {
    highlights: "Highlights",
    dailyPicks: "Daily Picks",
    chatTop5: "Chat Top 5",
    newAppsWeek: "New Apps This Week",
    newTermsWeek: "New Terms This Week",
    viewAllPicks: (n) => (n === 1 ? "All 1 pick" : `All ${n} picks`),
    viewAllRankings: (n) => (n === 1 ? "All 1 board" : `All ${n} boards`),
    viewAllMakers: "All AI Makers",
    viewAllTerms: "All terms",
    newOnBoard: "New",
  },
};

function formatDelta(model, newLabel) {
  if (model?.previous_rank === null || model?.previous_rank === undefined) {
    return { cls: "new", text: newLabel };
  }
  const diff = Number(model.previous_rank) - Number(model.rank);
  if (!Number.isFinite(diff)) return { cls: "same", text: "—" };
  if (diff > 0) return { cls: "up", text: `+${diff}` };
  if (diff < 0) return { cls: "down", text: `${diff}` };
  return { cls: "same", text: "—" };
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
    TEASER_ICON_SVG,
    t,
    formatDate,
    formatWeek,
    sanitizeHttpUrl,
    catName,
    sourceName,
    companyTitle,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const copy = HOME_COPY[lang];
  const pageTitle = t(SHELL_I18N.nav.home, lang);

  const [brief, highlights, ranking, tools, terms] = await Promise.all([
    ctx.fetchData("brief"),
    ctx.fetchData("highlights"),
    ctx.fetchData("ranking"),
    ctx.fetchData("tools"),
    ctx.fetchData("terms"),
  ]);
  if (ctx.isStale()) return;

  const highlightItems = Array.isArray(highlights?.items) ? highlights.items : [];
  const briefItems = Array.isArray(brief?.items) ? brief.items : [];
  const top3 = briefItems.slice(0, 3);
  const briefIds = new Set(briefItems.map((item) => item?.id).filter(Boolean));

  const boards = Array.isArray(ranking?.boards) ? ranking.boards : [];
  const chatBoard = boards.find((b) => b && b.id === "chat");
  const chatTop5 = Array.isArray(chatBoard?.models) ? chatBoard.models.slice(0, 5) : [];

  const newApps = [];
  if (Array.isArray(tools?.companies)) {
    for (const company of tools.companies) {
      if (!company || !Array.isArray(company.apps)) continue;
      for (const app of company.apps) {
        if (app && app.is_new === true) {
          newApps.push({ app, company });
        }
      }
    }
  }

  const newTerms = Array.isArray(terms?.terms)
    ? terms.terms.filter((term) => term && term.is_new === true)
    : [];

  const hasContent =
    highlightItems.length > 0 ||
    top3.length > 0 ||
    chatTop5.length > 0 ||
    newApps.length > 0 ||
    newTerms.length > 0;

  if (!hasContent) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const pageDateRaw = brief?.date ? formatDate(brief.date, lang) : formatWeek(highlights?.week, lang);
  const pageDateHtml = pageDateRaw
    ? `<span class="page-date">${esc(pageDateRaw)}</span>`
    : "";

  const highlightsHtml =
    highlightItems.length > 0
      ? `
        <section class="highlights-block">
          <div class="sec-head">
            <h2 class="sec-title">${esc(copy.highlights)}</h2>
            ${highlights?.week ? `<span class="sec-meta">${esc(formatWeek(highlights.week, lang))}</span>` : ""}
          </div>
          <div class="highlights-list">
            ${highlightItems
              .map((item) => {
                const inner = `
                    <h3 class="hl-title">${esc(t(item?.title, lang))}</h3>
                    <p class="teaser">${TEASER_ICON_SVG}<span>${esc(t(item?.teaser, lang))}</span></p>`;
                // 今天的每日精選有這則就連到那一則；前幾天的條目直接開原文
                if (briefIds.has(item?.id)) {
                  return `<a class="highlight-item" href="#/brief/${encodeURIComponent(item.id)}">${inner}</a>`;
                }
                const safeUrl = sanitizeHttpUrl(item?.url);
                return safeUrl
                  ? `<a class="highlight-item" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
                  : `<div class="highlight-item">${inner}</div>`;
              })
              .join("")}
          </div>
        </section>
      `
      : "";

  const dailyPicksHtml =
    top3.length > 0
      ? `
        <section>
          <div class="sec-head">
            <h2 class="sec-title">${esc(copy.dailyPicks)}</h2>
            <a class="sec-action" href="#/brief">${esc(copy.viewAllPicks(briefItems.length))}</a>
          </div>
          <div>
            ${top3
              .map(
                (item) => `
                  <a class="news-item clickable" href="#/brief/${encodeURIComponent(item.id || "")}">
                    <div class="news-meta">
                      <span class="cat-label">${esc(catName(item?.category, lang))}</span>
                      <span class="news-source">${esc(sourceName(item?.source))}</span>
                    </div>
                    <h3 class="news-headline">${esc(t(item?.title, lang))}</h3>
                    <p class="teaser">${TEASER_ICON_SVG}<span>${esc(t(item?.teaser, lang))}</span></p>
                  </a>
                `
              )
              .join("")}
          </div>
        </section>
      `
      : "";

  const boardCount = boards.length;
  const chatTop5Html =
    chatTop5.length > 0
      ? `
        <section>
          <div class="sec-head">
            <h2 class="sec-title">${esc(copy.chatTop5)}</h2>
            <a class="sec-action" href="#/ranking">${esc(copy.viewAllRankings(boardCount))}</a>
          </div>
          <div class="rank-list">
            ${chatTop5
              .map((m) => {
                const dl = formatDelta(m, copy.newOnBoard);
                return `
                  <a class="rank-row clickable" href="#/ranking">
                    <div class="r-num">${esc(m?.rank)}</div>
                    <div>
                      <div class="r-model">${esc(m?.name)}</div>
                      <div class="r-comp">${esc(m?.organization)}</div>
                    </div>
                    <div class="r-score">${esc(m?.rating)}</div>
                    <div class="r-delta ${esc(dl.cls)}">${esc(dl.text)}</div>
                  </a>
                `;
              })
              .join("")}
          </div>
        </section>
      `
      : "";

  const splitHtml =
    dailyPicksHtml || chatTop5Html
      ? `
        <div class="home-split${dailyPicksHtml && chatTop5Html ? "" : " single-col"}">
          ${dailyPicksHtml}
          ${chatTop5Html}
        </div>
      `
      : "";

  let newSectionHtml = "";
  if (newApps.length > 0 || newTerms.length > 0) {
    const single = newApps.length === 0 || newTerms.length === 0 ? " single-col" : "";
    const leadClass = !highlightsHtml && !splitHtml ? " no-top-rule" : "";
    newSectionHtml = `<section class="home-new-row${single}${leadClass}">`;

    if (newApps.length > 0) {
      newSectionHtml += `
        <div>
          <div class="sec-head">
            <h2 class="sec-title">${esc(copy.newAppsWeek)}</h2>
            <a class="sec-action" href="#/tools">${esc(copy.viewAllMakers)}</a>
          </div>
          <div>
            ${newApps
              .map(
                ({ app, company }) => `
                  <a class="mini-item" href="#/tools">
                    <div class="mini-head">
                      <span class="mini-title">${esc(app?.name)}</span>
                      <span class="mini-sub">${esc(companyTitle(company, lang))}</span>
                    </div>
                    <p class="mini-desc">${esc(t(app?.blurb, lang))}</p>
                  </a>
                `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    if (newTerms.length > 0) {
      newSectionHtml += `
        <div>
          <div class="sec-head">
            <h2 class="sec-title">${esc(copy.newTermsWeek)}</h2>
            <a class="sec-action" href="#/terms">${esc(copy.viewAllTerms)}</a>
          </div>
          <div>
            ${newTerms
              .map(
                (term) => `
                  <a class="mini-item" href="#/terms/${encodeURIComponent(term?.id || "")}">
                    <div class="mini-head">
                      <span class="mini-title">${esc(term?.name)}</span>
                    </div>
                    <p class="mini-desc">${esc(t(term?.what, lang))}</p>
                  </a>
                `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    newSectionHtml += `</section>`;
  }

  return `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      ${pageDateHtml}
    </div>
    ${highlightsHtml}
    ${splitHtml}
    ${newSectionHtml}
  `;
}
