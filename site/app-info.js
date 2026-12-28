/** 公司頁和產品比較共用：產品的小字和官方網站連結。 */
import { escapeHtml, sanitizeHttpUrl, taiwanNote } from "./i18n.js";

const OFFICIAL_SITE = { zh: "官方網站", en: "Official site" };

/** 名稱下面的小灰字後面接「・台灣未開放」；能用的產品不寫。 */
export function withTaiwanHtml(text, app, lang) {
  return escapeHtml([text, taiwanNote(app, lang)].filter(Boolean).join(lang === "zh" ? "・" : " · "));
}

/** 官方網站：只有資料裡有官方網址的產品才顯示；開新分頁。 */
export function siteLinkHtml(app, lang, className = "site-link") {
  const url = sanitizeHttpUrl(app?.url);
  return url && url.startsWith("https://")
    ? `<a class="${className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${OFFICIAL_SITE[lang]}<span class="sr-only"> ${escapeHtml(app.name)}</span></a>`
    : "";
}
