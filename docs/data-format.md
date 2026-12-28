# 資料格式 (Data Format)

網站只讀 `data/` 裡的 JSON；自動化只寫 `data/`。兩邊照這份文件做，就能各自開工（見 ADR 0004）。
每種檔案都有對應的 JSON Schema 在 `schemas/`，每個 PR 由 `PR checks` 自動檢查。名詞見 [GLOSSARY.md](../GLOSSARY.md)。

## 放在哪裡（ADR 0007）

- **正式內容**：只在 `content` 分支的 `data/`，由內容排程寫入。部署時和 `main` 的 `site/` 合在一起發布。
- **範例資料**：在 `main` 的 `data/sample/`，路徑和格式與正式內容相同（例如 `data/sample/brief/latest.json`），只給開發畫面用。
- **產品和術語的文字**：在 `main` 的 `data/seed/tools/latest.json`（產品介紹、比較；模型是空的，由排行產生）和 `data/seed/terms/latest.json`（名詞解釋），由 Claude 寫、擁有者同意後才改（ADR 0008）。排行更新時照抄到 `content` 分支。清單加了新項目，這裡也要在同一個 PR 補上文字，否則測試不會過。
- 網站讀 `data/<種類>/latest.json`，找不到就顯示「準備中」。**不可以**在讀不到正式內容時改讀範例資料。
- 讀檔只用網站骨架（`site/app.js`）提供的共用函式。網址加上 `?sample=1` 時，這個函式才改讀 `data/sample/<種類>/latest.json`，給開發和審查畫面用；正式網站不放這個參數的連結。
- 資料夾名稱沿用 `brief`、`tools`（舊名，改了要動很多程式），網站畫面和文字一律用 GLOSSARY 的名詞（每日精選、公司、產品比較）。排行的顯示名稱以網站語言檔 `site/i18n.js` 為準，資料裡的 `name` 只供參考。

## 共通規則

- 編碼 UTF-8，時間用 ISO 8601（UTC，例如 `2026-12-11T23:05:00Z`），日期用台灣時間的 `YYYY-MM-DD`，週次用 ISO 週（`2026-W50`）。
- **雙語文字** 一律是物件 `{"zh": "繁體中文", "en": "English"}`，兩個都必填。不論來源語言，兩種都要寫。
- `id` 用小寫英文、數字和 `-`，例如 `claude-code`。
- 每種內容都有一個 `latest.json` 給網站讀；有日期或週次的檔案另外保留，當作歷史紀錄（第一版網站不顯示）。
- 某次產生失敗時不覆寫 `latest.json`，網站照舊顯示上一次的內容和它的日期。

## 檔案

| 內容 | 路徑 | Schema | 誰寫 |
| --- | --- | --- | --- |
| **每日精選** | `data/brief/latest.json`、`data/brief/YYYY-MM-DD.json` | `schemas/brief.schema.json` | 每日排程 |
| **本週焦點** | `data/highlights/latest.json`、`data/highlights/YYYY-Www.json` | `schemas/highlights.schema.json` | 每日排程 |
| **模型排行** | `data/ranking/latest.json`、`data/ranking/YYYY-MM-DD.json`（有變動的日子才有） | `schemas/ranking.schema.json` | 排行更新（每天） |
| **公司與產品** | `data/tools/latest.json` | `schemas/tools.schema.json` | 排行更新（每天） |
| **名詞解釋** | `data/terms/latest.json` | `schemas/terms.schema.json` | 排行更新（每天） |
| **精選來源清單** | `config/sources.yaml` | `schemas/sources.schema.json` | 擁有者勾選，PR |
| **公司與產品清單** | `config/tools.yaml` | `schemas/tool-list.schema.json` | 擁有者同意 **產品更新檢查** 的項目，PR |
| 模型的 **定位** | `config/model-positioning.yaml` | `schemas/model-positioning.schema.json` | 擁有者同意 **產品更新檢查** 的項目，PR |
| 模型系列的例外 | `config/model-series.yaml` | `schemas/model-series.schema.json` | Claude 依官方說明寫，PR |
| **最近更新** | `config/app-updates.yaml` | `schemas/app-updates.schema.json` | 擁有者同意 **產品更新檢查** 的項目，PR |
| **本週提醒** 有期限的提醒 | `config/notices.yaml` | `schemas/notices.schema.json` | 擁有者同意 **產品更新檢查** 的項目，PR |
| 新聞更正 | `config/news-corrections.yaml` | `schemas/news-corrections.schema.json` | Claude 對照原文寫，PR。部署時換掉每日精選、本週焦點和「本週提醒」裡 id 和網址都相同那一則的標題、亮點句、摘要；`content` 分支的原始內容不變 |
| **術語清單** | `config/terms.yaml` | `schemas/term-list.schema.json` | 留著備用：2026-12-28 起網站不放名詞解釋，不再找新名詞；要改仍要擁有者同意，PR |

## 新聞類別 id

| id | 中文 | English |
| --- | --- | --- |
| `products` | 產品功能 | Products |
| `models` | 模型 | Models |
| `safety-policy` | 安全政策 | Safety & Policy |
| `use-cases` | AI 應用 | Use Cases |
| `companies` | 公司動態 | Companies |
| `chips-compute` | 晶片算力 | Chips & Compute |
| `funding` | 融資投資 | Funding |

表格順序就是優先度。網站上的中英文名稱照這張表（由網站的語言檔提供，不寫在資料檔）。

## 每日精選 `data/brief/*.json`

```json
{
  "date": "2026-12-11",
  "generated_at": "2026-12-10T23:05:00Z",
  "items": [
    {
      "id": "ithome-2026-12-11-1",
      "category": "products",
      "title":   {"zh": "標題的中文", "en": "Title in English"},
      "teaser":  {"zh": "一句亮點句", "en": "One-line teaser"},
      "summary": {"zh": "2 句摘要", "en": "2 sentence summary"},
      "url": "https://www.ithome.com.tw/news/...",
      "source": "ithome",
      "published_at": "2026-12-10T04:12:25Z"
    }
  ]
}
```

- `items` 1–10 則（盡量 10 則；`products` 最多 4 則，其他類別最多 3 則）。順序就是網站顯示的順序，首頁取前 4 則（第一則是 **封面故事**）。
- `source` 是精選來源清單裡的 `id`。
- `data/highlights/` 另有選用的 `alerts`（最多 2 則，格式和 `items` 一樣）：首頁「本週提醒」的詐騙和資安提醒。
- 首頁「本週提醒」有期限的提醒在 `config/notices.yaml`，部署時由 `scripts/apply_notices.py` 寫成 `data/notices/latest.json`，不經過 `content` 分支。
- 網站目前不顯示 `teaser`；每日精選先顯示標題，點開才看到 `summary` 和原文連結。

## 本週焦點 `data/highlights/*.json`

```json
{
  "week": "2026-W50",
  "generated_at": "2026-12-13T23:20:00Z",
  "items": [
    {
      "id": "ithome-2026-12-10-1",
      "date": "2026-12-10",
      "category": "products",
      "title":  {"zh": "…", "en": "…"},
      "teaser": {"zh": "…", "en": "…"},
      "summary": {"zh": "…", "en": "…"},
      "url": "https://…",
      "source": "ithome"
    }
  ]
}
```

- `items` 3–5 則（最少 1 則），每天從過去 7 天的每日精選重挑，文字一字不改，`id` 和 `date` 是原本那一天的新聞條目。
- `summary` 可省略（2026-12-25 以前的資料沒有）；網站點開時顯示摘要，沒有就顯示 `teaser`。
- 本週焦點只放在首頁，顯示圖示、標題和日期。

## 模型排行 `data/ranking/*.json`

```json
{
  "week": "2026-W50",
  "generated_at": "2026-12-13T23:30:00Z",
  "source": {
    "name": "Arena (lmarena.ai)",
    "url": "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
    "license": "CC BY 4.0",
    "note": {"zh": "同一個模型只留一筆，名次由 AI All Along 重新排列", "en": "One entry per model; ranks renumbered by AI All Along"}
  },
  "boards": [
    {
      "id": "chat",
      "name": {"zh": "聊天", "en": "Chat"},
      "published": "2026-12-10",
      "models": [
        {"rank": 1, "name": "Claude Opus 5.5 (thinking)", "raw_name": "claude-opus-5-5-thinking",
         "organization": "Anthropic", "rating": 1500, "previous_rank": 2}
      ]
    }
  ]
}
```

- `boards` 在檔案裡的順序：`chat` 聊天、`agents` AI 代理、`coding` 網頁製作（Web Apps；id 沿用舊名不改）、`images` 圖像生成、`video` 影片生成。5 張都要有、順序不變（網站另外把 `agents` 排到第一個顯示）；任何一張讀不到或格式異常時，整份排行就不更新，網站照舊顯示上一次的（ADR 0005）。
- 每張 `models` 最多 10 個，依 `rank` 排序。同一個模型只有一筆（思考程度最高的），`rank` 是合併後重新排的名次，可能和 Arena 不同。`name` 是程式整理過的名稱（模式或思考程度放括號、保留英文），`raw_name` 是 Arena 原始的 `model_name`。
- `rating` 是 Arena 的分數：聊天、網頁製作、圖像生成、影片生成是 Elo 分數（整數）；AI 代理排行的資料沒有 Elo，改用 Arena Agent 的 `score`（兩位小數，數字範圍和其他排行不同）。
- `previous_rank` 是同一個模型一週前的名次，不管當時是哪個思考程度；比的是 7 天前或更早的最新一份排行檔（看 `generated_at`），不是前一天。那份沒有這個模型就是 `null`（網站顯示「新上榜」）。
- `week` 是這份內容最後一次有變動的那一週：每天檢查，沒有變動就不寫檔，所以可能比這一週舊。
- `published` 是 Arena 這張排行的發布日期，網站要顯示。出處標示規則見 ADR 0005。
- 首頁取 `agents` 的前 5 名。

## 公司與產品 `data/tools/latest.json`

```json
{
  "generated_at": "2026-12-13T23:40:00Z",
  "companies": [
    {
      "id": "anthropic",
      "brand": "Claude",
      "company": "Anthropic",
      "models": [
        {"id": "claude-opus-5-5", "name": "Claude Opus 5.5", "kind": "language",
         "ranks": [{"board": "chat", "rank": 1}, {"board": "coding", "rank": 3}]}
      ],
      "apps": [
        {"id": "claude-code", "name": "Claude Code", "type": "coding", "pricing": "paid",
         "platforms": ["terminal", "desktop"], "url": "https://claude.com/product/claude-code", "blurb": {"zh": "…", "en": "…"}, "is_new": false,
         "compare": {"best_for": {"zh": "適合對象", "en": "…"}, "highlight": {"zh": "主要特色", "en": "…"}}}
      ]
    }
  ]
}
```

- 公司區塊的標題是 `company`，例如「Anthropic」。`brand` 是讀者熟悉的品牌名，網站目前不顯示。
- `models` 最多 30 個，從 5 張排行的完整名單挑，現行模型在前、前一代在後；各自先是上了 `agents` 的，依名次，再依其他排行的最好名次。同一個模型的不同思考模式只算一個。`kind` 是 `language`／`image`／`video`；被取代的上一版有 `previous: true`，現行模型沒有這個欄位。每個系列只有一個現行模型，由名稱裡的版本號判斷；系列裡要有一個模型進到 `make_tools.py` 的 `LISTED_RANKS` 名次才列，例外寫在 `config/model-series.yaml`。`ranks` 是它上榜的每張排行（`board` 同模型排行的 id）和名次，算法和模型排行相同，但可能超過第 10 名；依排行資料檔裡的順序排列，網站只用來排順序，不顯示名次。沒有模型時是空陣列，網站只顯示產品。
- 產品改名時，`name` 寫成「新名稱 (舊名稱)」，例如 `New Name (Old Name)`；`id` 不變。擁有者決定不寫舊名時就只寫新名稱（Gemini Notebook，2026-12-25）。
- `url` 是產品的 **官網連結**（只收 `https://`），從 **公司與產品清單** 照抄；沒有這個欄位時，網站不顯示官網按鈕。
- `updates` 是產品的 **最近更新**（1–3 則，新的在前）：`[{"date": "2026-12-21", "title": {"zh": "…", "en": "…"}, "url": "https://…"}]`，`url` 是官方網頁。沒有更新的產品沒有這個欄位。
- `content` 分支裡的這個檔案沒有 `updates`；部署時 `scripts/apply_tool_list.py` 才從 `config/app-updates.yaml` 加上去，並把品牌、公司名、`name`、`type`、`pricing`、`platforms`、`url` 換成 **公司與產品清單** 最新的內容，清單上拿掉的產品也不再顯示。模型的 **定位** 也在這時候加上去。所以改 `config/` 的這三個設定檔，merge 後重新部署就上線；新加入的產品和改過的介紹文字要等隔天的排行更新，或手動觸發一次 Rankings update。
- `type`、`pricing`、`platforms` 從 **公司與產品清單** 照抄，id 見下表；網站的中英文名稱由語言檔提供。
- 清單標 `compare: true` 的產品才有 `compare` 欄位（**產品比較** 用），其他產品沒有這個欄位。產品比較依 `type` 分頁，同一類型有 2 個以上才顯示。
- 公司的 `grouped` 只會是 `true`：不單獨一塊，合在「其他產品」；單獨一塊的公司沒有這個欄位。公司 id 不可以用 `products`，那是「其他產品」那一頁的網址。部署時從 **公司與產品清單** 加上去。
- `taiwan` 只會是 `false`：官方還沒開放台灣使用，網站顯示「台灣未開放」；能用的沒有這個欄位。
- `is_new` 為 `true` 的產品是這週剛加入的，**公司列表** 和 **公司頁** 在它旁邊標「新」。
- 模型的 `positioning` 是 **定位**（`{"zh": "…", "en": "…"}`），部署時依模型 `id` 從 `config/model-positioning.yaml` 加上去；還沒寫定位的模型沒有這個欄位，網站就不顯示那一行。
- 2026-12-26 以前的資料，模型還有不再使用的 `blurb`；下次更新就會拿掉。產品的介紹和比較文字照抄 `data/seed/tools/latest.json`。

### 產品類型、價格、支援平台的 id

| 欄位 | id → 中文 / English |
| --- | --- |
| `type` | `chat` 聊天助理 Chat、`assistant` 個人助理 Assistant、`coding` 程式開發 Coding、`work` 辦公助手 Work、`research` 搜尋研究 Research、`creative` 影像創作 Creative |
| `pricing` | `free` 提供免費版 Free plan（有免費版就算，即使也有付費方案）、`paid` 付費 Paid |
| `platforms` | `web` 網頁版 Web、`mobile` 手機 App Mobile、`desktop` 電腦版 Desktop、`mac` 電腦版（限 Mac）Desktop (Mac only)、`terminal` 終端機 Terminal、`in-app` 內建於其他 App Built into other apps |

## 名詞解釋 `data/terms/latest.json`

網站從 2026-12-28 起不顯示這份資料；檔案照常產生，之後想放回來可以再用。

```json
{
  "generated_at": "2026-12-13T23:50:00Z",
  "terms": [
    {
      "id": "mcp",
      "name":    "MCP（模型上下文協定）",
      "what":    {"zh": "是什麼", "en": "What it is"},
      "who":     {"zh": "誰會用到", "en": "Who uses it"},
      "example": {"zh": "一個例子", "en": "An example"},
      "is_new": false
    }
  ]
}
```

- `name` 只有一個字串，格式「英文（中文）」，中英文版都顯示它；`what`、`who`、`example` 才有中英文。
- `is_new` 為 `true` 的術語是這週剛加入的。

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
    # format: html   # 沒有 RSS 時，rss 填新聞列表網頁，程式改讀網頁；列表沒有簡介時會打開文章讀簡介；讀不到就跳過並記錄

# config/tools.yaml（公司與產品清單）
companies:
  - id: anthropic
    brand: Claude
    company: Anthropic
    arena_org: [Anthropic]                 # Arena 資料 organization 欄位的寫法，用來取模型
    apps:
      - id: claude-code
        name: Claude Code
        type: coding                       # 產品類型
        pricing: paid                      # free / paid
        platforms: [terminal, desktop]     # 支援平台
        url: https://claude.com/product/claude-code   # 官網連結，必填，只填官方網址
        compare: true                      # 放進產品比較（每種類型至少 2 個主流產品）

# config/terms.yaml
terms:
  - id: mcp
    name: "MCP（模型上下文協定）"   # 英文（中文），切換語言時不變
```
