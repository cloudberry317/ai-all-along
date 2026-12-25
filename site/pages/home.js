import { newsTileHtml } from "./news-tile.js";
import { mountNewsSheet } from "./news-sheet.js";

const HOME_COPY = {
  zh: {
    morePicks: "其他精選",
    allPicks: (n) => `全部 ${n} 則`,
    topBoard: "AI 代理排行",
    allBoards: "完整排行",
    highlights: "本週焦點",
    newApps: "本週新產品",
    allApps: "所有產品",
    newTerms: "本週新名詞",
    allTerms: "所有名詞",
  },
  en: {
    morePicks: "More picks",
    allPicks: (n) => (n === 1 ? "1 pick" : `All ${n} picks`),
    topBoard: "Top agent models",
    allBoards: "Full rankings",
    highlights: "Highlights",
    newApps: "New apps",
    allApps: "All apps",
    newTerms: "New terms",
    allTerms: "All terms",
  },
};

const MORE_PICKS = 4;
const TOP_MODELS = 5;
const NEW_ITEMS = 3; // 新產品、新名詞各最多幾個，其他的點「所有…」看

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t, phraseHtml, formatCoverDate, formatMonthDay, sanitizeHttpUrl, catName, splitModelName, thinkingLevel } =
    ctx.i18n;
  const { coverArt, coverStyle, logoSvg, organizationInfo, appLogoKey } = ctx.brand;
  const esc = ctx.escapeHtml;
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
  const mainBoard = list(ranking?.boards).find((b) => b.id === "agents");
  const topModels = list(mainBoard?.models).slice(0, TOP_MODELS);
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
      <a class="block cover" data-story="${esc(lead.id)}" aria-haspopup="dialog" style="${coverStyle(lead)}" href="#/brief/${encodeURIComponent(lead.id || "")}">
        ${coverArt(lead)}
        <span class="cover-text">
          <h1 class="cover-title">${title(lead.title)}</h1>
          <span class="cover-source">${esc(catName(lead.category, lang))}</span>
        </span>
      </a>`
    : ctx.loadFailed("brief")
      ? `<p class="coming-soon">${esc(t(SHELL_I18N.loadFailed, lang))}</p>`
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
            .map((item) => newsTileHtml(item, ctx, lang, `#/brief/${encodeURIComponent(item.id || "")}`))
            .join("")}
        </div>
      </section>`
    : "";

  const rankingHtml = topModels.length
    ? `
      <section class="block home-rank">
        <div class="home-rank-head">
          <h2 class="block-title">${esc(copy.topBoard)}</h2>
          <a class="sec-action" href="#/ranking">${esc(copy.allBoards)}</a>
        </div>
        <ol class="top-models">
          ${topModels
            .map((m) => {
              const org = organizationInfo(m.organization);
              const level = thinkingLevel(m.name, mainBoard.id);
              return `
                <li class="top-model">
                  <span class="r-num">${esc(m.rank)}</span>
                  ${logoSvg(org.logo, org.name)}
                  <span class="top-model-name">${esc(splitModelName(m.name).base)}${level ? ` <span class="r-level">${esc(level)}</span>` : ""}</span>
                  <span class="r-score">${esc(Number.isFinite(m.rating) ? m.rating.toFixed(2) : "")}</span>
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
        <div class="tiles focus-tiles" data-keep-scroll="home-focus">
          ${focus
            .map((item) =>
              newsTileHtml(
                item,
                ctx,
                lang,
                pickIds.has(item.id) ? `#/brief/${encodeURIComponent(item.id)}` : sanitizeHttpUrl(item.url),
                formatMonthDay(item.date, lang)
              )
            )
            .join("")}
        </div>
      </section>`
    : "";

  const newBlockHtml = (heading, linkText, linkHref, items) =>
    items.length
      ? `
      <div class="block home-new-block">
        <h2 class="block-title">${esc(heading)}</h2>
        ${items
          .slice(0, NEW_ITEMS)
          .map(
            ({ href, icon, name, sub }) => `
              <a class="new-item" href="${esc(href)}">
                ${icon}
                <span class="new-item-text">
                  <strong>${esc(name)}</strong>
                  ${sub ? `<span class="new-item-sub">${esc(sub)}</span>` : ""}
                </span>
              </a>`
          )
          .join("")}
        <a class="sec-action" href="${linkHref}">${esc(linkText)}</a>
      </div>`
      : "";

  const newAppsHtml = newBlockHtml(
    copy.newApps,
    copy.allApps,
    "#/tools/apps",
    newApps.map(({ app, company }) => ({
      href: `#/tools/apps/${encodeURIComponent(app.id || "")}`,
      icon: logoSvg(appLogoKey(app.id, company.id), app.name),
      name: app.name,
      sub: company.company,
    }))
  );
  const newTermsHtml = newBlockHtml(
    copy.newTerms,
    copy.allTerms,
    "#/terms",
    newTerms.map((term) => {
      // 「MCP（模型上下文協定）」拆成兩行：上面英文、下面中文
      const [, name, sub] = String(term.name ?? "").match(/^(.+?)（(.+)）$/) ?? [null, term.name, ""];
      return { href: `#/terms/${encodeURIComponent(term.id || "")}`, icon: "", name, sub };
    })
  );

  const dateText = formatCoverDate(brief?.date, lang);
  container.innerHTML = `
    <div class="home-date">${lead ? "" : `<h1 class="sr-only">${esc(t(SHELL_I18N.nav.home, lang))}</h1>`}${esc(dateText)}</div>
    <div class="bento">
      ${coverHtml}
      ${rankingHtml}
    </div>
    ${othersHtml}
    ${focusHtml}
    ${newAppsHtml || newTermsHtml ? `<section class="home-sec home-new">${newAppsHtml}${newTermsHtml}</section>` : ""}
  `;

  // 「下一則」的順序：今天的看完，接著是前幾天的本週焦點
  mountNewsSheet(container, ctx, [
    ...picks.map((item) => ({ ...item, date: brief.date })),
    ...focus.filter((item) => !pickIds.has(item.id)),
  ]);
}
