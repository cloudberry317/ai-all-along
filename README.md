# AI All Along

一個會自動更新的 AI 資訊網站，讓沒時間研究 AI 的人也能跟上 AI 的發展。繁體中文和英文都有，免費，不用註冊。

**打開網站：https://cloudberry317.github.io/ai-all-along/**

## 網站有什麼

- **每日精選**：每天最多 10 則 AI 新聞，用白話寫，附原文連結。
- **模型排行**：哪些 AI 模型目前最強，分成 AI 代理、聊天、網頁製作、圖像生成、影片生成。
- **公司**：各家公司有哪些 AI 產品和模型，最近更新了什麼。
- **產品比較**：同一類的 AI 產品放在一起，看各自能幫你做什麼。

## 怎麼自動更新

- **每日精選**：每天早上由 AI（Gemini）挑選、撰寫，並經過 AI 審查。
- **模型排行**：每天檢查，資料來自 [Arena](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)（CC BY 4.0），名次經過重排。
- **產品介紹**：每天由 AI（Claude）對照官方網頁更新，並經過 AI 審查；要加入哪些產品由人決定。

新聞未經人工逐則確認，重要的事請以原文為準。

## 資料夾

| 位置 | 內容 |
| --- | --- |
| `site/` | 網站本身 |
| `scripts/`、`.github/` | 自動更新的程式和排程 |
| `config/`、`data/` | 新聞來源、產品清單和介紹文字（每天的新聞和排行在 `content` 分支） |
| `schemas/`、`tests/` | 自動檢查，避免資料或程式出錯 |
| `mockups/` | 設計規則 |
| `docs/`、`GLOSSARY.md` | 產品規格、工作流程和名詞定義 |
| `AGENTS.md`、`CLAUDE.md`、`.claude/` | 開發規則與工具設定 |
| `prompts/` | 產生新聞用的提示詞 |

本站使用 Claude Code 開發，詳細規格見 [docs/spec.md](docs/spec.md)。
