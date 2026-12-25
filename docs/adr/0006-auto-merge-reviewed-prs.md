# 審查通過的 PR 自動 merge，重要檔案仍由擁有者 merge

> 2026-12-25 起由 [ADR 0009](0009-claude-merges-after-review.md) 取代。

為了讓第一版能在擁有者不常在線時持續前進，符合條件的 PR 由 GitHub Actions 的 `Auto merge` 流程自動 merge：
另一個 AI 工具審查給 `✅ 可以 merge`、所有檢查通過、審查後沒有新 commit、而且沒有改到 GitHub Actions、spec、ADR、規則檔、清單（`config/`）或設計稿。
改到這些地方的 PR 仍由擁有者手動 merge，因為它們決定 AI 怎麼做事；如果 AI 能自動 merge 對這些檔案的修改，就能改掉限制自己的規則。

AI 工具本身不按 merge，由 repo 預設分支上的流程判斷；PR 無法修改正在執行的判斷邏輯。

## Considered Options

- 全部由擁有者 merge：最安全，但擁有者不在時工作會停住。
- 全部自動 merge：最快，但 AI 可以改掉自己的規則。
- 用 GitHub 內建的 auto-merge 加必要審查：兩個工具共用擁有者的帳號，無法對自己的 PR 按「核准」，所以改用審查留言的署名與結論判斷。

## Consequences

- 審查留言必須有 `審查者：<工具>` 署名和固定格式的結論，否則不會自動 merge。
- 用 `GITHUB_TOKEN` merge 不會觸發其他流程，所以 `Auto merge` 會另外觸發部署。
