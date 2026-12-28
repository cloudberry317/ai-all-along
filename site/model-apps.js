/**
 * 圖像、影片模型可以在哪個產品使用，顯示在排行的模型名稱下方。
 * key 是排行上的模型名稱（不含括號裡的設定）；沒有查證過的新模型不列，畫面上就不顯示這一行。
 * 依各公司官方網頁寫（2026-12-25 查證），不看名字猜；每 3 天的產品更新檢查時一起核對。
 */
const same = (name) => ({ zh: name, en: name });
const newer = (app, version) => ({ zh: `${app} 已有新版 ${version}`, en: `${app} now has ${version}` });

const MODEL_APPS = {
  // Sunburst、Flare 是給開發者用的名稱，ChatGPT 裡叫 Images 2.6：openai.com/index/introducing-images-2-6
  "GPT-Image-2.6 Sunburst": { zh: "ChatGPT（Images 2.6）", en: "ChatGPT (Images 2.6)" },
  "GPT-Image-2.6 Flare": { zh: "ChatGPT（Images 2.6）", en: "ChatGPT (Images 2.6)" },
  "GPT-Image-2.5 Sunburst": newer("ChatGPT", "Images 2.6"),
  "GPT-Image-2.5 Flare": newer("ChatGPT", "Images 2.6"),
  "GPT-Image-2": newer("ChatGPT", "Images 2.6"),
  // microsoft.ai/news/introducing-mai-image-2-7、mai-image-2-6-launches-at-no-2-on-arena…
  "MAI-Image-2.7": same("MAI Labs"),
  "MAI-Image-2.6": { zh: "Microsoft Foundry（開發者平台）", en: "Microsoft Foundry (for developers)" },
  // about.fb.com/news/2026/12/introducing-muse-image-2-muse-video-2-new-ai-features
  "Muse Image 2": { zh: "Muse、Meta AI", en: "Muse, Meta AI" },
  "Muse Video 2": { zh: "Muse、Instagram、Edits", en: "Muse, Instagram, Edits" },
  // 9to5google.com/2026/12/08/nano-banana-3、blog.google/…/google-flow-nano-banana-3
  "Gemini Nano Banana 3": { zh: "Gemini、Flow、Google 搜尋", en: "Gemini, Flow, Google Search" },
  // blog.google/…/introducing-gemini-omni-1-2-flash；1.1：Flow 和 Gemini 的付費方案
  "Gemini Omni 1.2 Flash": { zh: "Flow、Google Vids、Gemini（Ultra 方案）", en: "Flow, Google Vids, Gemini (Ultra plan)" },
  "Gemini Omni 1.1 Flash": { zh: "Flow、Gemini（付費方案）", en: "Flow, Gemini (paid plans)" },
  "Gemini Omni Flash": newer("Gemini", "Omni 1.2"),
  // grok.com/news/grok-imagine-image-2、grok-imagine-video-1-5（App 裡是快速版）
  "Grok Imagine Image 2.0": same("Grok"),
  "Grok Imagine Video 1.5": { zh: "Grok（快速版）", en: "Grok (Fast version)" },
  // dreamina.capcut.com/seedance/seedance-2-6
  "Dreamina Seedance 2.6": same("Dreamina"),
  "Dreamina Seedance 2.5": newer("Dreamina", "2.6"),
  "Dreamina Seedance 2.0": newer("Dreamina", "2.6"),
  // kling.ai/feature/kling-4-ai-video-generation
  "Kling 4.0": same("Kling AI"),
  // alibabacloud.com/blog/wan3-0-at-general-availability_603505
  "Wan 3.0": { zh: "Alibaba Cloud（開發者平台）", en: "Alibaba Cloud (for developers)" },
};

export function modelApps(baseName, lang = "zh") {
  return MODEL_APPS[baseName]?.[lang] ?? "";
}
