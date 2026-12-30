# AI All Along

一個會自動更新的 AI 資訊網站，讓沒時間研究 AI 的人也能跟上 AI 的發展。繁體中文和英文都有，免費，不用註冊。

**打開網站：https://cloudberry317.github.io/ai-all-along/**

| 首頁 | 模型排行 | 公司 | 產品比較 |
| --- | --- | --- | --- |
| ![首頁](mockups/screenshots/home-phone.png) | ![模型排行](mockups/screenshots/rankings-phone.png) | ![公司](mockups/screenshots/companies-phone.png) | ![產品比較](mockups/screenshots/compare-phone.png) |

## 網站有什麼

- **每日精選**：每天最多 10 則 AI 新聞，用白話寫，附原文連結。
- **模型排行**：哪些 AI 模型目前最強，分成 AI 代理、聊天、網頁製作、圖像生成、影片生成。
- **公司**：各家公司有哪些 AI 產品和模型，最近更新了什麼。
- **產品比較**：同一類的 AI 產品放在一起，看各自能幫你做什麼。

## 怎麼自動更新

1. 每天早上，程式到官方部落格和科技媒體抓新聞，由 AI（Gemini）挑選、照原文寫成中英文，再由 AI 檢查一次，通過才放上網站。
2. 模型排行每天檢查，有新資料就更新。資料來自 [Arena](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)（CC BY 4.0），名次經過重排。
3. 產品介紹每 3 天由 AI（Claude）查官方網頁，由網站負責人確認後才更新。

新聞和排行在 GitHub 上自動執行，網站只用免費服務。新聞沒有人工逐則確認，重要的事請以原文為準。

## 資料夾

| 位置 | 內容 |
| --- | --- |
| `site/` | 網站本身 |
| `scripts/`、`.github/` | 自動更新的程式和排程 |
| `config/`、`data/` | 新聞來源、產品清單和介紹文字（每天的新聞和排行在 `content` 分支） |
| `schemas/`、`tests/` | 自動檢查，避免資料或程式出錯 |
| `mockups/` | 設計規則和網站畫面 |
| `docs/`、`GLOSSARY.md` | 產品規格、工作流程和名詞定義 |
| `AGENTS.md`、`CLAUDE.md`、`.claude/` | 給 AI 看的：開發這個網站的 AI 要遵守的規則和技能說明 |
| `prompts/` | 給 AI 看的：請 Gemini 寫新聞的指示 |

這個網站由 AI 開發，所以很多文件是寫給 AI 看的。想了解網站怎麼設計，從 [docs/spec.md](docs/spec.md) 開始。
