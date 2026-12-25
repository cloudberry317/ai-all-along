# 自動產生的內容存在專用的 `content` 分支

`main` 受 ruleset「Protect main」保護：所有改動都要走 PR，沒有人可以繞過。每天、每週由 GitHub Actions 產生的內容如果直接 commit 到 `main` 會被擋下。
所以自動產生的內容（`data/` 底下的 JSON）改存在專用分支 `content`，`main` 只放程式、網站和文件。部署時把 `main` 的 `site/` 和 `content` 的 `data/` 合在一起發布到 GitHub Pages。

## Considered Options

- 讓 GitHub Actions 繞過 `main` 的保護：照原本的寫法最簡單，但要放寬保護規則，而且個人帳號的 repo 不一定能把 Actions 設成例外。
- 每天開 PR 再自動 merge：紀錄最清楚，但流程最複雜；用 `GITHUB_TOKEN` 開的 PR 不會觸發檢查，還要另外處理。

## Consequences

- `content` 有一條只禁止刪除的 ruleset（2026-12-25 誤刪過一次後加上），內容排程仍可直接寫入。找不到它或少了內容時，部署會停止，網站保留原本的內容（還原方法見 docs/workflow.md）。只有內容排程會寫入；開發的 PR 一律不改 `content`。
- 歷史紀錄仍留在 repo（`content` 分支的 commit），符合 ADR 0001。
- 用 `GITHUB_TOKEN` 推送不會觸發其他流程，所以內容排程推送後要自己呼叫部署，或在同一個流程裡部署。
- 開發網站時用 `data/sample/` 的範例資料；`main` 上的 `data/` 只放範例（`data/sample/`）和產品、術語的文字（`data/seed/`，見 ADR 0008），不會被當成正式內容發布；部署只取 `content` 分支的 `data/`。正式內容還沒產生前，網站顯示「準備中」。
