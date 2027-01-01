# 資料格式 (Data Format)

網站只讀 `data/` 裡的 JSON；自動化只寫 `data/`。兩邊照這份文件做，就能各自開工（ADR 0004）。
每種檔案都有對應的 JSON Schema 在 `schemas/`，每個 PR 由 `PR checks` 自動檢查。名詞見 [GLOSSARY.md](../GLOSSARY.md)，資料什麼時候更新、怎麼上線見 [automation.md](automation.md)。

## 放在哪裡（ADR 0007）

| 位置 | 放什麼 |
| --- | --- |
| `content` 分支的 `data/` | **正式內容**，只由自動更新寫入。部署時和 `main` 的 `site/` 合在一起發布 |
| `main` 的 `data/seed/tools/latest.json` | **產品的文字**（介紹、比較；模型是空的，由排行產生）。由 Claude 寫（ADR 0008、0010），排行更新時照抄，不讓 AI 改寫 |
| `main` 的 `data/sample/` | **範例資料**，路徑和格式與正式內容相同，只給開發畫面用 |
| `main` 的 `config/` | 清單和設定，見下方「清單和設定」 |

- 網站讀 `data/<種類>/latest.json`，找不到就顯示「準備中」。**不可以**在讀不到正式內容時改讀範例資料。
- 讀檔只用網站骨架（`site/app.js`）提供的共用函式。網址加上 `?sample=1` 時，這個函式才改讀 `data/sample/`，給開發和審查畫面用；正式網站不放這個參數的連結。
- 資料夾名稱 `brief`、`tools` 是舊名，沿用不改；網站畫面和文字一律用 GLOSSARY 的名詞。顯示名稱以網站語言檔 `site/i18n.js` 為準，排行資料裡的 `name` 只供參考。

## 共通規則

- 編碼 UTF-8，時間用 ISO 8601（UTC，例如 `2026-12-11T23:05:00Z`），日期用台灣時間的 `YYYY-MM-DD`，週次用 ISO 週（`2026-W50`）。
- **雙語文字** 一律是物件 `{"zh": "繁體中文", "en": "English"}`，兩個都必填。不論來源語言，兩種都要寫。
- `id` 用小寫英文、數字和 `-`，例如 `claude-code`。
- 每種內容都有一個 `latest.json` 給網站讀；有日期或週次的檔案另外保留，當作歷史紀錄。網站只在打開分享出去的舊新聞連結時，讀那一天的 `data/brief/YYYY-MM-DD.json`，所以日期檔不可以刪。
- 某次產生失敗時不覆寫 `latest.json`。

## 自動產生的檔案

| 內容 | 路徑 | Schema | 誰寫 |
| --- | --- | --- | --- |
| **每日精選** | `data/brief/latest.json`、`data/brief/YYYY-MM-DD.json` | `brief` | 每日更新 |
| **本週焦點** | `data/highlights/latest.json`、`data/highlights/YYYY-Www.json` | `highlights` | 每日更新 |
| **模型排行** | `data/ranking/latest.json`、`data/ranking/YYYY-MM-DD.json`（有變動的日子才有） | `ranking` | 排行更新 |
| **公司與產品** | `data/tools/latest.json` | `tools` | 排行更新 |

## 清單和設定

都在 `main`，走 PR 修改。

| 內容 | 路徑 | Schema | 誰決定 |
| --- | --- | --- | --- |
| **精選來源清單** | `config/sources.yaml` | `sources` | 擁有者 |
| **公司與產品清單** | `config/tools.yaml` | `tool-list` | 加入或拿掉產品、換主推由擁有者決定，其他由 Claude 依官方網頁更新 |
| **最近更新** | `config/app-updates.yaml` | `app-updates` | Claude 依官方網頁寫（**產品更新檢查**） |
| 模型的 **定位** | `config/model-positioning.yaml` | `model-positioning` | 同上 |
| **本週提醒** 有期限的事 | `config/notices.yaml` | `notices` | 同上 |
| 模型系列的例外 | `config/model-series.yaml` | `model-series` | Claude 依官方說明寫 |
| 新聞更正 | `config/news-corrections.yaml` | `news-corrections` | Claude 對照原文寫 |

新聞更正在部署時換掉每日精選、本週焦點和本週提醒裡 id 和網址都相同那一則的標題、摘要；`content` 分支的原始內容不變。

## 新聞類別 id

依優先度：`products` 產品功能、`models` 模型、`safety-policy` 安全政策、`use-cases` AI 應用、`companies` 公司動態、`chips-compute` 晶片算力、`funding` 融資投資。
英文名稱和內容見 [spec.md](spec.md)「新聞類別」；名稱由網站的語言檔提供，不寫在資料檔。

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
      "summary": {"zh": "2 句摘要", "en": "2 sentence summary"},
      "url": "https://www.ithome.com.tw/news/...",
      "source": "ithome",
      "published_at": "2026-12-10T04:12:25Z"
    }
  ]
}
```

- `items` 1–10 則，順序就是網站顯示的順序，首頁取前 4 則（第一則是 **封面故事**）。怎麼選見 spec。
- 文字要短：標題 24–30 個中文字（手機上大約一行半到兩行），事情簡單時 16 個字以內（一行），避開 17–23 個字，第二行才不會只剩幾個字。摘要約 60 個字，講標題沒說的事。英文字母、數字和空格算半個字，中文標點算一個字。長度不合適時請 AI 改寫，但不會因此拿掉新聞。
- `source` 是精選來源清單裡的 `id`。
- 網站先只顯示標題，點開才看到 `summary` 和原文連結。
- 2026-12-30 以前的資料多一個 `teaser`，已經不寫也不顯示；格式檢查仍接受，舊檔案才不會出錯。
- 標題和摘要裡不可以有網址。內容審查後程式再檢查一次，有的那則不刊登。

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
      "summary": {"zh": "…", "en": "…"},
      "url": "https://…",
      "source": "ithome"
    }
  ]
}
```

- `items` 3–5 則（最少 1 則），文字照抄每日精選，`id` 和 `date` 是原本那一天的新聞條目。
- `summary` 可省略：最早幾週的檔案沒有。
- `alerts`（選用，最多 2 則，格式和 `items` 一樣）是首頁 **本週提醒** 的詐騙和資安提醒。有期限的提醒不在這裡：部署時由 `scripts/apply_notices.py` 從 `config/notices.yaml` 寫成 `data/notices/latest.json`，不經過 `content` 分支；中文標題的長度和每日精選一樣。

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

- `boards` 在檔案裡的順序：`chat` 聊天、`agents` AI 代理、`coding` 網頁製作（id 沿用舊名）、`images` 圖像生成、`video` 影片生成。5 張都要有、順序不變；網站另外把 `agents` 排到第一個。任何一張讀不到或格式異常時，整份排行就不更新（ADR 0005）。
- `models` 最多 10 個，依 `rank` 排序。同一個模型只留思考程度最高的一筆，`rank` 是合併後重新排的名次，可能和 Arena 不同。
- `raw_name` 是 Arena 原始的 `model_name`；`name` 由程式整理（不用 AI）：寫得好讀的照用，代號才改寫，模式或思考程度放括號、保留英文，例如「Claude Opus 5.5 (thinking)」。網站上聊天、AI 代理、網頁製作的括號顯示成思考程度；圖像和影片的括號是畫質、解析度，不標。
- `rating` 是 Arena 的分數：AI 代理是 Arena Agent 的 `score`（兩位小數），其他是 Elo 分數（整數）。
- `previous_rank` 是同一個模型一週前的名次，不管當時是哪個思考程度。比的是 7 天前或更早的最新一份排行檔（看 `generated_at`），不是前一天；那份沒有這個模型就是 `null`（網站顯示「新上榜」）。
- `week` 是這份內容最後一次有變動的那一週：沒有變動就不寫檔，所以可能比這一週舊。
- `published` 是 Arena 這張排行的發布日期，網站不顯示。出處標示規則見 ADR 0005。
- 圖像、影片排行上「可以使用的產品」不在資料檔，寫在 `site/model-apps.js`：由 Claude 依官方網頁查證後寫，不讓 AI 猜；還沒查證的新模型不列。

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
         "compare": {"highlight": {"zh": "這個產品能幫你做什麼（一句話）", "en": "…"}}}
      ]
    }
  ]
}
```

### 公司

- `company` 是網站上的公司名，例如「Anthropic」。`brand` 是讀者熟悉的品牌名，網站目前不顯示。
- `featured` 是公司區塊放的模型 `id`，1–2 個，主推在前、最新在後。沒有這個欄位時，網站放排在最前面的 2 個語言模型。
- `grouped` 只會是 `true`：合在「其他產品」；單獨一塊的公司沒有這個欄位。公司 `id` 不可以用 `products`，那是「其他產品」那一頁的網址。

### 模型

- `models` 最多 30 個，現行模型在前、前一代（`previous: true`）在後；各自先是上了 `agents` 的，依名次，再依其他排行的最好名次。沒有模型時是空陣列。
- **怎麼挑**：
  - 從 5 張排行的完整名單挑這家公司的模型，同一個模型的不同思考模式只算一個。
  - 新舊由程式看名稱裡的版本號判斷，只和同 **系列** 的比；每個系列只有最新版是現行模型，緊接的上一版是前一代，更舊的不列。
  - 系列的最新版或上一版要在至少一張排行排得夠前面才列：AI 代理全部、網頁製作 60 名內、聊天 20、圖像生成 20、影片生成 15（`make_tools.py` 的 `LISTED_RANKS`）。前一代模型自己也要達到才列。
  - 整個系列落後同公司兩個大版本以上就不列。
  - 正式版和預覽版同一版時只留正式版；更新一版的預覽版算最新版。
  - 程式看不出來的例外寫在 `config/model-series.yaml`。
- `kind` 是 `language`／`image`／`video`。
- `ranks` 是它上榜的每張排行和名次，算法和模型排行相同，但可能超過第 10 名；網站只用來排順序，不顯示。
- `positioning` 是 **定位**（`{"zh": "…", "en": "…"}`），部署時依模型 `id` 加上去；還沒寫的模型沒有這個欄位，網站就不顯示那一行。
- 舊資料的模型可能有不再使用的 `blurb`。

### 產品

- `type`、`pricing`、`platforms`、`url`、`compare`、`taiwan` 從 **公司與產品清單** 來，寫法見下一節。
- `blurb` 介紹和 `compare.highlight` 比較那句話，照抄 `data/seed/tools/latest.json`。只有清單標 `compare: true` 的產品才有 `compare`。
- `is_new` 為 `true` 是這週剛加入的，網站標「新」。
- `updates` 是 **最近更新**（1–3 則，新的在前）：`[{"date": "2026-12-21", "title": {"zh": "…", "en": "…"}, "url": "https://…"}]`，`url` 是官方網頁。沒有更新的產品沒有這個欄位。

### 部署時才套上去的

`content` 分支裡的這個檔案沒有 `updates`、`positioning`、`grouped`、`featured` 和 `taiwan`。部署時 `scripts/apply_tool_list.py` 才從 `config/` 加上去，並把公司和產品的事實資料換成 **公司與產品清單** 最新的內容，清單上拿掉的產品也不再顯示。

## 公司與產品清單 `config/tools.yaml`

```yaml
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
        url: https://claude.com/product/claude-code   # 官網連結，必填，只填 https 開頭的官方網址
        compare: true                      # 放進產品比較
```

- 清單加了新產品，要在同一個 PR 補上 `data/seed/tools/latest.json` 的文字，否則測試不會過。兩邊的順序要一樣。
- **順序** 就是 **公司** 頁顯示的順序，排好就固定（「其他產品」裡面和 **產品比較** 例外，由網站照英文字母排）：
  - 公司照 Similarweb 2026 年 11 月的 AI 網站流量排。
  - 公司裡的產品，主力在最前面，其他照公開的使用人數，沒有公布的由 Claude 估計。
  - 流量或人數變了也不重排；加新產品或新公司時，才建議新的那一個放哪裡，由擁有者決定。
- **`grouped: true`**：不單獨一塊，合在「其他產品」。新公司先放這裡；有模型上榜或有 2 個以上產品時，再問擁有者要不要獨立一塊。
- **`taiwan: false`**：官方還沒開放台灣使用（依官方的支援地區說明），開放後把這一項刪掉。能用的不寫。
- **改名**：`name` 寫成「新名稱 (舊名稱)」，`id` 不變，介紹文字才會沿用。擁有者決定不寫舊名時就只寫新名稱，例如 Gemini Notebook。
- **`compare: true`**：每種類型至少 2 個主流產品，沒有上限。
- 模型只寫 `featured`（見下面），其他的每天從排行自動取。

### 主推和最新

`featured` 是公司區塊放的模型，最多兩個。沒有模型的公司不寫。

```yaml
    featured:
      main:   {name: Gemini 4 Neon, released: "2026-11-18", url: "https://…"}   # 主推
      newest: {name: Gemini Helium, released: "2026-12-18", url: "https://…"}   # 最新；和主推相同時不寫
```

- **主推** 照順序判斷：
  1. 官網有寫推薦先用哪個，就照官網。
  2. 沒寫的，選一般付費方案就能用的最強模型，不選只有最貴方案才有的。
  3. 還是分不出來，才看同一家裡誰的使用量高。
- **最新** 是發表日期最近的語言模型。同一天發表時，主推也在其中就只放主推。還沒開放使用的、只給特定用途或特定單位的不算。
- 只能選網站資料裡有的現行模型；沒有適合的語言模型時，可以放圖像或影片模型。
- `released` 是官方的發表日期，`url` 是依據的官方網頁，都不顯示在網站上。
- 比對時只看 **系列**：同系列出了新版，網站自動換上，這裡的名稱和日期等產品更新檢查時再改。**主推** 換成別的系列要擁有者同意。

| 欄位 | id → 中文 / English |
| --- | --- |
| `type` | `chat` 聊天助理 Chat、`assistant` 個人助理 Assistant、`coding` 程式開發 Coding、`work` 辦公助手 Work、`research` 搜尋研究 Research、`creative` 影像創作 Creative |
| `pricing` | `free` 提供免費版 Free plan（有免費版就算，即使也有付費方案）、`paid` 付費 Paid |
| `platforms` | `web` 網頁版 Web、`mobile` 手機 App Mobile、`desktop` 電腦版 Desktop、`mac` 電腦版（限 Mac）Desktop (Mac only)、`terminal` 終端機 Terminal、`in-app` 內建於其他 App Built into other apps（例如 Messenger） |

## 產品和模型的文字怎麼寫

由 Claude 依官方說明寫，不照名字猜。只在新增、有重大更新或內容過時才重寫。

- **介紹**（`blurb`）：用白話寫它是什麼、適合拿來做什麼。
- **比較那句話**（`compare.highlight`）：直接說「能幫你做什麼」，寫得具體，一般人看得懂，不用行話，同一類型裡要看得出差別。只寫官方有說明的功能。寫和同類相比最明確的特色，有兩個就用一句話接起來，不硬湊。長度是手機（寬約 412px）上一行半左右：中文 24–30 字，英文 55–80 個字元，不要第二行只剩幾個字。其他細節寫在介紹裡。
- **定位**（`config/model-positioning.yaml`）：一行，說它在自家產品線的位置、適合做什麼，例如「速度與能力最平衡」。不寫排行名次，並記下來源網址。

## 精選來源清單 `config/sources.yaml`

```yaml
sources:
  - id: openai
    name: OpenAI
    kind: official      # official 官方 / media 媒體
    lang: en            # en / zh
    site: https://openai.com/news/
    rss: https://openai.com/news/rss.xml
    # format: html      # 沒有 RSS 時加這行，rss 填新聞列表網頁
```

沒有 RSS 的來源（例如 Anthropic），程式直接讀新聞列表網頁；列表沒有簡介時打開文章讀簡介。讀不到就跳過這個來源並記錄，其他來源照常。
