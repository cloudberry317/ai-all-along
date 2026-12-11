# 開發工作流程 (Workflow)

> 這份文件定義誰寫 code、誰審查、分支與 PR 的規則、什麼時候可以 merge（含自動 merge），以及第一版的排程與驗收。
> 產品內容見 [spec.md](spec.md)，名詞見 [GLOSSARY.md](../GLOSSARY.md)，重大決定見 [adr/](adr/)。

## 角色

| 角色 | 由誰擔任 | 負責 |
| --- | --- | --- |
| **擁有者** | Cloudberry | 決定要做什麼、回答問題、勾選清單；手動 merge 改到重要檔案的 PR（見「自動 merge」）。 |
| **作者 (Author)** | Claude Code 或 Antigravity | 開分支、寫 code 和文件、開 PR。 |
| **審查者 (Reviewer)** | 另一個 AI 工具 | 對 PR 做 **程式碼審查**，留下審查意見。 |
| **內容產生器** | GitHub Actions + Gemini | 每天 / 每週產生網站內容（不經 PR，見下方「自動內容」）。 |
| **內容審查者** | GitHub Actions + 第二次 Gemini 呼叫 | 對自動產生的內容做 **內容審查**（見 ADR 0002）。 |

## 分工

| 工作 | 作者 | 審查者 |
| --- | --- | --- |
| spec、GLOSSARY、ADR、規則檔（AGENTS.md、workflow.md 等） | Claude Code | Antigravity |
| 網站畫面：版面、樣式、PWA | Antigravity（內建瀏覽器，方便邊改邊看） | Claude Code |
| 背後的自動化：抓新聞、呼叫 Gemini、內容審查、GitHub Actions | Claude Code | Antigravity |

- spec 只由 Claude Code 修改，避免兩邊各寫各的。Antigravity 發現 spec 有問題時，先提出（PR 留言或告訴擁有者），不直接改。
- 分工是起點，不是死規定；做了幾個 PR 覺得不順，擁有者可以調整。

## 模型與額度

為了省免費額度，依工作難度用不同的模型（細節見 AGENTS.md「省額度」）：

- 工作用 GitHub issue 記錄。作者在 issue 和 PR 都標 `medium` 或 `hard`；什麼一定算 `hard` 見 AGENTS.md。
- **做事和審查都看同一個難度**：`medium` 用小模型（Sonnet 5.5 / Gemini 4 Hydrogen），`hard` 用大模型（Opus 5.5 / Gemini 4 Neon）。
- Claude Code：`.claude/agents/small-task.md`、`reviewer.md`（Sonnet 5.5）處理 `medium`；`reviewer-hard.md`（Opus 5.5）審 `hard`；`hard` 的工作在主對話選 Opus 5.5。
- Antigravity：`.agents/agents/small-task.md`、`reviewer.md`（`flash`，即 Gemini 4 Hydrogen）處理 `medium`；`hard` 的工作和審查在主對話選 Gemini 4 Neon。
- 思考程度（effort）所有模型都用預設。
- Antigravity 的定時審查（Automations）用 **Gemini 4 Neon** 當主模型：沒有 PR 時只花一點額度；`medium` 的 PR 交給 `reviewer` agent（Hydrogen）審，`hard` 的 PR 由 Neon 自己審。

## 程式碼審查流程

1. **開工**：擁有者提出需求（在 Claude 專案、Claude Code 或 Antigravity 裡都可以）。
   如果需求會改變 spec 裡的決定，先更新 spec 或新增 ADR，再寫 code。
2. **作者開分支**，一個 PR 只做一件事。
3. **作者開 PR**：說明照 `.github/pull_request_template.md`（作者工具、模型、難度、merge 方式、做了什麼、為什麼、怎麼驗證）；把 PR 指派給擁有者。
4. **審查者審查**：審查者必須是 *另一個* 工具。
   - Claude Code 寫的 PR → Antigravity 審。
   - Antigravity 寫的 PR → Claude Code 審。
   - 審查重點：是否符合 spec 與 ADR、有沒有 bug、有沒有洩漏 secret、是否仍然免費、名詞是否和 GLOSSARY 一致。
   - 審查結果以 PR 留言呈現，留言裡要有一行署名 `審查者：Claude Code` 或 `審查者：Antigravity`（全形冒號），
     再一行 `審查模型：<模型名稱>`，最後一行寫明結論：`✅ 可以 merge` 或 `❌ 需要修改`。兩個工具共用擁有者的 GitHub 帳號，靠署名分辨是誰審的。
5. **作者修改**：依審查意見修正後再請審查者看一次。
6. **merge**：
   - 符合下面「自動 merge」條件的 PR，由 GitHub Actions 的 `Auto merge` 流程自動 merge。
   - 其他 PR 由擁有者在 GitHub（或 GitHub Desktop）按下 merge。
   - AI 工具本身不可以按 merge，也不可以呼叫 merge 的 API。
7. **被打 ❌**：作者下一輪依意見修改、推上新 commit，審查者下一輪再審，直到 ✅。同一個 PR 最多審 3 次；第 3 次審查仍是 ❌，作者在 PR 加上 `needs-owner` 標籤、留言說明卡在哪裡並停下來，等擁有者決定。

### 自動 merge

由 `.github/workflows/auto-merge.yml`（邏輯在 `scripts/ci/auto_merge.sh`）在審查留言、檢查完成時自動判斷。四個條件全部成立才 merge（見 ADR 0006）：

1. 最新一則審查結論是 `✅ 可以 merge`，署名的審查者和作者不是同一個工具（作者看分支開頭 `claude/`、`antigravity/`）。
2. 自動檢查（`PR checks`）和其他檢查全部通過。
3. 審查之後沒有再推新的 commit。
4. PR 沒有 `manual-merge` 或 `needs-owner` 標籤，也沒有改到下列路徑：
   `.github/`、`scripts/ci/`、`docs/spec.md`、`docs/adr/`、`docs/workflow.md`、`GLOSSARY.md`、`AGENTS.md`、`CLAUDE.md`、`.claude/`、`.agents/`、`config/`、`mockups/`。

不符合第 4 點的 PR 一律由擁有者手動 merge；作者開 PR 時就加上 `manual-merge` 標籤，方便擁有者找。

### 要擁有者 merge 的 PR 集中在頭尾

為了讓擁有者一次處理完，第一版要擁有者 merge 的 PR 只出現在開頭和結尾，中間的都自動 merge：

- **開頭**：規則檔 PR（Claude Code）、網站風格設計 PR（Antigravity，改到 `mockups/`）。
- **結尾**：一個「排程 PR」，把每日、每週、清單提議的 GitHub Actions 設定一次放進去（見 issue「Schedule the daily and weekly content runs」）。各流程的程式本體先在前面的 issue 做好、自動 merge。
- 中間的 issue 不改受保護的路徑；真的需要改時，先在 issue 留言提出，等擁有者決定。
**產品提議**、**術語提議** 的 PR 會改到 `config/`，所以一定是擁有者決定。

## 分支與 PR 規則

- `main` 永遠是可以上線的狀態，任何人和流程都不直接 push 到 `main`。
- 自動產生的內容只寫在 `content` 分支（見 ADR 0007），開發的 PR 不改 `content`。
- 分支命名：
  - Claude Code：`claude/<簡短主題>`
  - Antigravity：`antigravity/<簡短主題>`
  - 擁有者自己：隨意，例如 `cloudberry/<主題>`
- **PR 標題與 commit 標題用英文**，用祈使句，例如 `Add daily brief page`。
- PR 內文與 commit 內文可以用中文或英文。
- 一律用 **Squash and merge**，讓 `main` 的歷史一個 PR 一個 commit。
- merge 後刪除分支。

## 自動內容

依 spec 與 ADR 0001、0002：

- **每日精選**（每天台灣時間 07:00）、**本週焦點**、**模型排行**、**各家 AI** 與 **AI 術語**（每週）由 GitHub Actions 產生，
  經 **內容審查** 通過後，commit 到 `content` 分支並自動部署上線，不開 PR、不需要人工確認（見 ADR 0007）。
- 某次產生失敗時保留上一次的內容，網站標出內容的日期。
- **產品提議**、**術語提議** 例外：每週流程只開一張 GitHub issue 列出建議（標 `proposal`、`needs-owner`），不直接改清單。
  擁有者在 issue 勾選後拿掉 `needs-owner`；Claude Code 的定時輪把勾選的項目照一般流程開 PR（`claude/` 分支、標 `manual-merge`），Antigravity 審查，擁有者 merge。
- 呼叫 Gemini 要省額度：一個步驟只呼叫一次（例如 10 則一次寫完、一次審完）、呼叫之間留間隔；遇到每日額度用完的錯誤不要一直重試。
- Gemini API key 只放在 GitHub Secrets，不可以寫進任何檔案。

## 第一版的排程

第一版的 issue 都標 `v1`，負責的工具標 `claude-code` 或 `antigravity`。兩個工具各自定時跑「一輪」，**每 5 小時一輪**（配合 Claude 的 5 小時額度），兩邊錯開約 2.5 小時，讓一邊開的 PR 在另一邊的下一輪就被審到。實際時間記在各自的排程設定裡。

速度只靠「多久跑一輪」調整，不設每天上限。擁有者覺得額度用太快，關掉排程、重新設定就好，不用改這份文件。

### 每一輪做什麼（依序）

0. 先檢查：沒有可以審的 PR、要修的 PR、可以領的 issue 或清單提議，就直接結束，不做別的。
1. **審查** 另一個工具開的、還沒有審查結論（或作者在上次審查後有新 commit）的 PR。數量不限。
2. **修改** 自己被打 ❌ 的 PR（同一個 PR 最多審 3 次，見上面）。
3. **領新 issue**，一輪最多 **3** 張，必須全部符合：
   - 有 `v1` 和自己工具的標籤，沒有人在做（沒有對應的 open PR）。
   - issue 寫的「相依」都已關閉。
   - 沒有 `needs-owner` 標籤（等擁有者勾選或決定中）。
   - 「會改的檔案」不和自己其他 open PR 重疊。
   - 領的順序：issue 編號小的先。
   開 PR 時在說明寫 `Closes #<issue 編號>`，並照 issue 加上 `medium`／`hard` 和需要時的 `manual-merge` 標籤。
4. **處理清單提議**（只有 Claude Code）：有 `proposal` 標籤、已經拿掉 `needs-owner` 的 issue，只把擁有者勾選的項目開成 PR；沒有勾任何項目就關掉 issue。這種 PR 不算進每輪 3 張的上限。
5. **回報**：這一輪審了哪些 PR、開了哪些 PR、哪些在等擁有者。

### 擁有者

- 每天看一兩次：標 `manual-merge` 的 PR 要不要 merge、標 `needs-owner` 的 issue 或 PR 要做什麼決定。
- 前幾天看一下兩邊的用量頁面。

### 驗收

第一版分兩個階段驗收：

**第一階段：功能完成**（目標：2026-12-13 星期天晚上）

1. 所有標 `v1` 的 issue 都已關閉。
2. 網站在 `cloudberry317.github.io/ai-all-along` 打得開，手機能加到主畫面。
3. 每日精選自動更新成功跑過一次。
4. 每週更新（本週焦點、模型排行、各家 AI、AI 術語、清單提議）成功跑過一次。

Claude Code 的某一輪發現四件事都做到時，在這一輪的回報裡寫「第一階段完成，請關掉開發排程」（排程的回報會推播到擁有者的 Claude App）。
擁有者關掉 Claude Code 的開發排程和 Antigravity 的 Automations（排程不會自己刪除）。網站內容的每日、每週自動更新繼續跑（那是網站本身）。

**第二階段：穩定運作**

5. 每日精選連續 3 天自動更新成功。

不另外設檢查：自動更新失敗時 GitHub 會寄信給擁有者，連續 3 天沒收到失敗通知就算通過。之後要加功能，另開 issue。

## 共用的 Skills

兩個工具讀 skills 的位置不同，所以同一份 skills 放了兩份：

- Claude Code 讀 `.claude/skills/`
- Antigravity 讀 `.agents/skills/`

兩份內容必須完全相同。修改或新增 skill 時，兩邊都要改；GitHub Actions 的 `Skills in sync` 檢查會在不一致時失敗。
不用 symlink，因為 Windows + GitHub Desktop 預設會把 symlink 變成普通文字檔。

## 規則檔

- [AGENTS.md](../AGENTS.md)：所有 AI 工具共用的主要規則（Antigravity 會自動讀取）。
- [CLAUDE.md](../CLAUDE.md)：只引用 AGENTS.md，再加 Claude Code 專用的補充。
- 規則只寫在 AGENTS.md，避免兩份內容不同步。
