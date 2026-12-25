const ABOUT_COPY = {
  zh: {
    introTitle: "關於本站",
    introBody:
      "AI All Along 是一個會自動更新 AI 最新開發資訊的網站，讓沒有時間研究 AI 的人也能掌握現況。",
    aiTitle: "內容如何產生",
    aiBody:
      "新聞由 AI 依來源提供的標題與簡介撰寫，再由 AI 對照同一份資料審查，沒有讀完整篇原文，也沒有人工逐則確認，仍可能有誤。產品介紹、模型定位與名詞解釋由 AI 依官方資料撰寫，經網站負責人同意後才上線。重要資訊請以原文為準。",
    guideTitle: "各頁內容",
    guideItems: [
      {
        navKey: "home",
        desc: "當天頭條與其他精選、AI 代理排行前 5 名、本週焦點，以及本週新增的產品與名詞。",
      },
      {
        navKey: "brief",
        desc: "每天早上更新，最多 10 則，可依 7 個新聞類別篩選；頁面下方是本週焦點。",
      },
      {
        navKey: "ranking",
        desc: "每週更新，分為 AI 代理、聊天、網頁製作、圖像生成、影片生成 5 張排行，資料來自 Arena。",
      },
      {
        navKey: "tools",
        desc: "依公司介紹模型與產品，可依產品類型篩選，或切換到「比較」對照同類產品。",
      },
      {
        navKey: "terms",
        desc: "解釋常見的 AI 名詞，附上定義、適用對象與應用實例。",
      },
    ],
    pwaTitle: "安裝至手機主畫面",
    pwaIosLabel: "iPhone（Safari）",
    pwaIosDesc: "點底部「分享」圖示，選擇「加入主畫面」。",
    pwaAndroidLabel: "Android（Chrome）",
    pwaAndroidDesc: "點右上角選單，選擇「加到主畫面」或「安裝應用程式」。",
    sourceTitle: "更新頻率與資料來源",
    scheduleBody:
      "每日精選每天早上更新；若當天更新失敗，會保留前一天的內容並標示日期。模型排行每週一更新；產品介紹與名詞解釋有變動時更新。按「更新」可以取得網站上最新發布的內容。",
  },
  en: {
    introTitle: "What this site is",
    introBody:
      "AI All Along automatically updates with the latest AI developments so anyone—even without time to follow AI closely—can stay up to date at a glance.",
    aiTitle: "How the content is made",
    aiBody:
      "AI writes the news from the headline and short description each source provides, and a second AI pass checks it against the same text. Neither reads the full article and no person reviews each story, so mistakes are possible. App introductions, model descriptions and definitions are written by AI from official sources and go live after the site owner approves them. For anything important, rely on the original source.",
    guideTitle: "How to read each page",
    guideItems: [
      {
        navKey: "home",
        desc: "The day's lead story and other picks, the top 5 AI agent models, the week's Highlights, and any new apps or terms.",
      },
      {
        navKey: "brief",
        desc: "Updated every morning (Taipei time) with up to 10 stories you can filter by 7 categories. The week's Highlights are below them.",
      },
      {
        navKey: "ranking",
        desc: "Updated weekly from Arena, with 5 boards: Agents, Chat, Web Apps, Images and Video.",
      },
      {
        navKey: "tools",
        desc: "Browse each company's Models and Apps, filter by app type, or switch to Compare for side-by-side comparisons of mainstream apps.",
      },
      {
        navKey: "terms",
        desc: "Common AI terms, each with a definition, who it is relevant to, and an example.",
      },
    ],
    pwaTitle: "Add to Home Screen",
    pwaIosLabel: "iPhone (Safari)",
    pwaIosDesc: "Tap Share at the bottom, then choose Add to Home Screen.",
    pwaAndroidLabel: "Android (Chrome)",
    pwaAndroidDesc: "Open the top-right menu, then choose Add to Home screen or Install app.",
    sourceTitle: "Schedule & Attribution",
    scheduleBody:
      "Daily Picks are updated every morning (Taipei time). If an update fails, the previous day's edition stays up with its date. Rankings are updated every Monday; app introductions and definitions are updated when something changes. Select Refresh to get the latest published content.",
  },
};

export async function render(_container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, ARENA_SOURCE, t } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const copy = ABOUT_COPY[lang];
  const sep = lang === "zh" ? "：" : ": ";

  const guideHtml = copy.guideItems
    .map((item) => {
      const label = t(SHELL_I18N.nav[item.navKey], lang);
      return `<li><strong>${esc(label)}</strong>${sep}${esc(item.desc)}</li>`;
    })
    .join("");

  return `
    <div class="page-head">
      <h1 class="page-title">${esc(t(SHELL_I18N.nav.about, lang))}</h1>
    </div>
    <div class="about-body">
      <section class="block about-sec">
        <h2 class="block-title">${esc(copy.introTitle)}</h2>
        <p>${esc(copy.introBody)}</p>
      </section>
      <section class="block about-sec">
        <h2 class="block-title">${esc(copy.aiTitle)}</h2>
        <p>${esc(copy.aiBody)}</p>
      </section>
      <section class="block about-sec about-wide">
        <h2 class="block-title">${esc(copy.guideTitle)}</h2>
        <ul>${guideHtml}</ul>
      </section>
      <section class="block about-sec">
        <h2 class="block-title">${esc(copy.pwaTitle)}</h2>
        <p><strong>${esc(copy.pwaIosLabel)}</strong>${sep}${esc(copy.pwaIosDesc)}</p>
        <p><strong>${esc(copy.pwaAndroidLabel)}</strong>${sep}${esc(copy.pwaAndroidDesc)}</p>
      </section>
      <section class="block about-sec">
        <h2 class="block-title">${esc(copy.sourceTitle)}</h2>
        <p>${esc(copy.scheduleBody)}</p>
        <p><a class="about-link" href="${esc(ARENA_SOURCE.url)}" target="_blank" rel="noopener noreferrer">${esc(t(ARENA_SOURCE.attribution, lang))}</a></p>
      </section>
    </div>
  `;
}
