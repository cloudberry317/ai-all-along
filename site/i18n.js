/**
 * Shared bilingual dictionary (zh-Hant / en) and formatting helpers
 * Strictly follows GLOSSARY.md and docs/data-format.md.
 */

export const SHELL_I18N = {
  siteName: "AI All Along",
  nav: {
    home: { zh: "首頁", en: "Home" },
    brief: { zh: "每日精選", en: "Daily Picks" },
    ranking: { zh: "模型排行", en: "Rankings" },
    tools: { zh: "公司", en: "Companies" },
    compare: { zh: "產品比較", en: "Compare" },
    settings: { zh: "設定", en: "Settings" },
  },
  navAria: {
    primary: { zh: "主要導覽", en: "Primary navigation" },
    mobile: { zh: "行動版導覽", en: "Mobile navigation" },
    skipToContent: { zh: "跳至主要內容", en: "Skip to main content" },
  },
  controls: {
    language: { zh: "語言", en: "Language" },
    appearance: { zh: "外觀", en: "Appearance" },
    lastUpdate: { zh: "上次更新", en: "Last updated" },
    themeAuto: { zh: "跟隨系統", en: "System" },
    themeLight: { zh: "淺色", en: "Light" },
    themeDark: { zh: "深色", en: "Dark" },
  },
  loading: {
    zh: "載入中",
    en: "Loading",
  },
  comingSoon: {
    zh: "準備中",
    en: "Coming soon",
  },
  loadFailed: {
    zh: "讀不到內容。請確認網路後按「更新」。",
    en: "Couldn't load this. Check your connection, then select Refresh.",
  },
  refresh: {
    button: { zh: "更新", en: "Refresh" },
    aria: { zh: "更新，抓網站上最新的內容", en: "Refresh to get the latest published content" },
    updatedAt: { zh: "{when} 更新", en: "Updated {when}" },
    refreshing: { zh: "更新中…", en: "Refreshing…" },
    updated: { zh: "已換上新內容", en: "New content loaded" },
    current: { zh: "已經是最新內容", en: "Already up to date" },
    failed: { zh: "連不上，請稍後再試", en: "Couldn't connect. Try again later" },
  },
};

export const CATEGORIES = [
  { id: "products", zh: "產品功能", en: "Products" },
  { id: "models", zh: "模型", en: "Models" },
  { id: "safety-policy", zh: "安全政策", en: "Safety & Policy" },
  { id: "use-cases", zh: "AI 應用", en: "Use Cases" },
  { id: "companies", zh: "公司動態", en: "Companies" },
  { id: "chips-compute", zh: "晶片算力", en: "Chips & Compute" },
  { id: "funding", zh: "融資投資", en: "Funding" },
];

export const APP_TYPES = [
  { id: "chat", zh: "聊天助理", en: "Chat" },
  { id: "assistant", zh: "個人助理", en: "Assistant" },
  { id: "coding", zh: "程式開發", en: "Coding" },
  { id: "work", zh: "辦公助手", en: "Work" },
  { id: "research", zh: "搜尋研究", en: "Research" },
  { id: "creative", zh: "影像創作", en: "Creative" },
];

export const PRICING_LABELS = {
  free: { zh: "提供免費版", en: "Free plan" },
  paid: { zh: "付費", en: "Paid" },
};

export const PLATFORM_LABELS = {
  web: { zh: "網頁版", en: "Web" },
  mobile: { zh: "手機 App", en: "Mobile" },
  desktop: { zh: "電腦版", en: "Desktop" },
  mac: { zh: "電腦版（限 Mac）", en: "Desktop (Mac only)" },
  terminal: { zh: "終端機", en: "Terminal" },
  "in-app": { zh: "內建於其他 App", en: "Built into other apps" },
};

export const BOARD_NAMES = {
  chat: { zh: "聊天", en: "Chat" },
  agents: { zh: "AI 代理", en: "Agents" },
  coding: { zh: "網頁製作", en: "Web Apps" },
  images: { zh: "圖像生成", en: "Images" },
  video: { zh: "影片生成", en: "Video" },
};

export const SOURCE_NAMES = {
  openai: "OpenAI",
  google: "Google Blog",
  "google-deepmind": "Google DeepMind",
  anthropic: "Anthropic",
  "techcrunch-ai": "TechCrunch AI",
  "the-verge-ai": "The Verge AI",
  "ars-technica-ai": "Ars Technica AI",
  "mit-tech-review-ai": "MIT Technology Review AI",
  ithome: "iThome",
};

export const ARENA_SOURCE = {
  url: "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
  label: { zh: "資料來源：Arena", en: "Source: Arena" },
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
};

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function t(value, lang = "zh") {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    return value[lang] ?? value.zh ?? value.en ?? "";
  }
  return String(value);
}

export function formatDate(isoDate, lang = "zh") {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return typeof isoDate === "string" ? isoDate : "";
  }
  const [y, m, d] = isoDate.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return isoDate;
  if (lang === "zh") return `${y} 年 ${m} 月 ${d} 日`;
  return `${EN_MONTHS[m - 1]} ${d}, ${y}`;
}

const WEEKDAYS = {
  zh: ["日", "一", "二", "三", "四", "五", "六"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

/** 不寫年份的日期：「12 月 19 日」/「Dec 19」。 */
export function formatMonthDay(isoDate, lang = "zh") {
  const m = typeof isoDate === "string" ? /^\d{4}-(\d{2})-(\d{2})$/.exec(isoDate) : null;
  if (!m) return "";
  return lang === "zh" ? `${+m[1]} 月 ${+m[2]} 日` : `${EN_MONTHS[m[1] - 1]} ${+m[2]}`;
}

/** 清單窄的地方用：「2026-12-19」→「12/19」/「Dec 19」。 */
export function formatShortDate(isoDate, lang = "zh") {
  return lang === "zh" ? String(isoDate ?? "").slice(5).split("-").map(Number).join("/") : formatMonthDay(isoDate, lang);
}

/** 封面用的日期：「12 月 25 日 星期五」/「Friday, Dec 25」。 */
export function formatCoverDate(isoDate, lang = "zh") {
  const m = typeof isoDate === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate) : null;
  if (!m) return "";
  const [y, mo, d] = m.slice(1).map(Number);
  const weekday = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return lang === "zh"
    ? `${mo} 月 ${d} 日 星期${WEEKDAYS.zh[weekday]}`
    : `${WEEKDAYS.en[weekday]}, ${EN_MONTHS[mo - 1]} ${d}`;
}

/** 中文和英數字之間補一個空格（來源文字有時沒有），標題比較好讀。 */
export function spaced(text) {
  return String(text ?? "")
    .replace(/([\u3400-\u9fff])([A-Za-z0-9])/g, "$1 $2")
    .replace(/([A-Za-z0-9%])([\u3400-\u9fff])/g, "$1 $2");
}

/**
 * 中文標題只在詞和詞之間換行（搭配 CSS word-break: keep-all），不會把「全雙工」拆成兩行。
 * 回傳已跳脫的 HTML。瀏覽器不支援斷詞時照一般規則換行。
 */
export function phraseHtml(text, lang = "zh") {
  const value = spaced(text);
  // 「GPT-Live-1.2」這類帶數字的名稱不在連字號處斷行
  const latin = (run) =>
    escapeHtml(run).replace(/[A-Za-z0-9.]+(?:-[A-Za-z0-9.]+)+/g, (name) =>
      /\d/.test(name) && name.length <= 16 ? `<span class="keep">${name}</span>` : name
    );
  if (lang !== "zh" || typeof Intl.Segmenter !== "function") return latin(value);
  const words = new Intl.Segmenter("zh-Hant", { granularity: "word" });
  // 斷詞器會拆開、但不該拆成兩行的詞
  const keep = (html) => html.replace(/人工<wbr>智慧/g, "人工智慧").replace(/生成<wbr>式/g, "生成式").replace(/詳<wbr>見/g, "詳見");
  return value.replace(/[\u3400-\u9fff]+|[^\u3400-\u9fff]+/g, (run) =>
    /^[\u3400-\u9fff]/.test(run) ? keep([...words.segment(run)].map((w) => w.segment).join("<wbr>")) : latin(run)
  );
}

/** 和一週前比的名次變化。回傳 { cls, html }，箭頭另附文字給螢幕閱讀器。 */
export function rankDelta(model, lang = "zh") {
  const previous = model?.previous_rank;
  if (previous === null || previous === undefined) {
    return { cls: "new", html: lang === "zh" ? "新上榜" : "New" };
  }
  const diff = Number(previous) - Number(model.rank);
  if (!Number.isFinite(diff) || diff === 0) {
    return { cls: "same", html: `<span aria-hidden="true">–</span><span class="sr-only">${lang === "zh" ? "持平" : "No change"}</span>` };
  }
  const n = Math.abs(diff);
  const spoken = lang === "zh" ? `${diff > 0 ? "上升" : "下降"} ${n} 名` : `${diff > 0 ? "Up" : "Down"} ${n}`;
  return {
    cls: diff > 0 ? "up" : "down",
    html: `<span aria-hidden="true">${diff > 0 ? "▲" : "▼"}${n}</span><span class="sr-only">${spoken}</span>`,
  };
}

/** 「GPT-6.3 Astra (Max)」→ 名稱「GPT-6.3 Astra」和設定「Max」。 */
export function splitModelName(name) {
  const m = /^(.*?)\s*\(([^()]+)\)$/.exec(String(name ?? ""));
  return m ? { base: m[1], setting: m[2] } : { base: String(name ?? ""), setting: "" };
}

/**
 * 名稱括號裡的思考程度，例如「Max」。只有這三張排行的括號是思考程度；
 * 圖像和影片排行的括號是畫質、解析度等設定，回傳空字串。
 */
export function thinkingLevel(name, boardId) {
  if (!["agents", "chat", "coding"].includes(boardId)) return "";
  const { setting } = splitModelName(name);
  return /^((?:x|extra)?[ -]?high|max|medium|low|minimal|thinking([ -]\w+)?)$/i.test(setting) ? setting : "";
}

/** UTC 時間 → 台灣時間的「今天 10:46」「昨天 10:46」「12 月 23 日 10:46」；格式不對回傳空字串。 */
export function formatUpdatedAt(isoDateTime, lang = "zh", now = new Date()) {
  const d = typeof isoDateTime === "string" ? new Date(isoDateTime) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const parts = (value) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(value).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  const p = parts(d);
  const dayNumber = (x) => Date.UTC(Number(x.year), Number(x.month) - 1, Number(x.day)) / 86400000;
  const daysAgo = dayNumber(parts(now)) - dayNumber(p);
  const time = `${p.hour}:${p.minute}`;
  if (daysAgo === 0) return lang === "zh" ? `今天 ${time}` : `today ${time}`;
  if (daysAgo === 1) return lang === "zh" ? `昨天 ${time}` : `yesterday ${time}`;
  return lang === "zh"
    ? `${Number(p.month)} 月 ${Number(p.day)} 日 ${time}`
    : `${EN_MONTHS[Number(p.month) - 1]} ${Number(p.day)}, ${time}`;
}

/** 只接受 http(s) 網址，其他回傳 null。 */
export function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

export function catName(catId, lang = "zh") {
  const found = CATEGORIES.find((c) => c.id === catId);
  return found ? found[lang] : catId;
}

export function appTypeName(typeId, lang = "zh") {
  const found = APP_TYPES.find((a) => a.id === typeId);
  return found ? found[lang] : typeId;
}

/** 官方還沒開放台灣使用的產品才有字。 */
export function taiwanNote(app, lang = "zh") {
  if (app?.taiwan !== false) return "";
  return lang === "zh" ? "台灣未開放" : "Not in Taiwan yet";
}

export function pricingName(pricingId, lang = "zh") {
  const found = PRICING_LABELS[pricingId];
  return found ? found[lang] : pricingId;
}

export function platformsText(platforms, lang = "zh") {
  const sep = lang === "zh" ? "、" : ", ";
  return (platforms || [])
    .map((p) => (PLATFORM_LABELS[p] ? PLATFORM_LABELS[p][lang] : p))
    .join(sep);
}

export function sourceName(sourceId) {
  return SOURCE_NAMES[sourceId] || sourceId;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** 每張排行在比什麼。 */
export const BOARD_NOTES = {
  agents: { zh: "比誰能自己完成多步驟的工作", en: "Best at multi-step work" },
  chat: { zh: "大眾投票，比誰的回答較好", en: "Public votes: best answers" },
  coding: { zh: "大眾投票，比誰做的網頁較好", en: "Public votes: best web pages" },
  images: { zh: "大眾投票，比誰畫的圖較好", en: "Public votes: best images" },
  video: { zh: "大眾投票，比誰做的影片較好", en: "Public votes: best videos" },
};

/** 排行資料的出處。授權（CC BY 4.0）要求寫出來源、授權連結和改過什麼。 */
export function arenaCreditHtml(lang, sourceUrl = ARENA_SOURCE.url) {
  const link = (href, text) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  const arena = link(sourceUrl, "Arena");
  const license = link(ARENA_SOURCE.licenseUrl, lang === "zh" ? "CC BY 4.0 授權" : "CC BY 4.0");
  return lang === "zh"
    ? `排行資料來自 ${arena}（lmarena.ai），採用 ${license}；名次由本站重排。`
    : `Ranking data from ${arena} (lmarena.ai), licensed under ${license}. Ranks renumbered by this site.`;
}
