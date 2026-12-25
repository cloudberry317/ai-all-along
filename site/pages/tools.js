const BOARD_ORDER = ["chat", "agents", "coding", "images", "video"];

const TOOLS_COPY = {
  zh: {
    viewTabsAria: "檢視方式",
    filterAria: "產品類型篩選",
    allTypes: "全部",
    overview: "模型與產品",
    models: "模型",
    apps: "產品",
    compare: "比較",
    newThisWeek: "本週新增",
    officialSite: "官方網站",
    recentUpdates: "最近更新",
    noModels: "目前沒有上榜的模型。",
    noAppTypeItems: "目前沒有這個類型的產品。",
    modelsListAria: "各家公司模型列表",
    appsListAria: "各家公司產品列表",
    compareRows: {
      company: "公司",
      pricing: "價格",
      platforms: "支援平台",
      bestFor: "適合對象",
      highlight: "主要特色",
    },
  },
  en: {
    viewTabsAria: "Views",
    filterAria: "Filter by app type",
    allTypes: "All",
    overview: "Models & Apps",
    models: "Models",
    apps: "Apps",
    compare: "Compare",
    newThisWeek: "New this week",
    officialSite: "Official site",
    recentUpdates: "Recent updates",
    noModels: "No ranked models yet.",
    noAppTypeItems: "No apps in this type yet.",
    modelsListAria: "Models by company",
    appsListAria: "Apps by company",
    compareRows: {
      company: "Company",
      pricing: "Pricing",
      platforms: "Platforms",
      bestFor: "Best for",
      highlight: "Highlight",
    },
  },
};

let lastSubPath = null;
let savedState = {
  view: "overview",
  mobTab: "models",
  appType: "all",
};

function sortRanks(ranks) {
  if (!Array.isArray(ranks)) return [];
  return [...ranks].sort((a, b) => {
    const ia = BOARD_ORDER.indexOf(a?.board);
    const ib = BOARD_ORDER.indexOf(b?.board);
    const oa = ia === -1 ? BOARD_ORDER.length : ia;
    const ob = ib === -1 ? BOARD_ORDER.length : ib;
    return oa - ob;
  });
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
    APP_TYPES,
    t,
    appTypeName,
    pricingName,
    platformsText,
    formatModelRanks,
    companyTitle,
    formatTaipeiDate,
    formatDate,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const { sanitizeHttpUrl, spaced } = ctx.i18n;
  const { logoSvg, appLogoKey, organizationInfo } = ctx.brand;
  const copy = TOOLS_COPY[lang];
  const companyHead = (c) =>
    `<h3 class="maker-group-title">${logoSvg(organizationInfo(c.id).logo, c.brand)}<span>${esc(companyTitle(c, lang))}</span></h3>`;
  // 只有資料裡有官方網址的產品才顯示；開新分頁
  const siteLink = (app) => {
    const url = sanitizeHttpUrl(app?.url);
    return url && url.startsWith("https://")
      ? `<a class="site-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(copy.officialSite)}<span class="sr-only"> ${esc(app.name)}</span></a>`
      : "";
  };
  // 標題連到官方公告；沒有合格網址時只顯示文字
  const updatesHtml = (app) => {
    const updates = Array.isArray(app?.updates) ? app.updates.filter((u) => t(u?.title, lang)) : [];
    if (updates.length === 0) return "";
    return `
      <div class="app-updates">
        <h4 class="app-updates-title">${esc(copy.recentUpdates)}<span class="sr-only"> ${esc(app.name)}</span></h4>
        <ul>
          ${updates
            .map((u) => {
              const url = sanitizeHttpUrl(u.url);
              const title = esc(spaced(t(u.title, lang)));
              return `<li><time datetime="${esc(u.date)}">${esc(formatDate(u.date, lang))}</time>${
                url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : `<span>${title}</span>`
              }</li>`;
            })
            .join("")}
        </ul>
      </div>
    `;
  };
  const pageTitle = t(SHELL_I18N.nav.tools, lang);

  const tools = await ctx.fetchData("tools");
  if (ctx.isStale()) return;

  const companies = Array.isArray(tools?.companies) ? tools.companies.filter(Boolean) : [];
  if (companies.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const subPath = typeof ctx.subPath === "string" ? ctx.subPath : "";
  if (subPath !== lastSubPath) {
    lastSubPath = subPath;
    const seg = Array.isArray(ctx.segments) && typeof ctx.segments[0] === "string"
      ? ctx.segments[0].trim()
      : "";
    if (seg === "compare") {
      savedState.view = "compare";
      savedState.mobTab = "compare";
    } else if (seg === "apps") {
      savedState.view = "overview";
      savedState.mobTab = "apps";
    } else if (seg === "models") {
      savedState.view = "overview";
      savedState.mobTab = "models";
    } else {
      savedState = { view: "overview", mobTab: "models", appType: "all" };
    }
  }

  let activeView = savedState.view;
  let activeMobTab = savedState.mobTab;
  let activeAppType = savedState.appType;

  // 沒有任何產品的類型不列在篩選裡
  const usedTypes = APP_TYPES.filter((type) =>
    companies.some((c) => Array.isArray(c.apps) && c.apps.some((a) => a?.type === type.id))
  );
  if (!usedTypes.some((type) => type.id === activeAppType)) activeAppType = "all";

  // 頁首日期用這一頁自己的更新時間（台灣日期），不用模型排行的週次
  const updatedText = formatTaipeiDate(tools?.generated_at, lang);
  const weekHtml = updatedText ? `<span class="page-date">${esc(updatedText)}</span>` : "";


  const renderModelsColumnHtml = () => {
    const modelCompanies = companies.filter(
      (c) => Array.isArray(c.models) && c.models.length > 0
    );

    if (modelCompanies.length === 0) {
      return `<p class="sec-meta">${esc(copy.noModels)}</p>`;
    }

    return modelCompanies
      .map((c) => {
        const models = c.models.slice(0, 5);
        return `
          <div class="maker-group" id="maker-models-${esc(c.id)}">
            ${companyHead(c)}
            ${models
              .map((m) => {
                const sorted = sortRanks(m?.ranks);
                const ranksText = sorted.length > 0 ? formatModelRanks(sorted, lang) : "";
                return `
                  <div class="maker-entry">
                    <div class="maker-entry-head">
                      <span>${esc(m?.name)}</span>
                      ${ranksText ? `<span class="maker-ranks">${esc(ranksText)}</span>` : ""}
                    </div>
                    <p class="maker-desc">${esc(spaced(t(m?.blurb, lang)))}</p>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      })
      .join("");
  };

  const renderAppsListHtml = () => {
    const appCompanies = companies
      .map((c) => {
        const allApps = Array.isArray(c.apps) ? c.apps.filter(Boolean) : [];
        const filtered =
          activeAppType === "all"
            ? allApps
            : allApps.filter((a) => a.type === activeAppType);
        return { company: c, apps: filtered };
      })
      .filter((entry) => entry.apps.length > 0);

    if (appCompanies.length === 0) {
      return `<p class="sec-meta">${esc(copy.noAppTypeItems)}</p>`;
    }

    return appCompanies
      .map(({ company: c, apps }) => `
        <div class="maker-group" id="maker-apps-${esc(c.id)}">
          ${companyHead(c)}
          ${apps
            .map((a) => {
              const platText = platformsText(a?.platforms, lang);
              return `
                <div class="maker-entry maker-app">
                  <div class="maker-entry-head">
                    ${logoSvg(appLogoKey(a?.id, c.id), a?.name)}
                    <span>${esc(a?.name)}</span>
                    ${a?.is_new === true ? `<span class="new-mark">${esc(copy.newThisWeek)}</span>` : ""}
                  </div>
                  <div class="app-meta">
                    <span class="app-type-tag">${esc(appTypeName(a?.type, lang))}</span>
                    <span>${esc(pricingName(a?.pricing, lang))}</span>
                    ${platText ? `<span>${esc(platText)}</span>` : ""}
                  </div>
                  <p class="maker-desc">${esc(spaced(t(a?.blurb, lang)))}</p>
                  ${siteLink(a)}
                  ${updatesHtml(a)}
                </div>
              `;
            })
            .join("")}
        </div>
      `)
      .join("");
  };

  const renderCompareHtml = () => {
    const rows = copy.compareRows;
    const sections = APP_TYPES.map((type) => {
      const items = [];
      for (const c of companies) {
        const apps = Array.isArray(c.apps) ? c.apps : [];
        for (const a of apps) {
          if (a && a.type === type.id && a.compare && a.compare.best_for && a.compare.highlight) {
            items.push({ company: c, app: a });
          }
        }
      }
      return { type, items };
    }).filter((s) => s.items.length >= 2);

    if (sections.length === 0) {
      return `<p class="coming-soon">${esc(t(SHELL_I18N.comingSoon, lang))}</p>`;
    }

    return `
      <div class="compare-sections">
        ${sections
          .map(
            ({ type, items }) => `
              <section class="compare-section">
                <h2 class="compare-type-title">${esc(type[lang])}</h2>

                <div class="compare-table-wrap" tabindex="0" role="region" aria-label="${esc(type[lang])}">
                  <table class="compare-table">
                    <thead>
                      <tr>
                        <th scope="col"></th>
                        ${items.map(({ app, company }) => `<th scope="col">${logoSvg(appLogoKey(app.id, company.id), app.name)}<span>${esc(app.name)}</span></th>`).join("")}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row">${esc(rows.company)}</th>
                        ${items.map(({ company }) => `<td>${esc(company.company)}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.pricing)}</th>
                        ${items.map(({ app }) => `<td>${esc(pricingName(app.pricing, lang))}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.platforms)}</th>
                        ${items.map(({ app }) => `<td>${esc(platformsText(app.platforms, lang))}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.bestFor)}</th>
                        ${items.map(({ app }) => `<td>${esc(t(app.compare.best_for, lang))}</td>`).join("")}
                      </tr>
                      <tr>
                        <th scope="row">${esc(rows.highlight)}</th>
                        ${items.map(({ app }) => `<td>${esc(t(app.compare.highlight, lang))}</td>`).join("")}
                      </tr>
                      ${
                        items.some(({ app }) => siteLink(app))
                          ? `<tr><th scope="row">${esc(copy.officialSite)}</th>${items.map(({ app }) => `<td>${siteLink(app)}</td>`).join("")}</tr>`
                          : ""
                      }
                    </tbody>
                  </table>
                </div>

                <div class="compare-cards" data-keep-scroll="compare-${esc(type.id)}" tabindex="0" role="region" aria-label="${esc(type[lang])}">
                  ${items
                    .map(
                      ({ company, app }) => `
                        <article class="compare-card">
                          <h3 class="compare-card-title">${logoSvg(appLogoKey(app.id, company.id), app.name)}<span>${esc(app.name)}</span></h3>
                          <div class="compare-card-row">
                            <span class="compare-card-k">${esc(rows.company)}</span>
                            <span class="compare-card-v">${esc(company.company)}</span>
                          </div>
                          <div class="compare-card-row">
                            <span class="compare-card-k">${esc(rows.pricing)}</span>
                            <span class="compare-card-v">${esc(pricingName(app.pricing, lang))}</span>
                          </div>
                          <div class="compare-card-row">
                            <span class="compare-card-k">${esc(rows.platforms)}</span>
                            <span class="compare-card-v">${esc(platformsText(app.platforms, lang))}</span>
                          </div>
                          <div class="compare-card-row">
                            <span class="compare-card-k">${esc(rows.bestFor)}</span>
                            <span class="compare-card-v">${esc(t(app.compare.best_for, lang))}</span>
                          </div>
                          <div class="compare-card-row">
                            <span class="compare-card-k">${esc(rows.highlight)}</span>
                            <span class="compare-card-v">${esc(t(app.compare.highlight, lang))}</span>
                          </div>
                          ${siteLink(app)}
                        </article>
                      `
                    )
                    .join("")}
                </div>
              </section>
            `
          )
          .join("")}
      </div>
    `;
  };

  const renderOverviewHtml = () => {
    const filterButtonsHtml = [
      `<button type="button" class="filter-btn${activeAppType === "all" ? " active" : ""}" role="tab" aria-selected="${activeAppType === "all" ? "true" : "false"}" aria-controls="makers-apps-scroll" data-app-type="all">${esc(copy.allTypes)}</button>`,
      ...usedTypes.map((a) => {
        const isActive = activeAppType === a.id;
        return `<button type="button" class="filter-btn${isActive ? " active" : ""}" role="tab" aria-selected="${isActive ? "true" : "false"}" aria-controls="makers-apps-scroll" data-app-type="${esc(a.id)}">${esc(a[lang])}</button>`;
      }),
    ].join("");

    return `
      <div class="makers-split">
        <section class="makers-col${activeMobTab !== "models" ? " mob-hidden" : ""}" aria-label="${esc(copy.models)}">
          <div class="makers-col-head">
            <h2 class="makers-col-title">${esc(copy.models)}</h2>
          </div>
          <div class="makers-col-scroll" data-keep-scroll="models" tabindex="0" role="region" aria-label="${esc(copy.modelsListAria)}">
            ${renderModelsColumnHtml()}
          </div>
        </section>

        <section class="makers-col${activeMobTab !== "apps" ? " mob-hidden" : ""}" aria-label="${esc(copy.apps)}">
          <div class="makers-col-head">
            <h2 class="makers-col-title">${esc(copy.apps)}</h2>
          </div>
          <div class="filter-bar makers-col-filter" data-keep-scroll="app-types" role="tablist" aria-label="${esc(copy.filterAria)}">
            ${filterButtonsHtml}
          </div>
          <div class="makers-col-scroll" data-keep-scroll="apps" id="makers-apps-scroll" tabindex="0" role="region" aria-label="${esc(copy.appsListAria)}">
            ${renderAppsListHtml()}
          </div>
        </section>
      </div>
    `;
  };

  const renderBodyHtml = () =>
    activeView === "compare" ? renderCompareHtml() : renderOverviewHtml();

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      ${weekHtml}
    </div>

    <div class="board-tabs makers-tabs-desk" role="tablist" aria-label="${esc(copy.viewTabsAria)}">
      <button type="button" role="tab" aria-selected="${activeView === "overview" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeView === "overview" ? " active" : ""}" data-makers-desk="overview">${esc(copy.overview)}</button>
      <button type="button" role="tab" aria-selected="${activeView === "compare" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeView === "compare" ? " active" : ""}" data-makers-desk="compare">${esc(copy.compare)}</button>
    </div>

    <div class="board-tabs makers-tabs-mob" role="tablist" aria-label="${esc(copy.viewTabsAria)}">
      <button type="button" role="tab" aria-selected="${activeMobTab === "models" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeMobTab === "models" ? " active" : ""}" data-makers-mob="models">${esc(copy.models)}</button>
      <button type="button" role="tab" aria-selected="${activeMobTab === "apps" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeMobTab === "apps" ? " active" : ""}" data-makers-mob="apps">${esc(copy.apps)}</button>
      <button type="button" role="tab" aria-selected="${activeMobTab === "compare" ? "true" : "false"}" aria-controls="makers-panel" class="board-tab${activeMobTab === "compare" ? " active" : ""}" data-makers-mob="compare">${esc(copy.compare)}</button>
    </div>

    <div id="makers-panel">
      ${renderBodyHtml()}
    </div>
  `;

  const deskTabs = container.querySelector(".makers-tabs-desk");
  const mobTabs = container.querySelector(".makers-tabs-mob");
  const panel = container.querySelector("#makers-panel");

  const syncTabStates = () => {
    deskTabs?.querySelectorAll(".board-tab[data-makers-desk]").forEach((btn) => {
      const isActive = btn.dataset.makersDesk === activeView;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.setAttribute("tabindex", isActive ? "0" : "-1");
    });
    mobTabs?.querySelectorAll(".board-tab[data-makers-mob]").forEach((btn) => {
      const isActive = btn.dataset.makersMob === activeMobTab;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.setAttribute("tabindex", isActive ? "0" : "-1");
    });
    savedState = {
      view: activeView,
      mobTab: activeMobTab,
      appType: activeAppType,
    };
  };

  const bindFilterHandlers = () => {
    const filterBar = panel?.querySelector(".makers-col-filter");
    const appsScroll = panel?.querySelector("#makers-apps-scroll");
    if (!filterBar || !appsScroll) return;

    filterBar.addEventListener("click", (event) => {
      const btn = event.target.closest(".filter-btn[data-app-type]");
      if (!btn || !filterBar.contains(btn)) return;

      const nextType = btn.dataset.appType || "all";
      if (nextType === activeAppType) return;

      activeAppType = nextType;
      savedState.appType = activeAppType;

      filterBar.querySelectorAll(".filter-btn[data-app-type]").forEach((el) => {
        const isActive = el.dataset.appType === activeAppType;
        el.classList.toggle("active", isActive);
        el.setAttribute("aria-selected", isActive ? "true" : "false");
        el.setAttribute("tabindex", isActive ? "0" : "-1");
      });

      appsScroll.innerHTML = renderAppsListHtml();
      appsScroll.scrollTop = 0;
    });

    if (filterBar) ctx.bindTablist(filterBar, ".filter-btn[data-app-type]");
  };

  bindFilterHandlers();
  if (deskTabs) ctx.bindTablist(deskTabs, ".board-tab[data-makers-desk]");
  if (mobTabs) ctx.bindTablist(mobTabs, ".board-tab[data-makers-mob]");

  if (deskTabs && panel) {
    deskTabs.addEventListener("click", (event) => {
      const btn = event.target.closest(".board-tab[data-makers-desk]");
      if (!btn || !deskTabs.contains(btn)) return;

      const nextView = btn.dataset.makersDesk;
      if (nextView === activeView) return;

      activeView = nextView;
      if (activeView === "compare") {
        activeMobTab = "compare";
      } else if (activeMobTab === "compare") {
        activeMobTab = "models";
      }
      syncTabStates();
      panel.innerHTML = renderBodyHtml();
      bindFilterHandlers();
    });
  }

  if (mobTabs && panel) {
    mobTabs.addEventListener("click", (event) => {
      const btn = event.target.closest(".board-tab[data-makers-mob]");
      if (!btn || !mobTabs.contains(btn)) return;

      const nextMobTab = btn.dataset.makersMob;
      if (nextMobTab === activeMobTab) return;

      const prevView = activeView;
      activeMobTab = nextMobTab;
      activeView = activeMobTab === "compare" ? "compare" : "overview";
      syncTabStates();

      if (activeView === "overview" && prevView === "overview") {
        const cols = panel.querySelectorAll(".makers-col");
        cols[0]?.classList.toggle("mob-hidden", activeMobTab !== "models");
        cols[1]?.classList.toggle("mob-hidden", activeMobTab !== "apps");
      } else {
        panel.innerHTML = renderBodyHtml();
        bindFilterHandlers();
      }
    });
  }
}
