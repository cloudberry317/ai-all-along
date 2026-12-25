import { focusCardHtml } from "./focus-card.js";

const HOME_COPY = {
  zh: {
    morePicks: "其他精選",
    allPicks: (n) => `全部 ${n} 則`,
    chatTop5: "聊天模型排行",
    allBoards: "完整排行",
    scoreNote: "分數來自大量真人投票，越高代表越多人認為回答較佳。箭頭是和上週相比的名次變化。",
    points: (n) => `${n} 分`,
    highlights: "本週焦點",
    newApps: "本週新產品",
    allMakers: "所有公司與產品",
    newTerms: "本週新名詞",
    allTerms: "所有名詞",
  },
  en: {
    morePicks: "More picks",
    allPicks: (n) => (n === 1 ? "1 pick" : `All ${n} picks`),
    chatTop5: "Top chat models",
    allBoards: "Full rankings",
    scoreNote: "Scores come from large-scale human votes; higher is better. Arrows show the change in rank since last week.",
    points: (n) => `${n} pts`,
    highlights: "Highlights",
    newApps: "New apps this week",
    allMakers: "All companies and apps",
    newTerms: "New terms this week",
    allTerms: "All terms",
  },
};

const MORE_PICKS = 6;

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t, spaced, phraseHtml, formatCoverDate, formatWeek, sanitizeHttpUrl, catName, sourceName, companyTitle, splitModelName, rankDelta } =
    ctx.i18n;
  const { coverArt, coverColors, coverStyle, newsThumb, logoSvg, organizationInfo, organizationLabel, organizationColors, appLogoKey } = ctx.brand;
  const esc = ctx.escapeHtml;
  const text = (value) => esc(spaced(t(value, lang)));
  const title = (value) => phraseHtml(t(value, lang), lang);
  const copy = HOME_COPY[lang];

  const [brief, highlights, ranking, tools, terms] = await Promise.all(
    ["brief", "highlights", "ranking", "tools", "terms"].map((kind) => ctx.fetchData(kind))
  );
  if (ctx.isStale()) return;

  const list = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);
  const picks = list(brief?.items);
  const pickIds = new Set(picks.map((item) => item.id));
  // 頭條已經在封面上，本週焦點不重複放
  const focus = list(highlights?.items).filter((item) => item.id !== picks[0]?.id);
  const chatBoard = list(ranking?.boards).find((b) => b.id === "chat");
  const topModels = list(chatBoard?.models).slice(0, 5);
  const newApps = list(tools?.companies).flatMap((company) =>
    list(company.apps).filter((app) => app.is_new === true).map((app) => ({ app, company }))
  );
  const newTerms = list(terms?.terms).filter((term) => term.is_new === true);

  if (picks.length + focus.length + topModels.length + newApps.length + newTerms.length === 0) {
    ctx.renderComingSoon(container, t(SHELL_I18N.nav.home, lang));
    return;
  }

  const newsMeta = (item) =>
    `<span class="cat-label">${esc(catName(item.category, lang))}</span>${esc(sourceName(item.source))}`;

  const lead = picks[0];
  const leadTitle = lead ? t(lead.title, lang) : "";
  // 太長的標題縮小一級，手機封面才放得下（英文字母約是中文字的一半寬）
  const isLong = leadTitle.length > (lang === "zh" ? 30 : 58);
  const coverHtml = lead
    ? `
      <section class="cover bleed" style="${coverStyle(lead)}" data-bg="${coverColors(lead).bg}" data-ink="${coverColors(lead).ink}">
        ${coverArt(lead)}
        <a class="cover-story" href="#/brief/${encodeURIComponent(lead.id || "")}">
          <span class="cover-meta">${esc(formatCoverDate(brief.date, lang))}</span>
          <h1 class="cover-title${isLong ? " is-long" : ""}">${title(lead.title)}</h1>
          <p class="cover-teaser">${text(lead.teaser)}</p>
          <span class="cover-source">${esc(catName(lead.category, lang))}<span>${esc(sourceName(lead.source))}</span></span>
        </a>
      </section>`
    : `<div class="page-head"><h1 class="page-title">${esc(t(SHELL_I18N.nav.home, lang))}</h1></div>`;

  const others = picks.slice(1, 1 + MORE_PICKS);
  const othersHtml = others.length
    ? `
      <section class="home-sec">
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.morePicks)}</h2>
          <a class="sec-action" href="#/brief">${esc(copy.allPicks(picks.length))}</a>
        </div>
        <div class="pick-grid">
          ${others
            .map(
              (item) => `
                <a class="news-row" href="#/brief/${encodeURIComponent(item.id || "")}">
                  ${newsThumb(item)}
                  <span class="news-text">
                    <h3 class="news-headline">${title(item.title)}</h3>
                    <span class="news-meta">${newsMeta(item)}</span>
                  </span>
                </a>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const rankingHtml = topModels.length
    ? `
      <section class="home-rank bleed">
        <div>
          <div class="sec-head">
            <h2 class="sec-title">${esc(copy.chatTop5)}</h2>
            <a class="sec-action" href="#/ranking">${esc(copy.allBoards)}</a>
          </div>
          <p class="rank-explain">${esc(copy.scoreNote)}</p>
          <ol class="top-models">
            ${topModels
              .map((m) => {
                const org = organizationInfo(m.organization);
                const { base } = splitModelName(m.name);
                const delta = rankDelta(m, lang);
                const colors = m === topModels[0] ? organizationColors(m.organization) : null;
                const first = colors ? ` style="background:${colors.bg};color:${colors.ink}"` : "";
                return `
                  <li class="top-model"${first}>
                    <span class="r-num">${esc(m.rank)}</span>
                    <span class="logo-tile">${logoSvg(org.logo, org.name)}</span>
                    <h3>${esc(base)}</h3>
                    <span class="top-model-org">${esc(organizationLabel(m.organization, lang))} <span class="r-delta ${delta.cls}">${delta.html}</span></span>
                    <span class="r-score">${m.rating == null ? "" : esc(copy.points(m.rating))}</span>
                  </li>`;
              })
              .join("")}
          </ol>
        </div>
      </section>`
    : "";

  const focusHtml = focus.length
    ? `
      <section class="home-sec">
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.highlights)}</h2>
          ${highlights?.week ? `<span class="sec-meta">${esc(formatWeek(highlights.week, lang))}</span>` : ""}
        </div>
        <div class="mini-covers" data-keep-scroll="home-focus">
          ${focus
            .map((item) => {
              const inner = focusCardHtml(item, ctx, lang);
              // 今天的每日精選有這則就連到那一則；前幾天的條目直接開原文
              if (pickIds.has(item.id)) {
                return `<a class="mini-cover" href="#/brief/${encodeURIComponent(item.id)}">${inner}</a>`;
              }
              const url = sanitizeHttpUrl(item.url);
              return url
                ? `<a class="mini-cover" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
                : `<div class="mini-cover">${inner}</div>`;
            })
            .join("")}
        </div>
      </section>`
    : "";

  const newAppsHtml = newApps.length
    ? `
      <div>
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.newApps)}</h2>
          <a class="sec-action" href="#/tools">${esc(copy.allMakers)}</a>
        </div>
        ${newApps
          .map(
            ({ app, company }) => `
              <a class="new-item" href="#/tools/apps">
                ${logoSvg(appLogoKey(app.id, company.id), app.name)}
                <span>
                  <strong>${esc(app.name)}</strong>
                  <span class="new-item-sub">${esc(companyTitle(company, lang))}</span>
                  <span class="new-item-desc">${text(app.blurb)}</span>
                </span>
              </a>`
          )
          .join("")}
      </div>`
    : "";

  const newTermsHtml = newTerms.length
    ? `
      <div>
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.newTerms)}</h2>
          <a class="sec-action" href="#/terms">${esc(copy.allTerms)}</a>
        </div>
        ${newTerms
          .map(
            (term) => `
              <a class="new-item" href="#/terms/${encodeURIComponent(term.id || "")}">
                <span>
                  <strong>${esc(term.name)}</strong>
                  <span class="new-item-desc">${text(term.what)}</span>
                </span>
              </a>`
          )
          .join("")}
      </div>`
    : "";

  return `
    ${coverHtml}
    ${othersHtml}
    ${rankingHtml}
    ${focusHtml}
    ${newAppsHtml || newTermsHtml ? `<section class="home-sec home-new">${newAppsHtml}${newTermsHtml}</section>` : ""}
  `;
}
