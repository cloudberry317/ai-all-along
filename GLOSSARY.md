# AI All Along

一個會自動更新 AI 最新開發資訊的網站，讓沒時間研究 AI 的人（主要是身邊的朋友）隨時能跟上 AI 的發展。介面與內容為繁體中文與英文雙語。

名詞格式：中文 (English)。中文要精確，英文簡短但一樣精確；網站上的頁名和標籤也用這裡的中英文。
這裡只寫意思，網站怎麼顯示見 [docs/spec.md](docs/spec.md)。_Avoid_ 是不要用的說法，包括舊名。

## Language

### 頁面

**首頁 (Home)**:
各頁精簡版的入口。
_Avoid_: 儀表板、dashboard

**封面故事 (Cover Story)**:
**首頁** 最上面最大的區塊，放當天 **每日精選** 的第一則。網站上不顯示「封面故事」字樣。
_Avoid_: 頭版、banner、hero

**每日精選 (Daily Picks)**:
每天產生一次、最多 10 則的 **新聞條目**；也是顯示它們的頁面名稱。
_Avoid_: 日報、newsletter、digest、Daily Brief、快報

**本週焦點 (Highlights)**:
每天從過去 7 天的 **每日精選** 重新挑出的 3–5 則最重要的 **新聞條目**。
_Avoid_: 本週大事、週報、weekly digest

**本週提醒 (This week's reminders)**:
**首頁** 的一小塊：有期限的事，以及從過去 7 天 **每日精選** 挑出的詐騙和資安提醒。
_Avoid_: 這週要注意、警報、公告、alert（程式裡的欄位名稱除外）

**模型排行 (Rankings)**:
主要 AI **模型** 的強弱排名，分成數個 **排行類別**，每天檢查一次、有變動就更新。
_Avoid_: leaderboard、榜單

**公司列表 (Companies)**:
介紹各家 **公司** 的 **模型** 與 **產品** 的頁面，網站上的頁名只寫「公司」。AI 產品少的公司合成最後一塊「其他產品 (More products)」。
_Avoid_: 其他公司、公司與產品（只有資料檔和 **公司與產品清單** 沿用）、各家 AI、AI Makers、工具介紹、Tool Directory、工具評測、review（會和 **內容審查** 混淆）

**產品比較 (Compare)**:
一次看一種 **產品類型**，比較擁有者標為主流的 **產品** 的頁面。
_Avoid_: 同類比較、比較分頁、評測、review、PK

**設定 (Settings)**:
切換外觀、看上次更新時間，並介紹網站（「關於本站」）的頁面。
_Avoid_: 關於頁、偏好設定

**封存 (Archive)**:
所有過去的 **每日精選**，讓讀者按日期回看（目前不做這一頁）。
_Avoid_: 歷史、保存（保存指讀者自己收藏內容，目前沒有）

**更新鍵 (Refresh)**:
重新抓網站上最新發布內容的按鈕；不會觸發重新產生 **每日精選**。
_Avoid_: 重新整理、重新產生

### 新聞

**新聞條目 (News Item)**:
**每日精選** 裡的一則 AI 新聞，包含 **新聞類別**、來源、標題、2 句摘要和原文連結。
_Avoid_: 文章、post

**新聞類別 (News Category)**:
**新聞條目** 的分類，共 7 類，依優先度：產品功能 (Products)、模型 (Models)、安全政策 (Safety & Policy)、AI 應用 (Use Cases)、公司動態 (Companies)、晶片算力 (Chips & Compute)、融資投資 (Funding)。
_Avoid_: 標籤、tag、主題

**話題度 (Buzz)**:
挑選 **新聞條目** 的主要依據：同一件事被越多來源報導越高，和台灣有關的加分。
_Avoid_: 熱度、重要性（太籠統）

**精選來源清單 (Source List)**:
放在 repo 裡、用來抓新聞的來源名單，**每日精選** 只從這些來源挑選。
_Avoid_: feeds、訂閱清單

### 排行

**排行類別 (Ranking Category)**:
**模型排行** 的分類，共 5 類，依顯示順序：AI 代理 (Agents)、聊天 (Chat)、網頁製作 (Web Apps)、圖像生成 (Images)、影片生成 (Video)。每類對應 Arena 的一張排行榜。
_Avoid_: 分組、項目

**聊天 (Chat)**:
Arena 的文字聊天總排名，由真人投票。
_Avoid_: 總分、自己算的綜合分數（我們不自己合併各類分數）

**網頁製作 (Web Apps)**:
Arena 的 WebDev 排行：請 AI 用一句話做出網頁或小 App，由真人投票看誰做得好。不是一般寫程式的排行；AI 自己動手完成多步驟工作的能力看 **AI 代理**。資料裡的 id 沿用 `coding`。
_Avoid_: 做網頁、程式、Coding（和 **產品類型** 的「程式開發」混淆）

### 公司與產品

**公司 (Company)**:
開發 **模型** 或 **產品** 的組織，例如 Anthropic、Google。
_Avoid_: 品牌、廠商、vendor

**模型 (Model)**:
一家 **公司** 推出、在背後負責思考和產生內容的 AI 本體，例如 Claude Opus、Gemini 4；**模型排行** 比的是它。
_Avoid_: LLM、引擎

**系列 (Series)**:
同一家 **公司** 名稱相同、只差版本號的 **模型**，例如 Claude Opus 5.5 和 Claude Opus 5.6 都是 Claude Opus 系列。每個系列只有最新版是現行模型，被它取代的上一版叫 **前一代**（Previous models）。
_Avoid_: 家族、舊模型

**主推 (Main Model)**:
一家 **公司** 最推薦一般人先用的 **模型**，在 **公司列表** 排第一個。選法見 docs/data-format.md「主推和最新」。
_Avoid_: 旗艦、最強模型

**最新 (Newest Model)**:
一家 **公司** 發表日期最近的語言 **模型**，在 **公司列表** 排在 **主推** 後面；和主推是同一個時只放一個。
_Avoid_: 新（那是這週剛加入的 **產品** 的標記）

**定位 (Positioning)**:
用一行話說一個 **模型** 在自家產品線的位置、適合做什麼，依官方說明寫（`config/model-positioning.yaml`）。
_Avoid_: 模型介紹、排名、評價

**產品 (App)**:
一家 **公司** 推出、讓人直接打開來用的 AI 產品，例如 Claude Code、Gemini App、Antigravity。
_Avoid_: 工具、Tool、服務

**產品類型 (App Type)**:
**產品** 的分類，共 6 種，依顯示順序：聊天助理 (Chat)、個人助理 (Assistant)、程式開發 (Coding)、辦公助手 (Work)、搜尋研究 (Research)、影像創作 (Creative)。一個產品只標一種。
_Avoid_: 工具類別、產品分類（和 **新聞類別** 混淆）

**公司頁 (Company Page)**:
**公司列表** 的下一層，一家 **公司** 一頁，列出它的 **產品** 和全部現行 **模型**。
_Avoid_: 公司視窗、公司介紹

**公司與產品清單 (Maker List)**:
放在 repo 裡、決定 **公司列表** 要介紹哪些 **公司** 與 **產品**，以及每個產品的 **產品類型**、價格、支援平台、官網連結、是否放進 **產品比較**，還有每家公司的 **主推** 和 **最新** 模型（`config/tools.yaml`）。其他 **模型** 不寫在清單裡，每天從排行自動取。
_Avoid_: 工具清單、Tool List

**最近更新 (Recent Updates)**:
**公司頁** 裡，每個 **產品** 最新的 1–3 個新功能或重要變動，附日期和官方連結（`config/app-updates.yaml`）。**首頁** 的「最近產品更新」從這裡挑最多 3 則。
_Avoid_: 更新鍵（那是重新抓網站內容的按鈕）、更新紀錄、changelog

**排行更新 (Rankings Update)**:
每天自動檢查 Arena 的排行，有變動就更新 **模型排行** 和 **公司列表**，不用 AI。
_Avoid_: 每週更新、Weekly update

**產品更新檢查 (Product Update Check)**:
每天由 Claude 查各 **產品** 的官方更新頁，有變動就更新網站；每 3 天另外找新的 **產品**、核對 **主推**，這兩種由擁有者決定。
_Avoid_: 產品提議

### 審查

**內容審查 (Content Review)**:
由第二個 AI 對自動產生的 **每日精選** 做的檢查（**本週焦點** 照抄審過的文字），通過後內容自動上線，不需要人工確認。
_Avoid_: review（單獨使用時不清楚指哪一種）

**程式碼審查 (Code Review)**:
開發網站時對 PR 的檢查：由沒有參與寫作的 AI 審查，通過後由 Claude merge；重要的決定仍由專案擁有者做。
_Avoid_: review（單獨使用時不清楚指哪一種）
