/**
 * 公司圖示、封面配色與封面圖案。
 * 封面主角是新聞標題裡的公司；標題沒有提到認得的公司時，改用新聞類別的圖案。
 */
import { LOGOS, LOGO_SHAPES } from "./logos.js";

/**
 * 排行資料的 organization（Arena 的小寫代號）→ 顯示名稱與圖示。沒列到的顯示原本的代號。
 * product 是讀者比較熟悉的產品名（例如很多人知道 ChatGPT，不知道 OpenAI）。
 */
const ORGANIZATIONS = {
  openai: { name: "OpenAI", product: "ChatGPT", logo: "openai" },
  google: { name: "Google", product: "Gemini", logo: "gemini" },
  anthropic: { name: "Anthropic", product: "Claude", logo: "claude" },
  meta: { name: "Meta", product: "Meta AI", logo: "meta" },
  xai: { name: "SpaceXSI (xAI)", product: "Grok", logo: "xai" },
  microsoft: { name: "Microsoft", logo: "microsoft" },
  "microsoft-ai": { name: "Microsoft", product: "Copilot", logo: "microsoft" },
  bytedance: { name: "ByteDance", logo: "bytedance" },
  alibaba: { name: "Alibaba", logo: "alibaba" },
  kling: { name: "Kling", logo: "kling" },
  skyreel: { name: "SkyReels", logo: "skyreel" },
  deepseek: { name: "DeepSeek", logo: "deepseek" },
  mistral: { name: "Mistral", logo: "mistral" },
  amazon: { name: "Amazon", logo: "amazon" },
  nvidia: { name: "NVIDIA", logo: "nvidia" },
  perplexity: { name: "Perplexity", logo: "perplexity" },
};

/** 公司與產品清單的產品 id → 圖示。沒列到的用公司圖示。 */
const APP_LOGOS = {
  chatgpt: "openai",
  codex: "codex",
  sora: "sora",
  claude: "claude",
  "claude-code": "claudecode",
  gemini: "gemini",
  antigravity: "antigravity",
  notebooklm: "notebooklm",
  "meta-ai": "metaai",
  muse: "muse",
  "grok-app": "xai",
  "deepseek-chat": "deepseek",
  copilot: "copilot",
  "github-copilot": "githubcopilot",
  perplexity: "perplexity",
};

/** 封面配色：bg 底色、art 圖案、ink 文字。文字和底色的對比都在 4.5 以上。 */
const PALETTES = {
  openai: { bg: "#08745A", art: "#F4FFE8", ink: "#FFFFFF" },
  claude: { bg: "#DE7F5F", art: "#FFF4EA", ink: "#2B1009" },
  gemini: { bg: "#2B56E3", art: "#E4EDFF", ink: "#FFFFFF" },
  google: { bg: "#FBC52B", art: "#1E48C8", ink: "#1C1503" },
  meta: { bg: "#7CC8FF", art: "#0A37C9", ink: "#06183F" },
  microsoft: { bg: "#6B2C91", art: "#FFE9B8", ink: "#FFFFFF" },
  xai: { bg: "#17181C", art: "#FFFFFF", ink: "#FFFFFF" },
  adobe: { bg: "#D3261B", art: "#FFF0E6", ink: "#FFFFFF" },
  deepseek: { bg: "#3B49D8", art: "#E6EAFF", ink: "#FFFFFF" },
  perplexity: { bg: "#1C6670", art: "#D9FBF7", ink: "#FFFFFF" },
  amazon: { bg: "#FFA62E", art: "#1B2533", ink: "#1F1303" },
  nvidia: { bg: "#8CCB1F", art: "#173300", ink: "#122600" },
  apple: { bg: "#E3E4E8", art: "#17181C", ink: "#17181C" },
  mistral: { bg: "#FF7A2E", art: "#FFF1C9", ink: "#2B0C00" },
  products: { bg: "#E7A8F2", art: "#5A1277", ink: "#2C0740" },
  models: { bg: "#4B2BC4", art: "#FFD84A", ink: "#FFFFFF" },
  "safety-policy": { bg: "#C6DE5C", art: "#1F4A12", ink: "#142B0A" },
  "use-cases": { bg: "#A5E4CB", art: "#0B5A44", ink: "#052A20" },
  companies: { bg: "#FFD338", art: "#C7321E", ink: "#2A1604" },
  "chips-compute": { bg: "#201850", art: "#FF7CB6", ink: "#FFFFFF" },
  funding: { bg: "#1B6A43", art: "#FFE07A", ink: "#FFFFFF" },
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
  ["xai", /\bGrok\b|\bxAI\b|\bSpaceXSI\b/],
  ["amazon", /Amazon|\bAWS\b|亞馬遜/i],
  ["nvidia", /NVIDIA|輝達/i],
  ["apple", /\bApple\b|蘋果/],
  ["adobe", /\bAdobe\b/i],
  ["deepseek", /DeepSeek/i],
  ["perplexity", /Perplexity/i],
  ["mistral", /\bMistral\b/i],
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

export function coverColors(item) {
  return PALETTES[coverKey(item)];
}

/** 放在 style="" 裡的封面底色和文字色。 */
export function coverStyle(item) {
  const { bg, ink } = coverColors(item);
  return `background:${bg};color:${ink}`;
}

function mix(from, to, amount) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [rgb(from), rgb(to)];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * amount)).join(",")})`;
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

/** 清單裡的小圖：淡色底加圖示。同心輪廓只留給封面，小尺寸會糊。 */
export function newsThumb(item) {
  return `<span class="thumb" style="--thumb:${coverColors(item).bg}">${newsIcon(item)}</span>`;
}

/** 封面圖案：主角圖示，加上往外擴散的五圈輪廓。 */
export function coverArt(item) {
  const key = coverKey(item);
  const { bg, art } = PALETTES[key];
  const shape = (LOGO_SHAPES[key] || CATEGORY_SHAPES[key])
    .map((d) => `<path fill-rule="evenodd" d="${d}"/>`)
    .join("");
  const rings = [
    [17, 0.07],
    [12.5, 0.14],
    [8.5, 0.23],
    [5, 0.35],
    [2.2, 0],
  ]
    .map(([width, amount]) => {
      const color = mix(bg, art, amount);
      return `<g fill="${color}" stroke="${color}" stroke-width="${width}">${shape}</g>`;
    })
    .join("");
  return `<svg class="cover-art" viewBox="0 0 24 24" stroke-linejoin="round" aria-hidden="true">${rings}<g fill="${art}">${shape}</g></svg>`;
}

export function organizationInfo(id) {
  return ORGANIZATIONS[String(id ?? "").toLowerCase()] || { name: String(id ?? ""), logo: null };
}

/** 第一名色塊用的整組顏色；沒有配色的公司用中性色。 */
export function organizationColors(id) {
  return PALETTES[organizationInfo(id).logo] || { bg: "var(--ink)", ink: "var(--canvas)" };
}

/** 「OpenAI（ChatGPT）」：公司名加上讀者熟悉的產品名。 */
export function organizationLabel(id, lang = "zh") {
  const { name, product } = organizationInfo(id);
  if (!product) return name;
  return lang === "zh" ? `${name}（${product}）` : `${name} (${product})`;
}

/** 可展開區塊右側的箭頭。 */
export const CHEVRON =
  '<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

/** 每次畫圖示都換一組漸層編號：同編號的圖示若有一個被隱藏，另一個會畫不出來。 */
let logoCount = 0;

/** 圖示旁邊一定有文字名稱，所以圖示本身對螢幕閱讀器隱藏。沒有圖示時用名稱第一個字代替。 */
export function logoSvg(key, fallbackName = "") {
  if (!LOGOS[key]) {
    const letter = Array.from(String(fallbackName).trim())[0] || "";
    return `<span class="logo logo-letter" aria-hidden="true"><span>${letter.replace(/[<>&"']/g, "").toUpperCase()}</span></span>`;
  }
  return `<svg class="logo" viewBox="0 0 24 24" aria-hidden="true">${LOGOS[key].replaceAll(`lg-${key}-`, `lg-${key}-${logoCount++}-`)}</svg>`;
}

export function appLogoKey(appId, companyId) {
  return APP_LOGOS[appId] || organizationInfo(companyId).logo;
}
