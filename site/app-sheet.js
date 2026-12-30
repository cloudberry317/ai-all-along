/** 產品的細節視窗：首頁、公司頁和產品比較都打開這一個，內容才會一樣。 */
import { appTypeName, escapeHtml, sanitizeHttpUrl, taiwanNote } from "./i18n.js";
import { sheetHeadHtml } from "./sheet.js";

const COPY = {
  zh: { newMark: "新", recentUpdates: "最近更新", pricing: "價格", platforms: "支援平台" },
  en: { newMark: "New", recentUpdates: "Recent updates", pricing: "Pricing", platforms: "Platforms" },
};

const OFFICIAL_SITE = { zh: "官方網站", en: "Official site" };

/** 名稱下面的小灰字後面接「・台灣未開放」；能用的產品不寫。 */
function withTaiwanHtml(text, app, lang) {
  return escapeHtml([text, taiwanNote(app, lang)].filter(Boolean).join(lang === "zh" ? "・" : " · "));
}

/** 官方網站：只有資料裡有官方網址的產品才顯示；開新分頁。 */
function siteLinkHtml(app, lang, className) {
  const url = sanitizeHttpUrl(app?.url);
  return url && url.startsWith("https://")
    ? `<a class="${className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${OFFICIAL_SITE[lang]}<span class="sr-only"> ${escapeHtml(app.name)}</span></a>`
    : "";
}

/** 產品名稱下面的公司；公司和產品同名時（例如 Perplexity）改寫類型，不重複一次名稱。 */
export function appCompanyText(app, company, lang) {
  return company.company === app.name ? appTypeName(app.type, lang) : company.company;
}

/** 介紹、價格、支援平台、最近更新、官方網站。sub 是名稱下面的小字：公司頁寫類型，產品比較寫公司。 */
export function appSheetHtml(ctx, a, { companyId, sub }) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { t, spaced, phraseHtml, formatShortDate, sanitizeHttpUrl, pricingName, platformsText, escapeHtml: esc } = ctx.i18n;
  const { logoSvg, appLogoKey, PLATFORM_ICONS } = ctx.brand;
  const copy = COPY[lang];

  /** 最近更新的日期；不是今年的帶年份，中文在年份後面換行才放得下。 */
  const updateDateHtml = (date) => {
    const year = String(date ?? "").slice(0, 4);
    const day = esc(formatShortDate(date, lang));
    if (year === String(new Date().getFullYear())) return day;
    return lang === "zh" ? `${esc(year)}/<wbr>${day}` : `${day}, ${esc(year)}`;
  };

  const updates = Array.isArray(a.updates) ? a.updates.filter((u) => t(u?.title, lang)) : [];
  const updateHtml = (u) => {
    const url = sanitizeHttpUrl(u.url);
    const row = `<time datetime="${esc(u.date)}">${updateDateHtml(u.date)}</time><span>${esc(spaced(t(u.title, lang)))}</span>`;
    return `<li>${url ? `<a class="update-row" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${row}</a>` : `<div class="update-row">${row}</div>`}</li>`;
  };
  const price = pricingName(a.pricing, lang);
  const platforms = Array.isArray(a.platforms) ? a.platforms.filter(Boolean) : [];
  const platformHtml = (p) => `<li>${PLATFORM_ICONS[p] ?? ""}<span>${phraseHtml(platformsText([p], lang), lang)}</span></li>`;
  const factsHtml = [
    price && `<div class="fact-price"><dt>${esc(copy.pricing)}</dt><dd>${esc(price)}</dd></div>`,
    platforms.length && `<div><dt class="sr-only">${esc(copy.platforms)}</dt><dd><ul class="fact-platforms">${platforms.map(platformHtml).join("")}</ul></dd></div>`,
  ].filter(Boolean).join("");
  return `
    ${sheetHeadHtml(logoSvg(appLogoKey(a.id, a.owner ?? companyId), a.name), `${esc(a.name)}${a.is_new === true ? ` <span class="new-mark">${esc(copy.newMark)}</span>` : ""}`, withTaiwanHtml(sub, a, lang), lang)}
    <p class="sheet-desc">${esc(spaced(t(a.blurb, lang)))}</p>
    ${factsHtml ? `<dl class="sheet-facts">${factsHtml}</dl>` : ""}
    ${updates.length ? `<h3 class="block-title">${esc(copy.recentUpdates)}</h3><ul class="sheet-updates">${updates.map(updateHtml).join("")}</ul>` : ""}
    ${siteLinkHtml(a, lang, "pill-link")}`;
}
