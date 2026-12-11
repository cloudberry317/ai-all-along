const ABOUT_COPY = {
  zh: {
    introTitle: "這是什麼網站",
    introBody:
      "AI All Along 是一個會自動更新 AI 最新開發資訊的網站，讓沒時間研究 AI 的人隨時能了解現況，不必到處翻找消息。",
    guideTitle: "各頁怎麼看",
    guideItems: [
      {
        navKey: "home",
        desc: "精簡版入口，放本週焦點、今天前 3 則每日精選、聊天排行前 5 名，以及這週新加入的產品與術語。",
      },
      {
        navKey: "brief",
        desc: "每天台灣時間 07:00 更新，挑出最多 10 則重要新聞條目，並可依 7 個新聞類別篩選。",
      },
      {
        navKey: "ranking",
        desc: "每週更新，整理 Arena 的 5 張排行類別（聊天、AI 代理、做網頁、畫圖、影片）。其中「做網頁」（Web Apps）比的是請 AI 用一句話做出網頁或小 App、看誰做得好，不是一般寫程式；AI 自己動手寫程式看「AI 代理」。",
      },
      {
        navKey: "tools",
        desc: "依公司分組看各家模型與產品，可依產品類型篩選，也能切到「比較」直接對照同類主流產品。",
      },
      {
        navKey: "terms",
        desc: "用白話解釋現在 AI 時代常見的新名詞，附上「是什麼」、「誰會用到」與「一個例子」。",
      },
    ],
    pwaTitle: "加到手機主畫面",
    pwaIosLabel: "iPhone（Safari）",
    pwaIosDesc: "點底部「分享」圖示，選擇「加入主畫面」。",
    pwaAndroidLabel: "Android（Chrome）",
    pwaAndroidDesc: "點右上角選單，選擇「加到主畫面」或「安裝應用程式」。",
    sourceTitle: "更新頻率與資料出處",
    scheduleBody:
      "每日精選每天台灣時間 07:00 自動更新一次，若當天更新失敗會保留前一天的內容並清楚標出日期。模型排行每週更新。",
  },
  en: {
    introTitle: "What this site is",
    introBody:
      "AI All Along automatically updates with the latest AI developments so anyone—even without time to follow AI closely—can stay up to date at a glance.",
    guideTitle: "How to read each page",
    guideItems: [
      {
        navKey: "home",
        desc: "A compact entry view with weekly Highlights, today's top 3 Daily Picks, Chat Top 5 Rankings, and newly added apps or terms.",
      },
      {
        navKey: "brief",
        desc: "Updated daily at 07:00 (Taipei time) with up to 10 curated news items, filterable by 7 news categories.",
      },
      {
        navKey: "ranking",
        desc: "Updated weekly from Arena across 5 ranking categories (Chat, Agents, Web Apps, Images, Video). Note that Web Apps tests building a web page or small app from one prompt—not general coding (see Agents for autonomous multi-step coding).",
      },
      {
        navKey: "tools",
        desc: "Browse each company's Models and Apps, filter by app type, or switch to Compare for side-by-side comparisons of mainstream apps.",
      },
      {
        navKey: "terms",
        desc: "Plain-language explanations of essential AI terms—what it is, who uses it, and one concrete example.",
      },
    ],
    pwaTitle: "Add to Home Screen",
    pwaIosLabel: "iPhone (Safari)",
    pwaIosDesc: "Tap Share at the bottom, then choose Add to Home Screen.",
    pwaAndroidLabel: "Android (Chrome)",
    pwaAndroidDesc: "Open the top-right menu, then choose Add to Home screen or Install app.",
    sourceTitle: "Schedule & Attribution",
    scheduleBody:
      "Daily Picks updates daily at 07:00 (Taipei time); if an update fails, the previous day's edition remains visible with its date clearly marked. Rankings updates weekly.",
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
      <section class="about-sec">
        <h2>${esc(copy.introTitle)}</h2>
        <p>${esc(copy.introBody)}</p>
      </section>
      <section class="about-sec">
        <h2>${esc(copy.guideTitle)}</h2>
        <ul>${guideHtml}</ul>
      </section>
      <section class="about-sec">
        <h2>${esc(copy.pwaTitle)}</h2>
        <p><strong>${esc(copy.pwaIosLabel)}</strong>${sep}${esc(copy.pwaIosDesc)}</p>
        <p><strong>${esc(copy.pwaAndroidLabel)}</strong>${sep}${esc(copy.pwaAndroidDesc)}</p>
      </section>
      <section class="about-sec">
        <h2>${esc(copy.sourceTitle)}</h2>
        <p>${esc(copy.scheduleBody)}</p>
        <p><a class="about-link" href="${esc(ARENA_SOURCE.url)}" target="_blank" rel="noopener noreferrer">${esc(t(ARENA_SOURCE.attribution, lang))}</a></p>
      </section>
    </div>
  `;
}
