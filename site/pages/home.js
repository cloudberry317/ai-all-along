import { mountNewsSheet } from "./news-sheet.js";

const HOME_COPY = {
  zh: {
    allPicks: (n) => `全部 ${n} 則`,
    topBoard: "AI 代理排行",
    topBoardNote: "比誰能自己完成多步驟的工作",
    allBoards: "完整排行",
    watch: "本週提醒",
    until: (date) => `${date} 前`,
    highlights: "本週焦點",
    newApps: "本週新加入",
    allApps: "所有產品",
    newTerms: "本週新名詞",
    allTerms: "所有名詞",
  },
  en: {
    allPicks: (n) => `All ${n} picks`,
    topBoard: "Top agent models",
    topBoardNote: "Which AI best finishes multi-step work by itself",
    allBoards: "Full rankings",
    watch: "This week's reminders",
    until: (date) => `By ${date}`,
    highlights: "Highlights",
    newApps: "Just added",
    allApps: "All apps",
    newTerms: "New terms",
    allTerms: "All terms",
  },
};

const MORE_PICKS = 3;
const TOP_MODELS = 5;
const WATCH_ITEMS = 2;
const FOCUS_ITEMS = 5;
const NEW_ITEMS = 3; // 新產品、新名詞各最多幾個，其他的點「所有…」看

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, t, phraseHtml, formatCoverDate, formatShortDate, catName, splitModelName, thinkingLevel, taiwanNote } =
    ctx.i18n;
  const { coverArt, coverStyle, logoSvg, organizationInfo, appLogoKey } = ctx.brand;
  const esc = ctx.escapeHtml;
  const title = (value) => phraseHtml(t(value, lang), lang);
  const copy = HOME_COPY[lang];

  const [brief, highlights, ranking, tools, terms, notices] = await Promise.all(
    ["brief", "highlights", "ranking", "tools", "terms", "notices"].map((kind) => ctx.fetchData(kind))
  );
  if (ctx.isStale()) return;

  const list = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);
  const picks = list(brief?.items);
  const pickIds = new Set(picks.map((item) => item.id));
  // 上面已經放了頭條和接著的幾則，本週焦點不重複放；右邊有日期，所以新的排前面
  const shownIds = new Set(picks.slice(0, 1 + MORE_PICKS).map((item) => item.id));
  // 有期限的先放，剩下的位置放詐騙、資安提醒；上面已經有的新聞不重複放
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // 台灣日期
  const watch = [
    ...list(notices?.notices).filter((n) => n.from <= today && today <= n.until),
    ...list(highlights?.alerts).filter((item) => !shownIds.has(item.id)),
  ].slice(0, WATCH_ITEMS);
  const watchIds = new Set(watch.map((item) => item.id));
  // 沒排進「本週提醒」的提醒，不要就這樣消失，放回本週焦點
  const focus = [...list(highlights?.items), ...list(highlights?.alerts)]
    .filter((item) => !shownIds.has(item.id) && !watchIds.has(item.id))
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")))
    .slice(0, FOCUS_ITEMS);
  const mainBoard = list(ranking?.boards).find((b) => b.id === "agents");
  const topModels = list(mainBoard?.models).slice(0, TOP_MODELS);
  const newApps = list(tools?.companies).flatMap((company) =>
    list(company.apps).filter((app) => app.is_new === true).map((app) => ({ app, company }))
  );
  const newTerms = list(terms?.terms).filter((term) => term.is_new === true);

  if (picks.length + watch.length + focus.length + topModels.length + newApps.length + newTerms.length === 0) {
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

  /** 一塊新聞清單，一列一則：圖示、標題，本週焦點右邊多一個日期。 */
  const newsRowsHtml = (items, { heading = "", withDate = false, className = "" } = {}) => `
      <section class="block home-list ${className}">
        ${heading ? `<h2 class="block-title">${esc(heading)}</h2>` : ""}
        ${items
          .map(
            (item) => `
              <a class="home-row" href="${item.until ? esc(ctx.i18n.sanitizeHttpUrl(item.url) || "#/") : `#/brief/${encodeURIComponent(item.id || "")}`}" data-story="${esc(item.id)}" aria-haspopup="dialog">
                ${ctx.brand.newsIcon(item)}
                <span class="home-row-title">${title(item.title)}</span>
                ${withDate ? `<time class="home-row-date" datetime="${esc(item.until || item.date)}">${esc(item.until ? copy.until(formatShortDate(item.until, lang)) : formatShortDate(item.date, lang))}</time>` : ""}
              </a>`
          )
          .join("")}
      </section>`;

  const others = picks.slice(1, 1 + MORE_PICKS);
  const othersHtml = others.length ? newsRowsHtml(others) : "";

  const rankingHtml = topModels.length
    ? `
      <section class="block home-rank">
        <div class="home-rank-head">
          <h2 class="block-title">${esc(copy.topBoard)}</h2>
          <a class="sec-action" href="#/ranking">${esc(copy.allBoards)}</a>
        </div>
        <p class="home-rank-note">${esc(copy.topBoardNote)}</p>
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

  const watchHtml = watch.length ? newsRowsHtml(watch, { heading: copy.watch, withDate: true, className: "home-watch" }) : "";

  const focusHtml = focus.length ? newsRowsHtml(focus, { heading: copy.highlights, withDate: true }) : "";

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
      sub: taiwanNote(app, lang) || company.company, // 還不能用時這件事比公司名重要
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
    <div class="home-date">
      ${lead ? "" : `<h1 class="sr-only">${esc(t(SHELL_I18N.nav.home, lang))}</h1>`}
      <span>${esc(dateText)}</span>
      ${picks.length > 1 + MORE_PICKS ? `<a class="sec-action" href="#/brief">${esc(copy.allPicks(picks.length))}</a>` : ""}
    </div>
    <div class="home-grid">
      ${coverHtml || othersHtml ? `<div class="home-news">${coverHtml}${othersHtml}</div>` : ""}
      ${rankingHtml}
      ${watchHtml}
      ${focusHtml}
      ${newAppsHtml || newTermsHtml ? `<section class="home-new">${newAppsHtml}${newTermsHtml}</section>` : ""}
    </div>
  `;

  // 「下一則」的順序：今天的看完，接著是要注意的，再來是前幾天的本週焦點
  mountNewsSheet(container, ctx, [
    ...picks.map((item) => ({ ...item, date: brief.date })),
    ...[...watch, ...focus].filter((item) => !pickIds.has(item.id)),
  ]);
}
