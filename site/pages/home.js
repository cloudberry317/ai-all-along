import { focusCardHtml } from "./focus-card.js";

const HOME_COPY = {
  zh: {
    morePicks: "其他精選",
    allPicks: (n) => `全部 ${n} 則`,
    chatTop5: "聊天模型排行",
    allBoards: "完整排行",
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
  const { SHELL_I18N, t, spaced, phraseHtml, formatCoverDate, sanitizeHttpUrl, catName, companyTitle, splitModelName } =
    ctx.i18n;
  const { coverArt, coverColors, coverStyle, newsIcon, logoSvg, organizationInfo, appLogoKey } = ctx.brand;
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

  const lead = picks[0];
  const coverHtml = lead
    ? `
      <a class="block cover" style="${coverStyle(lead)}" href="#/brief/${encodeURIComponent(lead.id || "")}">
        ${coverArt(lead)}
        <span class="cover-text">
          <h1 class="cover-title">${title(lead.title)}</h1>
          <span class="cover-source">${esc(catName(lead.category, lang))}</span>
        </span>
      </a>`
    : "";

  const others = picks.slice(1, 1 + MORE_PICKS);
  const othersHtml = others.length
    ? `
      <section class="home-sec">
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.morePicks)}</h2>
          <a class="sec-action" href="#/brief">${esc(copy.allPicks(picks.length))}</a>
        </div>
        <div class="tiles">
          ${others
            .map(
              (item) => `
                <a class="tile" style="--thumb:${coverColors(item).bg}" href="#/brief/${encodeURIComponent(item.id || "")}">
                  ${newsIcon(item)}
                  <h3 class="news-headline">${title(item.title)}</h3>
                </a>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const rankingHtml = topModels.length
    ? `
      <section class="block home-rank">
        <div class="home-rank-head">
          <h2 class="block-title">${esc(copy.chatTop5)}</h2>
          <a class="sec-action" href="#/ranking">${esc(copy.allBoards)}</a>
        </div>
        <ol class="top-models">
          ${topModels
            .map((m) => {
              const org = organizationInfo(m.organization);
              return `
                <li class="top-model">
                  <span class="r-num">${esc(m.rank)}</span>
                  ${logoSvg(org.logo, org.name)}
                  <span class="top-model-name">${esc(splitModelName(m.name).base)}</span>
                  <span class="r-score">${esc(m.rating ?? "")}</span>
                </li>`;
            })
            .join("")}
        </ol>
      </section>`
    : "";

  const focusHtml = focus.length
    ? `
      <section class="home-sec">
        <div class="sec-head">
          <h2 class="sec-title">${esc(copy.highlights)}</h2>
        </div>
        <div class="mini-covers" data-keep-scroll="home-focus">
          ${focus
            .map((item) =>
              // 今天的每日精選有這則就連到那一則；前幾天的條目直接開原文
              pickIds.has(item.id)
                ? focusCardHtml(item, ctx, lang, `#/brief/${encodeURIComponent(item.id)}`)
                : focusCardHtml(item, ctx, lang, sanitizeHttpUrl(item.url), true)
            )
            .join("")}
        </div>
      </section>`
    : "";

  const newAppsHtml = newApps.length
    ? `
      <div class="block home-new-block">
        <div class="sec-head">
          <h2 class="block-title">${esc(copy.newApps)}</h2>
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
      <div class="block home-new-block">
        <div class="sec-head">
          <h2 class="block-title">${esc(copy.newTerms)}</h2>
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

  const dateText = formatCoverDate(brief?.date, lang);
  return `
    <div class="home-date">${lead ? "" : `<h1 class="sr-only">${esc(t(SHELL_I18N.nav.home, lang))}</h1>`}${esc(dateText)}</div>
    <div class="bento">
      ${coverHtml}
      ${othersHtml}
      ${rankingHtml}
    </div>
    ${focusHtml}
    ${newAppsHtml || newTermsHtml ? `<section class="home-sec home-new">${newAppsHtml}${newTermsHtml}</section>` : ""}
  `;
}
