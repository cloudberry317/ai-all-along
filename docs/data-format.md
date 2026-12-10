# 資料格式 (Data Format)

網站只讀 `data/` 裡的 JSON；自動化只寫 `data/`。兩邊照這份文件做，就能各自開工（見 ADR 0004）。
每種檔案都有對應的 JSON Schema 在 `schemas/`，每個 PR 由 `PR checks` 自動檢查。名詞見 [GLOSSARY.md](../GLOSSARY.md)。

## 共通規則

- 編碼 UTF-8，時間用 ISO 8601（UTC，例如 `2026-12-11T23:05:00Z`），日期用台灣時間的 `YYYY-MM-DD`。
- **雙語文字** 一律是物件 `{"zh": "繁體中文", "en": "English"}`，兩個都必填。
- `id` 用小寫英文、數字和 `-`，例如 `claude-code`。
- 每種內容都有一個 `latest.json` 給網站讀；有日期或週次的檔案另外保留，當作歷史紀錄（第一版網站不顯示）。

## 檔案

| 內容 | 路徑 | Schema | 誰寫 |
| --- | --- | --- | --- |
| **每日精選** | `data/brief/latest.json`、`data/brief/YYYY-MM-DD.json` | `schemas/brief.schema.json` | 每日排程 |
| **模型排行** | `data/ranking/latest.json`、`data/ranking/YYYY-Www.json` | `schemas/ranking.schema.json` | 每週排程 |
| **工具介紹** | `data/tools/latest.json` | `schemas/tools.schema.json` | 每週排程 |
| **專業術語** | `data/terms/latest.json` | `schemas/terms.schema.json` | 每週排程 |
| **精選來源清單** | `config/sources.yaml` | `schemas/sources.schema.json` | 擁有者勾選，PR |
| **工具清單** | `config/tools.yaml` | `schemas/tool-list.schema.json` | 擁有者勾選，**工具提議** PR |
| **術語清單** | `config/terms.yaml` | `schemas/term-list.schema.json` | 擁有者勾選，PR |

範例檔放在 `data/` 對應路徑（由 #10 提供）。

## 每日精選 `data/brief/*.json`

```json
{
  "date": "2026-12-11",
  "generated_at": "2026-12-10T23:05:00Z",
  "items": [
    {
      "id": "openai-2026-12-11-1",
      "title":   {"zh": "原文標題的中文", "en": "Original title"},
      "teaser":  {"zh": "一句亮點句", "en": "One-line teaser"},
      "summary": {"zh": "2–3 句摘要", "en": "2–3 sentence summary"},
      "url": "https://openai.com/...",
      "source": "openai",
      "published_at": "2026-12-10T18:00:00Z"
    }
  ]
}
```

- `items` 1–5 則（目標 3–5 則；內容審查拿掉的會變少）。順序就是網站顯示的順序。
- `source` 是精選來源清單裡的 `id`。
- 網站上 `teaser` 前面用小圖示標示，不顯示「亮點句」字樣。

## 模型排行 `data/ranking/*.json`

```json
{
  "week": "2026-W50",
  "generated_at": "2026-12-13T23:30:00Z",
  "source": {
    "name": "Arena (lmarena.ai)",
    "url": "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
    "license": "CC BY 4.0",
    "published": "2026-12-10"
  },
  "models": [
    {"rank": 1, "name": "model-name-in-arena", "organization": "Anthropic", "rating": 1500, "previous_rank": 2}
  ]
}
```

- `models` 依 `rank` 排序，最多 20 個。`previous_rank` 是上週名次，上週沒有就是 `null`（網站顯示「新上榜」）。
- 出處標示規則見 ADR 0005。

## 工具介紹 `data/tools/latest.json`

```json
{
  "generated_at": "2026-12-13T23:40:00Z",
  "companies": [
    {
      "id": "anthropic",
      "brand": "Claude",
      "company": "Anthropic",
      "models": [
        {"id": "claude-opus", "name": "Opus", "blurb": {"zh": "…", "en": "…"}, "rank": 1}
      ],
      "tools": [
        {"id": "claude-code", "name": "Claude Code", "url": "https://…", "blurb": {"zh": "…", "en": "…"}}
      ],
      "features": [
        {"id": "anthropic-mcp", "name": "MCP", "term": "mcp", "blurb": {"zh": "一句白話說明", "en": "…"}}
      ]
    }
  ]
}
```

- 網站標題顯示「`brand`（`company`）」，例如「Claude（Anthropic）」。
- `rank` 是該模型在模型排行的名次，不在排行裡就是 `null`。
- `features[].term` 是專業術語的 `id`，網站連到那個名詞；沒有對應就是 `null`。

## 專業術語 `data/terms/latest.json`

```json
{
  "generated_at": "2026-12-13T23:50:00Z",
  "terms": [
    {
      "id": "mcp",
      "name":    {"zh": "MCP（模型上下文協定）", "en": "MCP (Model Context Protocol)"},
      "what":    {"zh": "是什麼", "en": "What it is"},
      "who":     {"zh": "誰會用到", "en": "Who uses it"},
      "example": {"zh": "一個例子", "en": "An example"}
    }
  ]
}
```

## 清單（`config/*.yaml`）

```yaml
# config/sources.yaml
sources:
  - id: openai
    name: OpenAI
    kind: official      # official 官方 / media 媒體
    lang: en            # en / zh
    site: https://openai.com/news/
    rss: https://openai.com/news/rss.xml
    # format: html   # 沒有 RSS 時，rss 填新聞列表網頁，程式改讀網頁

# config/tools.yaml
companies:
  - id: anthropic
    brand: Claude
    company: Anthropic
    models:
      - id: claude-opus
        name: Opus
        arena_prefix: ["Claude Opus"]      # 排行資料 model_name 的開頭，同系列取最好名次
    tools:
      - id: claude-code
        name: Claude Code
        url: https://...
    features: [api, mcp, skill, hook]      # 專業術語的 id

# config/terms.yaml
terms:
  - id: mcp
    name: MCP
```
