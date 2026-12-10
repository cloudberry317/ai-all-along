# AI All Along

一個會自動更新的網站，讓沒時間研究 AI 的人（主要是身邊的朋友）每天花約 5 分鐘就能跟上 AI 的發展。介面與內容為繁體中文與英文雙語。

## Language

### 內容

**每日精選 (Daily Brief)**:
每天產生一次的 3–5 則 **新聞條目**，是讀者打開網站時首先看到的內容，目標是 5 分鐘內讀完。
_Avoid_: 日報、newsletter、digest

**封存 (Archive)**:
所有過去的 **每日精選**，讓讀者按日期回看。
_Avoid_: 歷史、保存（保存指讀者自己收藏內容，第一版沒有）

**精選來源清單 (Source List)**:
放在 repo 裡、用來抓新聞的 RSS 來源名單，**每日精選** 只從這些來源挑選。
_Avoid_: feeds、訂閱清單

**新聞條目 (News Item)**:
**每日精選** 裡的一則 AI 新聞，包含 2–3 句摘要和原文連結。
_Avoid_: 文章、post

**模型排行 (Model Ranking)**:
目前主要 AI 模型的強弱排名，每週更新一次。
_Avoid_: leaderboard、榜單

**工具介紹 (Tool Directory)**:
網站中依 **公司** 分組，介紹各家 **模型**、**工具** 與 **功能** 的區塊，每週更新一次。
_Avoid_: 工具評測、review（會和 **內容審查** 混淆）

**公司 (Company)**:
開發 **模型** 或 **工具** 的組織，例如 Anthropic、Google；在網站上以讀者熟悉的品牌名標示，例如「Claude（Anthropic）」。
_Avoid_: 品牌、廠商、vendor

**模型 (Model)**:
一家 **公司** 推出的 AI 模型，例如 Opus；在 **工具介紹** 中會顯示它在 **模型排行** 的名次。
_Avoid_: LLM、引擎

**工具 (Tool)**:
一家 **公司** 推出、讓人直接使用的 AI 產品，例如 Claude Code、Antigravity。
_Avoid_: 產品、app、服務

**工具清單 (Tool List)**:
放在 repo 裡、決定 **工具介紹** 要介紹哪些 **公司**、**模型**、**工具** 與 **功能** 的名單。

**功能 (Feature)**:
一家 **公司** 提供給開發者或進階使用者、用來延伸 **模型** 或 **工具** 的能力，例如 API、MCP、skill、hook；在 **工具介紹** 中自成一區。
_Avoid_: 特色、capability

**名詞小教室 (Explainer)**:
用白話解釋常見 AI 名詞（例如 API、MCP）的頁面，不分 **公司**。
_Avoid_: 名詞表、glossary（會和 repo 裡的 GLOSSARY.md 混淆）

**名詞清單 (Term List)**:
放在 repo 裡、決定 **名詞小教室** 要解釋哪些名詞的名單。

**工具提議 (Tool Proposal)**:
AI 每週從新聞中找到新 **工具** 後開的 PR，建議把它加入 **工具清單**，經 **程式碼審查** 才生效。

### 審查

**內容審查 (Content Review)**:
由第二個 AI 對自動產生的內容（**每日精選**、**模型排行**、**工具介紹**、**名詞小教室**）做的檢查，通過後內容自動上線，不需要人工確認。
_Avoid_: review（單獨使用時不清楚指哪一種）

**程式碼審查 (Code Review)**:
開發網站時對 PR 的檢查：先由 AI 審，再由專案擁有者決定是否 merge。
_Avoid_: review（單獨使用時不清楚指哪一種）
