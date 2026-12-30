/**
 * 公司圖示、封面配色與封面圖案。
 * 封面主角是新聞標題裡的公司；標題沒有提到認得的公司時，改用新聞類別的圖案。
 */
import { LOGOS, LOGO_SHAPES } from "./logos.js";

/**
 * 排行資料的 organization（Arena 的小寫代號）→ 顯示名稱與圖示。沒列到的顯示原本的代號。
 */
const ORGANIZATIONS = {
  openai: { name: "OpenAI", logo: "openai" },
  google: { name: "Google", logo: "gemini" },
  anthropic: { name: "Anthropic", logo: "claude" },
  meta: { name: "Meta", logo: "meta" },
  xai: { name: "SpaceXSI (xAI)", logo: "xai" },
  microsoft: { name: "Microsoft", logo: "microsoft" },
  "microsoft-ai": { name: "Microsoft", logo: "microsoft" },
  bytedance: { name: "ByteDance", logo: "bytedance" },
  alibaba: { name: "Alibaba", logo: "alibaba" },
  kling: { name: "Kling", logo: "kling" },
  skyreel: { name: "SkyReels", logo: "skyreel" },
  deepseek: { name: "DeepSeek", logo: "deepseek" },
  mistral: { name: "Mistral", logo: "mistral" },
  moonshot: { name: "Moonshot AI", logo: "kimi" },
  amazon: { name: "Amazon", logo: "amazon" },
  nvidia: { name: "NVIDIA", logo: "nvidia" },
  perplexity: { name: "Perplexity", logo: "perplexity" },
  cognition: { name: "Cognition", logo: "devin" },
  adobe: { name: "Adobe", logo: "adobe" },
  midjourney: { name: "Midjourney", logo: "midjourney" },
  canva: { name: "Canva", logo: "canva" },
};

/** 公司與產品清單的產品 id → 圖示。沒列到的用公司圖示。 */
const APP_LOGOS = {
  chatgpt: "openai",
  codex: "codex",
  dots: "dots",
  claude: "claude",
  "claude-code": "claudecode",
  "claude-duet": "claudeduet",
  gemini: "gemini",
  antigravity: "antigravity",
  notebooklm: "notebooklm",
  "meta-ai": "metaai",
  muse: "muse",
  "grok-app": "xai",
  "grok-bot": "grokbot",
  "deepseek-chat": "deepseek",
  copilot: "copilot",
  "github-copilot": "githubcopilot",
  perplexity: "perplexity",
  flow: "googleflow",
  "ai-mode": "google",
  comet: "comet",
  canva: "canva",
  "grok-build": "grokbuild",
  firefly: "firefly",
  midjourney: "midjourney",
};

/** 原圖四周留白特別多，或自己帶底色方塊的圖示：調整取景範圍，讓它看起來和其他圖示一樣大。 */
const LOGO_VIEW = {
  codex: [2.5, 2.5, 19, 19],
  claudeduet: [-1.5, -1.5, 27, 27],
  gemini: [1, 1, 22, 22],
  grokbot: [1, 1, 22, 22],
};

/** 圖案左邊離圖框有空白的圖示：看得到的左緣在 x 多少。靠左排列時從這裡開始畫，才會和下面的字切齊。 */
const LOGO_LEFT = { codex: 3, claudeduet: 0, gemini: 1, grokbot: 1.6, metaai: 0.6, microsoft: 2, perplexity: 1.5 };

/** Claude Duet 的方塊幾乎是白色，在白色區塊上看不見邊：加一圈淡框。 */
const TILE_EDGE = `<rect x=".4" y=".4" width="23.2" height="23.2" rx="5.2" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width=".8"/>`;

/** 封面配色：bg 底色、art 圖案、ink 文字。文字和底色的對比都在 4.5 以上。 */
const PALETTES = {
  openai: { bg: "#A8E6C9", art: "#0B5A44", ink: "#06281D" },
  claude: { bg: "#DE7F5F", art: "#FFF4EA", ink: "#2B1009" },
  gemini: { bg: "#2B56E3", art: "#E4EDFF", ink: "#FFFFFF" },
  google: { bg: "#FBC52B", art: "#1E48C8", ink: "#1C1503" },
  meta: { bg: "#7CC8FF", art: "#0A37C9", ink: "#06183F" },
  microsoft: { bg: "#6B2C91", art: "#FFE9B8", ink: "#FFFFFF" },
  xai: { bg: "#17181C", art: "#FFFFFF", ink: "#FFFFFF" },
  adobe: { bg: "#D3261B", art: "#FFF0E6", ink: "#FFFFFF" },
  deepseek: { bg: "#3B49D8", art: "#E6EAFF", ink: "#FFFFFF" },
  perplexity: { bg: "#8ADBD8", art: "#0D4B52", ink: "#04282C" },
  amazon: { bg: "#FFA62E", art: "#1B2533", ink: "#1F1303" },
  nvidia: { bg: "#8CCB1F", art: "#173300", ink: "#122600" },
  apple: { bg: "#E3E4E8", art: "#17181C", ink: "#17181C" },
  mistral: { bg: "#FF7A2E", art: "#FFF1C9", ink: "#2B0C00" },
  devin: { bg: "#123B7A", art: "#4FD9B8", ink: "#FFFFFF" },
  midjourney: { bg: "#24344F", art: "#F4E9D2", ink: "#FFFFFF" },
  products: { bg: "#E7A8F2", art: "#5A1277", ink: "#2C0740" },
  models: { bg: "#4B2BC4", art: "#FFD84A", ink: "#FFFFFF" },
  "safety-policy": { bg: "#C6DE5C", art: "#1F4A12", ink: "#142B0A" },
  "use-cases": { bg: "#BFD0FF", art: "#2A3FA0", ink: "#101B4D" },
  companies: { bg: "#FFD338", art: "#C7321E", ink: "#2A1604" },
  "chips-compute": { bg: "#201850", art: "#FF7CB6", ink: "#FFFFFF" },
  funding: { bg: "#E3B23C", art: "#17402B", ink: "#1F1603" },
};

/** 新聞類別的圖案（自己畫的 24×24 外形）。 */
const CATEGORY_SHAPES = {
  // 四格 App 圖示
  products: ["M4.5 2h4A2.5 2.5 0 0 1 11 4.5v4A2.5 2.5 0 0 1 8.5 11h-4A2.5 2.5 0 0 1 2 8.5v-4A2.5 2.5 0 0 1 4.5 2z", "M4.5 13h4a2.5 2.5 0 0 1 2.5 2.5v4A2.5 2.5 0 0 1 8.5 22h-4A2.5 2.5 0 0 1 2 19.5v-4A2.5 2.5 0 0 1 4.5 13z", "M15.5 13h4a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-2.5 2.5h-4a2.5 2.5 0 0 1-2.5-2.5v-4a2.5 2.5 0 0 1 2.5-2.5z", "M17.5 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z"],
  // 三層堆疊
  models: ["M12 1.5l10.5 5.5L12 12.5 1.5 7z", "M4.2 10.7L12 14.8l7.8-4.1 2.7 1.4L12 17.6 1.5 12.1z", "M4.2 15.8L12 19.9l7.8-4.1 2.7 1.4L12 22.7 1.5 17.2z"],
  "safety-policy": ["M12 1l9 3.5v7c0 6-4 9.5-9 11.5-5-2-9-5.5-9-11.5v-7zM10.6 15.8l6-6-1.7-1.7-4.3 4.3-1.9-1.9L7 12.2z"],
  "use-cases": ["M3 3h18a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 21 17h-8l-6 5v-5H3a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 3 3z"],
  companies: ["M2 22V9h6v13zM9.5 22V2h6v20zM17 22V12h5v10z"],
  "chips-compute": ["M6 6h12v12H6zM8 2h2v3H8zM14 2h2v3h-2zM8 19h2v3H8zM14 19h2v3h-2zM2 8h3v2H2zM2 14h3v2H2zM19 8h3v2h-3zM19 14h3v2h-3z"],
  funding: ["M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zM10.8 4.5v1.7c-2.2.3-3.7 1.7-3.7 3.6 0 2.1 1.5 3 4 3.6 1.9.5 2.6.8 2.6 1.7 0 .8-.7 1.3-1.9 1.3-1.3 0-2.2-.6-2.7-1.6l-2.2 1.2c.7 1.5 2.1 2.4 3.9 2.6v1.9h2.3v-1.9c2.3-.3 3.8-1.7 3.8-3.7 0-2.3-1.7-3.1-4.2-3.7-1.7-.4-2.4-.7-2.4-1.5 0-.7.6-1.2 1.7-1.2s1.8.5 2.3 1.3l2-1.3c-.7-1.2-1.8-2-3.2-2.2V4.5z"],
};

/** 新聞標題裡的名稱 → 圖示。產品名比公司名具體，所以有 Gemini 時不用 Google。 */
const TITLE_PATTERNS = [
  ["openai", /OpenAI|ChatGPT|\bGPT\b|\bCodex\b|\bSora\b/i],
  ["claude", /Claude|Anthropic/i],
  ["gemini", /\bGemini\b/i],
  ["google", /Google|DeepMind/i],
  ["meta", /\bMeta\b|\bMuse\b/],
  ["microsoft", /Microsoft|Copilot|微軟/i],
  ["xai", /\bGrok\b|\bxAI\b|\bSpaceXSI\b|\bCursor\b/],
  ["amazon", /Amazon|\bAWS\b|亞馬遜/i],
  ["nvidia", /NVIDIA|輝達/i],
  ["apple", /\bApple\b|蘋果/],
  ["adobe", /\bAdobe\b/i],
  ["deepseek", /DeepSeek/i],
  ["perplexity", /Perplexity/i],
  ["mistral", /\bMistral\b/i],
  ["devin", /\bDevin\b/],
  ["midjourney", /\bMidjourney\b/i],
];

/** 這則新聞標題最先提到哪家公司；沒有認得的就回傳 null。 */
export function newsLogo(item) {
  const title = `${item?.title?.zh ?? ""}\n${item?.title?.en ?? ""}`;
  const found = TITLE_PATTERNS.map(([key, pattern]) => ({ key, at: title.search(pattern) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (found.length === 0) return null;
  const first = found[0].key;
  return first === "google" && found.some((m) => m.key === "gemini") ? "gemini" : first;
}

function coverKey(item) {
  const logo = newsLogo(item);
  if (logo) return logo;
  return CATEGORY_SHAPES[item?.category] ? item.category : "models";
}

/** 放在 style="" 裡的封面底色和文字色。 */
export function coverStyle(item) {
  return paletteStyle(coverKey(item));
}

function paletteStyle(key) {
  const { bg, ink } = PALETTES[key];
  return `background-color:${bg};color:${ink}`;
}

/** 新聞主角的小圖示：公司原色圖示，或新聞類別圖案。 */
export function newsIcon(item) {
  const logo = newsLogo(item);
  return logo
    ? logoSvg(logo)
    : `<svg class="logo logo-category" viewBox="0 0 24 24" aria-hidden="true">${(CATEGORY_SHAPES[item?.category] || CATEGORY_SHAPES.models)
        .map((d) => `<path fill="currentColor" fill-rule="evenodd" d="${d}"/>`)
        .join("")}</svg>`;
}

/** 清單裡的小圖：素色底加圖示。 */
export function newsThumb(item) {
  return `<span class="thumb">${newsIcon(item)}</span>`;
}

/** 封面圖案：主角圖示放大，單色。 */
export function coverArt(item) {
  return paletteArt(coverKey(item));
}

function paletteArt(key) {
  const shape = (LOGO_SHAPES[key] || CATEGORY_SHAPES[key])
    .map((d) => `<path fill-rule="evenodd" d="${d}"/>`)
    .join("");
  return `<svg class="cover-art" viewBox="0 0 24 24" fill="${PALETTES[key].art}" aria-hidden="true">${shape}</svg>`;
}

export function organizationInfo(id) {
  return ORGANIZATIONS[String(id ?? "").toLowerCase()] || { name: String(id ?? ""), logo: null };
}

/** 公司頁最上面的大色塊：和封面同一套代表色與圖案；還沒有代表色的公司用「公司動態」的。 */
export function companyCover(id) {
  const key = [id, organizationInfo(id).logo].find((k) => PALETTES[k]) ?? "companies";
  return { style: paletteStyle(key), art: paletteArt(key) };
}

const platformIcon = (paths) =>
  `<svg class="platform-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const DESKTOP_ICON = platformIcon('<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>');

/** 支援平台的圖示（自己畫的線條，不是商標）；鍵和 i18n.js 的 PLATFORM_LABELS 相同。 */
export const PLATFORM_ICONS = {
  web: platformIcon('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.3 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.3-3.8-8.5s1.2-6.1 3.8-8.5z"/>'),
  mobile: platformIcon('<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.8h2"/>'),
  desktop: DESKTOP_ICON,
  mac: DESKTOP_ICON,
  terminal: platformIcon('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7 9.5l3 2.5-3 2.5M12.5 15H16"/>'),
  "in-app": platformIcon('<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><path d="M16.5 13.5v6M13.5 16.5h6"/>'),
};

/** 產品比較裡代表「付費」的錢幣（自己畫的線條）。 */
export const COIN_ICON = platformIcon('<circle cx="12" cy="12" r="9.2"/><path d="M15 9.2c-.5-1.1-1.6-1.7-3-1.7-1.7 0-3 .8-3 2.2 0 3.2 6.2 1.4 6.2 4.6 0 1.4-1.4 2.3-3.2 2.3-1.5 0-2.7-.7-3.2-1.9M12 5.8v12.4"/>');

/** 可展開區塊右側的箭頭。 */
export const CHEVRON =
  '<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

/** 每次畫圖示都換一組漸層編號：同編號的圖示若有一個被隱藏，另一個會畫不出來。 */
let logoCount = 0;

/** 圖示旁邊一定有文字名稱，所以圖示本身對螢幕閱讀器隱藏。沒有圖示時用名稱第一個字代替。 */
export function logoSvg(key, fallbackName = "", { flushLeft = false } = {}) {
  if (!LOGOS[key]) {
    const letter = Array.from(String(fallbackName).trim())[0] || "";
    return `<span class="logo logo-letter" aria-hidden="true"><span>${letter.replace(/[<>&"']/g, "").toUpperCase()}</span></span>`;
  }
  const [x, ...rest] = LOGO_VIEW[key] ?? [0, 0, 24, 24];
  const view = [flushLeft ? (LOGO_LEFT[key] ?? x) : x, ...rest].join(" ");
  return `<svg class="logo" viewBox="${view}" aria-hidden="true">${LOGOS[key].replaceAll(`lg-${key}-`, `lg-${key}-${logoCount++}-`)}${key === "claudeduet" ? TILE_EDGE : ""}</svg>`;
}

export function appLogoKey(appId, companyId) {
  return APP_LOGOS[appId] || organizationInfo(companyId).logo;
}
