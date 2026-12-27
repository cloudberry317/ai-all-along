const SETTINGS_COPY = {
  zh: {
    intro: "自動更新 AI 最新資訊，讓沒時間研究的人也能掌握現況。",
    aboutTitle: "關於本站",
    aiTitle: "內容如何產生",
    aiBody:
      "新聞由 AI 讀過原文後撰寫，再由 AI 對照同一份原文審查；原文很長時只讀前面一段，讀不到原文或處理失敗時，只依來源提供的標題與簡介。沒有人工逐則確認，仍可能有誤。產品介紹、模型定位與名詞解釋由 AI 依官方資料撰寫，經網站負責人同意後才上線。重要資訊請以原文為準。",
    pwaTitle: "安裝至手機主畫面",
    pwaIosLabel: "iPhone（Safari）",
    pwaIosDesc: "點「分享」（可能收在網址列旁的「⋯」裡），選擇「加入主畫面」。",
    pwaAndroidLabel: "Android（Chrome）",
    pwaAndroidDesc: "點右上角選單，選擇「加到主畫面」或「安裝應用程式」。",
    sourceTitle: "更新頻率與資料來源",
    scheduleBody:
      "每日精選每天早上更新；若當天更新失敗，會保留前一天的內容並標示日期。模型排行每天檢查，有新資料就更新；產品介紹與名詞解釋有變動時更新。按「更新」可以取得網站上最新發布的內容。",
    logosBody: "各公司圖示與商標為各該公司所有，僅用於標示新聞、模型與產品的來源。",
  },
  en: {
    intro: "The latest in AI, updated automatically for people without time to follow it.",
    aboutTitle: "About",
    aiTitle: "How the content is made",
    aiBody:
      "AI reads the original article and writes the news, and a second AI pass checks it against the same text. Long articles are read only in part, and when an article cannot be read or processed, only its headline and short description are used. No person reviews each story, so mistakes are possible. App introductions, model descriptions and definitions are written by AI from official sources and go live after the site owner approves them. For anything important, rely on the original source.",
    pwaTitle: "Add to Home Screen",
    pwaIosLabel: "iPhone (Safari)",
    pwaIosDesc: "Tap Share (it may be under the ⋯ button), then choose Add to Home Screen.",
    pwaAndroidLabel: "Android (Chrome)",
    pwaAndroidDesc: "Open the top-right menu, then choose Add to Home screen or Install app.",
    sourceTitle: "Schedule & Attribution",
    scheduleBody:
      "Daily Picks are updated every morning (Taipei time). If an update fails, the previous day's edition stays up with its date. Rankings are checked every day and updated when new data is out; app introductions and definitions are updated when something changes. Select Refresh to get the latest published content.",
    logosBody: "Logos and trademarks belong to their owners and only identify the company behind each story, model or app.",
  },
};

/** 二到三選一的選項。用原生 radio，鍵盤和報讀軟體都能操作。 */
function choiceHtml(esc, name, label, options, current) {
  const items = options
    .map(
      ({ value, text, langAttr }) => `
        <label class="set-option"${langAttr ? ` lang="${langAttr}"` : ""}>
          <input type="radio" id="${name}-${value}" name="${name}" value="${value}"${value === current ? " checked" : ""} />
          <span>${esc(text)}</span>
        </label>`
    )
    .join("");
  return `
    <fieldset class="set-row">
      <legend>${esc(label)}</legend>
      <div class="set-options">${items}</div>
    </fieldset>`;
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, ARENA_SOURCE, t } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const copy = SETTINGS_COPY[lang];
  const controls = SHELL_I18N.controls;
  const sep = lang === "zh" ? "：" : ": ";

  const sections = [
    { id: "ai", title: copy.aiTitle, body: `<p>${esc(copy.aiBody)}</p>` },
    {
      id: "install",
      title: copy.pwaTitle,
      body: `
        <p><strong>${esc(copy.pwaIosLabel)}</strong>${sep}${esc(copy.pwaIosDesc)}</p>
        <p><strong>${esc(copy.pwaAndroidLabel)}</strong>${sep}${esc(copy.pwaAndroidDesc)}</p>`,
    },
    {
      id: "source",
      title: copy.sourceTitle,
      body: `
        <p>${esc(copy.scheduleBody)}</p>
        <p><a class="set-link" href="${esc(ARENA_SOURCE.url)}" target="_blank" rel="noopener noreferrer">${esc(t(ARENA_SOURCE.attribution, lang))}</a></p>
        <p>${esc(copy.logosBody)}</p>`,
    },
  ];
  const sectionsHtml = sections
    .map(
      ({ id, title, body }) => `
        <details class="set-about" id="about-${id}">
          <summary>
            <h3>${esc(title)}</h3>
            <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          </summary>
          <div class="set-about-body">${body}</div>
        </details>`
    )
    .join("");

  container.innerHTML = `
    <div class="settings-page">
    <div class="page-head">
      <h1 class="page-title">${esc(t(SHELL_I18N.nav.settings, lang))}</h1>
    </div>
    <div class="settings-body">
      <section class="block set-app">
        <img src="./icons/icon-192.png" width="72" height="72" alt="" />
        <div>
          <h2 class="block-title">${esc(SHELL_I18N.siteName)}</h2>
          <p>${ctx.i18n.phraseHtml(copy.intro, lang)}</p>
        </div>
      </section>
      <section class="block set-group">
        ${choiceHtml(
          esc,
          "site-lang",
          t(controls.language, lang),
          [
            { value: "zh", text: "繁體中文", langAttr: "zh-Hant" },
            { value: "en", text: "English", langAttr: "en" },
          ],
          lang
        )}
        ${choiceHtml(
          esc,
          "site-theme",
          t(controls.appearance, lang),
          [
            { value: "light", text: t(controls.themeLight, lang) },
            { value: "dark", text: t(controls.themeDark, lang) },
            { value: "auto", text: t(controls.themeAuto, lang) },
          ],
          ctx.themeMode
        )}
        <div class="set-row" id="last-update"><span>${esc(t(controls.lastUpdate, lang))}</span><span class="set-value"></span></div>
      </section>
      <section class="block set-group">
        <h2 class="block-title set-group-title">${esc(copy.aboutTitle)}</h2>
        ${sectionsHtml}
      </section>
    </div>
    </div>
  `;

  // 更新時間來自每日精選：不等它讀完，網路慢時也能先換語言和外觀
  ctx.fetchData("brief").then((brief) => {
    if (ctx.isStale()) return;
    const row = container.querySelector("#last-update");
    const updatedAt = ctx.i18n.formatUpdatedAt(brief?.generated_at, lang);
    if (updatedAt) row.querySelector(".set-value").textContent = updatedAt;
    else row.hidden = true;
  });
}
