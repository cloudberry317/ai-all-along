# 開發工作流程 (Workflow)

誰寫 code、誰審查、什麼時候可以 merge。網站內容怎麼自動更新、壞了怎麼修，見 [automation.md](automation.md)。

## 角色

| 角色 | 由誰擔任 | 負責 |
| --- | --- | --- |
| **擁有者** | Cloudberry | 決定要做什麼、回答問題，決定「merge」一節列出的例外 |
| **作者 (Author)** | Claude Code | 開分支、寫 code 和文件、開 PR，審查通過後 merge |
| **審查者 (Reviewer)** | `reviewer` 子代理（沒有參與寫作） | 做 **程式碼審查**，留下審查意見 |

用哪個模型、什麼算 `medium` 或 `hard`，見 [AGENTS.md](../AGENTS.md)「省額度」。

## 流程

1. **開工**：擁有者提出需求。會改變 spec 裡的決定時，先更新 spec 或新增 ADR，再寫 code。版面有大改動時，先給擁有者看手機的樣圖。
2. **開分支**：一個 PR 只做一件事。
3. **開 PR**：說明照 `.github/pull_request_template.md`，把 PR 指派給擁有者。
4. **審查**：交給 `reviewer` 子代理，照 AGENTS.md「審查者守則」以 PR 留言回覆。
5. **修改**：被打 ❌ 就修正、推上新 commit，再審一次。同一個 PR 最多審 3 次；第 3 次仍是 ❌，加上 `needs-owner` 標籤、說明卡在哪裡並停下來，等擁有者決定。
6. **merge**：見下一節。

## merge

由 Claude 自己 merge（ADR 0009）。下面全部成立才可以：

1. 這項修改是擁有者要求或同意的，包括 **產品更新檢查** 可以直接上線的項目（見 [automation.md](automation.md)「產品更新檢查」）。
2. 最新一則審查結論是 `✅ 可以 merge`，之後沒有再推新的 commit；merge 時用 `sha` 指定審查過的 commit。
3. `PR checks` 已經跑完而且通過（GitHub 不會擋還沒跑完的 PR，要自己確認）。
4. 沒有 `needs-owner` 標籤。

這些一定要先得到擁有者明確同意，不能只靠審查通過：

- 改變網站方向、會花錢、難以還原的事。
- 加入或拿掉 **產品**、換公司的 **主推**（ADR 0010）。
- 放寬 merge、審查或權限的規則。

merge 後看一次 `main` 上的 `PR checks`、部署紀錄和正式網站，確認真的上線。

## 自動檢查沒跑

PR 開了或推了新 commit，但 `PR checks` 一直沒出現時：

1. **不可以改寫已推送的 commit，也不可以強制推送**（見 AGENTS.md 硬性規則 3）。
2. 先看 PR 是不是和 `main` 有衝突（有衝突時 GitHub 不會跑檢查）：把最新的 `main` merge 進分支、解決衝突後推送，新的 commit 會觸發檢查。
3. 沒有衝突還是沒跑：在 PR 留言「自動檢查沒有啟動」、加 `needs-owner`，停手。擁有者可以在 PR 頁面按關閉再重新打開，讓檢查重跑。

## 分支與 PR 規則

- `main` 永遠是可以上線的狀態，任何人和流程都不直接 push 到 `main`。
- 自動產生的內容只寫在 `content` 分支（ADR 0007），開發的 PR 不改 `content`。
- 分支命名：Claude Code 用 `claude/<簡短主題>`；擁有者隨意，例如 `cloudberry/<主題>`。
- PR 標題與 commit 標題用英文祈使句，例如 `Add daily brief page`；內文可以用中文或英文。
- 一律用 **Squash and merge**，讓 `main` 的歷史一個 PR 一個 commit。merge 後刪除分支。
