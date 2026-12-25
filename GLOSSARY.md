# AI All Along

一個會自動更新 AI 最新開發資訊的網站，讓沒時間研究 AI 的人（主要是身邊的朋友）隨時能跟上 AI 的發展。介面與內容為繁體中文與英文雙語。

名詞格式：中文 (English)。中文要精確，英文簡短但一樣精確；網站上的頁名和標籤也用這裡的中英文。

## Language

### 頁面

**首頁 (Home)**:
精簡版的入口，放 **本週焦點**、今天前 3 則 **新聞條目**、**聊天** 排行前 5 名，以及這週有新加入時才出現的「本週新產品」「本週術語」。
_Avoid_: 儀表板、dashboard

**每日精選 (Daily Picks)**:
每天產生一次、最多 10 則的 **新聞條目**；也是顯示它們的頁面名稱。
_Avoid_: 日報、newsletter、digest、Daily Brief、快報

**本週焦點 (Highlights)**:
每週從過去 7 天的 **每日精選** 挑出的 3–5 則最重要的 **新聞條目**。
_Avoid_: 本週大事、週報、weekly digest

**模型排行 (Rankings)**:
主要 AI **模型** 的強弱排名，分成數個 **排行類別**，每週更新一次。
_Avoid_: leaderboard、榜單

**各家 AI (AI Makers)**:
依 **公司** 分組，介紹各家 **模型** 與 **產品** 的頁面，每週更新一次。
_Avoid_: 工具介紹、Tool Directory、工具評測、review（會和 **內容審查** 混淆）

**AI 術語 (AI Terms)**:
用白話解釋現在 AI 時代需要知道、或新出現的名詞（例如 API、MCP）的頁面，不分 **公司**。
_Avoid_: 專業術語、Jargon、名詞小教室、名詞表、glossary（會和 repo 裡的 GLOSSARY.md 混淆）

**關於 (About)**:
介紹網站、各塊內容怎麼看、怎麼加到主畫面的頁面。

**封存 (Archive)**:
所有過去的 **每日精選**，讓讀者按日期回看（第一版不做這一頁）。
_Avoid_: 歷史、保存（保存指讀者自己收藏內容，第一版沒有）

**更新鍵 (Refresh)**:
重新抓網站上最新發布內容的按鈕；不會觸發重新產生 **每日精選**。
_Avoid_: 重新整理、重新產生

### 新聞

**新聞條目 (News Item)**:
**每日精選** 裡的一則 AI 新聞，包含 **新聞類別**、來源、標題、一句 **亮點句**、2–3 句摘要和原文連結。
_Avoid_: 文章、post

**亮點句 (Teaser)**:
**新聞條目** 裡吸引讀者點開的一句話；必須忠於原文、不誇大。網站上用小圖示標出，不顯示「亮點句」字樣。
_Avoid_: 標題黨、hook（會和 **AI 術語** 介紹的 Hook 混淆）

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
**模型排行** 的分類，共 5 類，依顯示順序：聊天 (Chat)、AI 代理 (Agents)、做網頁 (Web Apps)、畫圖 (Images)、影片 (Video)。每類對應 Arena 的一張排行榜。
_Avoid_: 分組、項目

**聊天 (Chat)**:
Arena 的文字聊天總排名；首頁顯示的就是這一張的前 5 名。
_Avoid_: 總分、自己算的綜合分數（我們不自己合併各類分數）

**做網頁 (Web Apps)**:
Arena 的 WebDev 排行：請 AI 用一句話做出網頁或小 App，由真人投票看誰做得好。不是一般寫程式的排行；AI 自己動手完成多步驟工作的能力看 **AI 代理**。資料裡的 id 沿用 `coding`。
_Avoid_: 程式、Coding、寫程式（和 **產品類型** 的「寫程式」混淆）

### 各家 AI

**公司 (Company)**:
開發 **模型** 或 **產品** 的組織，例如 Anthropic、Google；在網站上以讀者熟悉的品牌名標示，例如「Claude（Anthropic）」。
_Avoid_: 品牌、廠商、vendor

**模型 (Model)**:
一家 **公司** 推出、在背後負責思考和產生內容的 AI 本體，例如 Claude Opus、Gemini 4；**模型排行** 比的是它。
_Avoid_: LLM、引擎

**產品 (App)**:
一家 **公司** 推出、讓人直接打開來用的 AI 產品，例如 Claude Code、Gemini App、Antigravity。
_Avoid_: 工具、Tool、服務

**產品類型 (App Type)**:
**產品** 的分類，共 6 種，依顯示順序：聊天助理 (Chat)、個人助理 (Assistant)、寫程式 (Coding)、辦公助手 (Work)、搜尋研究 (Research)、畫圖影片 (Creative)。一個產品只標一種。
_Avoid_: 工具類別、產品分類（和 **新聞類別** 混淆）

**同類比較 (Compare)**:
**各家 AI** 頁裡的「比較」分頁：每種 **產品類型** 一張表，比較擁有者標為主流的 2–4 個 **產品**。
_Avoid_: 評測、review、PK

**各家 AI 清單 (Maker List)**:
放在 repo 裡、決定 **各家 AI** 要介紹哪些 **公司** 與 **產品**，以及每個產品的 **產品類型**、價格、在哪裡用、官網連結、是否放進 **同類比較** 的名單（`config/tools.yaml`）。**模型** 不寫在清單裡，每週從排行自動取。
_Avoid_: 工具清單、Tool List

**術語清單 (Term List)**:
放在 repo 裡、決定 **AI 術語** 要解釋哪些名詞的名單（`config/terms.yaml`）。

**產品提議 (App Proposal)**:
AI 每週從 **每日精選** 找到新 **產品** 後，在 GitHub issue 裡建議加入 **各家 AI 清單**；擁有者勾選後才開 PR。
_Avoid_: 工具提議、Tool Proposal

**術語提議 (Term Proposal)**:
AI 每週從 **每日精選** 找到值得解釋的新名詞後，在同一張 issue 裡建議加入 **術語清單**；擁有者勾選後才開 PR。

### 審查

**內容審查 (Content Review)**:
由第二個 AI 對自動產生的內容（**每日精選**、**本週焦點**、**模型排行** 的整理名稱、**各家 AI**、**AI 術語**）做的檢查，通過後內容自動上線，不需要人工確認。
_Avoid_: review（單獨使用時不清楚指哪一種）

**程式碼審查 (Code Review)**:
開發網站時對 PR 的檢查：由另一個 AI 工具審查；符合條件的自動 merge，其餘由專案擁有者決定是否 merge。
_Avoid_: review（單獨使用時不清楚指哪一種）
