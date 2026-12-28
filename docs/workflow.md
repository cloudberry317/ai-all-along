# 開發工作流程 (Workflow)

> 這份文件定義誰寫 code、誰審查、分支與 PR 的規則、什麼時候可以 merge，以及網站內容怎麼自動更新。
> 產品內容見 [spec.md](spec.md)，名詞見 [GLOSSARY.md](../GLOSSARY.md)，重大決定見 [adr/](adr/)。

## 角色

| 角色 | 由誰擔任 | 負責 |
| --- | --- | --- |
| **擁有者** | Cloudberry | 決定要做什麼、回答問題、選要做的項目；決定「merge」一節列出的例外。 |
| **作者 (Author)** | Claude Code | 開分支、寫 code 和文件、開 PR，審查通過後 merge。 |
| **審查者 (Reviewer)** | Claude Code 的 `reviewer` 子代理（沒有參與寫作） | 對 PR 做 **程式碼審查**，留下審查意見。 |
| **內容產生器** | GitHub Actions（每日內容用 Gemini，排行更新不用 AI） | 每天產生網站內容（不經 PR，見下方「自動內容」）。 |
| **內容審查者** | GitHub Actions + 第二次 Gemini 呼叫 | 對自動產生的內容做 **內容審查**（見 ADR 0002）。 |

## 模型

工作依難度標 `medium` 或 `hard`，用的模型和什麼一定算 `hard`，見 AGENTS.md「省額度」。

## 程式碼審查流程

1. **開工**：擁有者提出需求。如果需求會改變 spec 裡的決定，先更新 spec 或新增 ADR，再寫 code。
   版面有大改動時，先給擁有者看手機的樣圖。
2. **開分支**，一個 PR 只做一件事。
3. **開 PR**：說明照 `.github/pull_request_template.md`；把 PR 指派給擁有者。
4. **審查**：交給 `reviewer` 子代理，只看改動。重點：是否符合 spec 與 ADR、有沒有 bug、有沒有洩漏 secret、是否仍然免費、名詞是否和 GLOSSARY 一致。
   結果以 PR 留言呈現，格式見 AGENTS.md「審查者守則」。
5. **修改**：被打 ❌ 就修正、推上新 commit，再審一次。同一個 PR 最多審 3 次；第 3 次仍是 ❌，加上 `needs-owner` 標籤、說明卡在哪裡並停下來，等擁有者決定。
6. **merge**：見下一節。

### merge

2026-12-25 起由 Claude 自己 merge（擁有者決定，見 ADR 0009）。下面全部成立才可以：

1. 這項修改是擁有者要求或同意的。
2. 最新一則審查結論是 `✅ 可以 merge`，之後沒有再推新的 commit；merge 時用 `sha` 指定審查過的 commit。
3. `PR checks` 已經跑完而且通過（GitHub 不會擋還沒跑完的 PR，要自己確認）。
4. 沒有 `needs-owner` 標籤。

這些一定要先得到擁有者明確同意，不能只靠審查通過：

- 改變網站方向、會花錢、難以還原的事。
- 新增、移除或改寫 **產品**、**名詞** 的文字（見 ADR 0008）。
- 放寬 merge、審查或權限的規則。

merge 後看一次 `main` 上的 `PR checks`、部署紀錄和正式網站，確認真的上線。

### 自動檢查沒跑

PR 開了或推了新 commit，但 `PR checks` 一直沒出現時：

1. **不可以改寫已推送的 commit，也不可以強制推送**（`--amend` 後再推、rebase 後再推、`-f`、`--force`、`--force-with-lease`、`+分支` 都不行）。
2. 先看 PR 是不是和 `main` 有衝突（有衝突時 GitHub 不會跑檢查）：把最新的 `main` merge 進分支、解決衝突後推送，新的 commit 會觸發檢查。
3. 沒有衝突還是沒跑：在 PR 留言「自動檢查沒有啟動」、加 `needs-owner`，停手。擁有者可以在 PR 頁面按關閉再重新打開，讓檢查重跑。

## 分支與 PR 規則

- `main` 永遠是可以上線的狀態，任何人和流程都不直接 push 到 `main`。
- 自動產生的內容只寫在 `content` 分支（見 ADR 0007），開發的 PR 不改 `content`。
- 分支命名：
  - Claude Code：`claude/<簡短主題>`
  - 擁有者自己：隨意，例如 `cloudberry/<主題>`
- **PR 標題與 commit 標題用英文**，用祈使句，例如 `Add daily brief page`。
- PR 內文與 commit 內文可以用中文或英文。
- 一律用 **Squash and merge**，讓 `main` 的歷史一個 PR 一個 commit。
- merge 後刪除分支。

## 自動內容

依 spec 與 ADR 0001、0002、0008：

- **每日精選** 與 **本週焦點**（每天台灣時間 05:00 以後）、**模型排行** 與 **公司列表**（每天，有變動才更新）由 GitHub Actions 產生，
  其中每日精選經 **內容審查** 通過後（本週焦點照抄審過的文字），和其他內容一起 commit 到 `content` 分支並自動部署上線，不開 PR、不需要人工確認（見 ADR 0007）。
- GitHub 的排程常常晚好幾個小時才開始，偶爾整個漏掉，所以每日更新和排行更新都排很多次；時間到了而且還沒更新成功的第一次才會真的跑，其他的自動跳過；內容好了但部署失敗時，後面的排程只重新部署（`scripts/ci/already_done.sh`）。
- 產品的事實資料、**最近更新** 和模型的 **定位** 在 `main` 的 `config/tools.yaml`、`config/app-updates.yaml`、`config/model-positioning.yaml`，部署時由 `scripts/apply_tool_list.py` 套上去；改了這些檔案，merge 後會自動部署。這一步失敗時不擋部署，網站先用 `content` 分支的產品資料（沒有 **最近更新** 和 **定位**，更正也還沒套上），所以 merge 後要看一下部署紀錄。
- 已經發布的新聞寫錯時，在 `config/news-corrections.yaml` 對照原文寫更正，merge 後自動部署；`content` 分支不動。
- 某次產生失敗時保留上一次的內容，網站標出內容的日期；後面的排程會自動再試。打開一篇新聞原文最多 20 秒，超過就只用來源的簡介；每日更新產生內容最多 55 分鐘、超過就停止並算失敗。整個 `update` 另有 60 分鐘的上限，只是預防：那算「取消」，不會通知，後面的排程會再試。
- 每日更新和排行更新（含它們的部署）失敗時，擁有者一天最多收到一次 GitHub 通知（2026-12-28 擁有者決定）：今天第一次失敗的執行顯示失敗，之後的只在執行頁面留警告、執行顯示成功（`scripts/ci/report_failure.sh`）。所以要看那次更新有沒有成功，看 `update` 這個 job，不要只看整次執行的顏色。
- **公司列表** 和 **產品比較** 的文字不由 Gemini 寫：在 `main` 的 `data/seed/`，由 Claude 寫、擁有者同意後才改（**產品更新檢查**，ADR 0008）。排行更新只把這些文字和最新排行合起來，不呼叫 AI。改了 `config/tools.yaml` 的產品、`config/model-series.yaml`、`config/terms.yaml` 或 `data/seed/`，merge 後手動觸發一次 Rankings update（Actions → Rankings update → Run workflow，檔名仍是 `weekly.yml`），不用等到隔天。
- 呼叫 Gemini 要省額度：一個步驟只呼叫一次（例如 10 則一次寫完、一次審完）、呼叫之間留間隔；遇到每日額度用完的錯誤不要一直重試。
- Gemini API key 只放在 GitHub Secrets，不可以寫進任何檔案。

### content 分支不見了

`content` 是網站正式內容的唯一來源，不可以刪除。找不到它時，每日更新、排行更新和部署都會停止並顯示失敗；分支還在但少了任何一種內容時，部署會停止。兩種情況網站都保留原本的內容。

還原方法：
1. 查刪除前的最後一個 commit：`gh api "repos/cloudberry317/ai-all-along/activity?ref=refs/heads/content"`，找 `branch_deletion` 那一筆的 `before`。
2. 把那個 commit 原樣推回去，不改寫歷史：`git fetch origin <commit>`，再 `git push origin <commit>:refs/heads/content`。
3. 手動觸發一次 Deploy site，確認網站讀得到資料。

## 之後想再用 Antigravity

2026-12-25 起暫時不用 Antigravity 開發（擁有者決定），移除了 Antigravity 的設定、第二份 skills、兩份 skills 是否相同的檢查，以及兩個工具互相審查用的 `Auto merge` 流程。
它們都還在 commit `aac0170`，要恢復時開一個 PR 取回：

```
git checkout aac0170 -- .agents .github/workflows/auto-merge.yml .github/workflows/skills-sync.yml scripts/ci/auto_merge.sh
```

再把 `.claude/skills/` 目前的內容複製到 `.agents/skills/`，並用 `git show aac0170:docs/workflow.md` 參考當時的分工、互審和排程規則。同一個 PR 也要改回 AGENTS.md 和本檔的分工，並新增一則 ADR 取代 ADR 0009。

## 規則檔

- [AGENTS.md](../AGENTS.md)：所有 AI 工具共用的主要規則。
- [CLAUDE.md](../CLAUDE.md)：只引用 AGENTS.md，再加 Claude Code 專用的補充。
- 規則只寫在 AGENTS.md，避免兩份內容不同步。
