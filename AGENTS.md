# AGENTS.md

所有在這個 repo 工作的 AI 工具（Claude Code、Antigravity 等）都要遵守的規則。
這是規則的主檔；其他工具專用的檔案（例如 CLAUDE.md）只引用這份，不重複內容。

## 專案

**AI All Along**（小寫：`ai-all-along`）：一個自動更新 AI 最新開發資訊的靜態網站，讓沒時間研究 AI 的人也能跟上 AI 的發展。
擁有者是 Cloudberry，平常用繁體中文溝通。

## 開工前必讀

| 檔案 | 內容 |
| --- | --- |
| [docs/spec.md](docs/spec.md) | 產品規格：要做什麼、不做什麼 |
| [GLOSSARY.md](GLOSSARY.md) | 名詞定義。程式、文件、UI 文字都用這裡的名詞，避開 _Avoid_ 列出的詞 |
| [docs/adr/](docs/adr/) | 重大技術決定與原因 |
| [docs/workflow.md](docs/workflow.md) | 誰寫 code、誰審查、分支與 PR 規則 |

## 硬性規則

1. **全部免費**：不可以加入需要付費的服務、套件或 API。用免費方案時，在 PR 說明額度限制。
2. **不改 spec 就不改方向**：需求和 spec 或 ADR 衝突時，先問擁有者；決定後更新 spec 或新增 ADR，再寫 code。
3. **不直接 push 到 `main`**，也不可以自己 merge PR。已經推上去的 commit 不可以改寫（不用 `--amend`、rebase 後再推），也不可以強制推送（`-f`、`--force`、`--force-with-lease`、`+分支` 都不行）；自動檢查沒跑時，見 docs/workflow.md「自動檢查沒跑」。開 PR，交給另一個 AI 工具審查；符合條件的由 `Auto merge` 流程自動 merge，其餘由擁有者 merge（見 docs/workflow.md「自動 merge」）。
4. **PR 標題與 commit 標題用英文**；內文可以用中文或英文。
5. **不寫入任何 secret**：API key 只放在 GitHub Secrets。
6. **一個 PR 只做一件事**，PR 說明照 `.github/pull_request_template.md` 寫：作者工具、模型、難度、merge 方式、做了什麼、為什麼、怎麼驗證。用 API 或 CLI 開 PR 不會自動帶入模板，要自己照抄。
7. **和擁有者溝通用繁體中文**，用不懂技術的人也看得懂的說法。
8. **照分工做事**（見 docs/workflow.md「分工」）：spec、GLOSSARY、ADR 和規則檔只由 Claude Code 修改；網站畫面由 Antigravity 做；背後的自動化由 Claude Code 做。不是自己負責的部分，先提出再動手。

## 省額度

AI 工具的免費額度有限，做事時照這些規則：

1. **工作切小**：一個 issue / PR 只做一件小而明確的事。
2. **只讀需要的檔案**：不要一開始就掃整個 repo；先讀本檔，再打開和這件工作有關的檔案。
3. **審查只看改動**：用 `gh pr diff` 看 PR 的改動，加上必讀規則檔，不重讀整個 repo。
4. **依難度選模型，做事和審查都一樣**：issue 和 PR 都標 `medium` 或 `hard` 標籤（作者標）。思考程度（effort）所有模型一律用 `medium`：Claude Code 的子代理寫在設定檔（`effort: medium`），主對話和排程在指令或設定裡選 medium；Antigravity 在主對話或 Automations 的設定裡選，能選的地方都選 medium。

本專案只用四個模型：Claude Opus 5.5、Claude Sonnet 5.5、Gemini 4 Neon、Gemini 4 Hydrogen。

| 難度 | Claude Code（做事 / 審查） | Antigravity（做事 / 審查） |
| --- | --- | --- |
| `medium` | Sonnet 5.5：`small-task` / `reviewer` 子代理 | Gemini 4 Hydrogen：`small-task` / `reviewer` agent |
| `hard` | Opus 5.5：主對話 / `reviewer-hard` 子代理 | Gemini 4 Neon：主對話（審查也在主對話做） |

`medium`：照 spec、資料格式和現有寫法就做得出來、不用做設計決定的工作，例如照 DESIGN.md 做一個頁面、寫一個照格式產生資料的腳本。

**一定算 `hard`**，就算標了 `medium` 也一樣：
- 沒有標難度的 issue 或 PR。
- 改到 `.github/`（GitHub Actions）、API key、secret 或權限設定。
- 改到 spec、GLOSSARY、ADR、AGENTS.md、CLAUDE.md、docs/workflow.md、`.claude/`、`.agents/`。
- 架構或很多工作都會用到的共用部分（例如網站骨架、Gemini 共用模組）。
- 決定內容品質的主要提示詞（每日精選、內容審查、各家 AI、本週焦點）。
- 跨很多頁面或版面複雜的工作（例如首頁、各家 AI 頁、整站檢查）。
- 拿不準的時候。

子代理設定在 `.claude/agents/`（Claude Code）和 `.agents/agents/`（Antigravity），兩邊格式不同，不需要內容相同。
Antigravity 的設定只能選 `flash` / `pro` 等級，不能寫模型名稱：`flash` = Gemini 4 Hydrogen，`pro` = Gemini 4 Neon（Antigravity 選單上寫成「Gemini 4 Neon (Pro)」）。主對話和 Automations 選 Gemini 4 Neon (Pro)，`medium` 的工作和審查再交給設成 `flash` 的 agent；`hard` 的工作和審查在 Neon 的主對話裡做。

## 文件與名詞

- 新名詞或名詞改變：更新 `GLOSSARY.md`（必須留在 repo 根目錄）。
- 重大、難以回頭的決定：在 `docs/adr/` 新增 ADR，編號接續。
- 格式依 `domain-modeling` skill。

## Skills

這個 repo 附有共用 skills，兩份內容相同：

- Claude Code：`.claude/skills/`
- Antigravity：`.agents/skills/`

修改 skill 時兩邊都要改，來源與授權記錄在各自資料夾的 `README.md`。

| Skill | 用途 |
| --- | --- |
| `grill-with-docs` | 和擁有者逐題釐清需求，並更新 spec / GLOSSARY / ADR |
| `grilling`、`domain-modeling` | `grill-with-docs` 需要的子 skill |
| `frontend-design` | 設計網站 UI |

## 審查者守則

擔任審查者時（見 docs/workflow.md）：

- 只審別的工具寫的 PR，不審自己寫的。
- 檢查：符合 spec 與 ADR、正確性與 bug、secret 外洩、是否仍免費、名詞是否和 GLOSSARY 一致。
- 以 PR 留言給出意見，留言裡要有一行 `審查者：Claude Code` 或 `審查者：Antigravity`（全形冒號）和一行 `審查模型：<模型名稱>`，最後一行寫 `✅ 可以 merge` 或 `❌ 需要修改`，後面不要再加其他文字。自動 merge 靠署名和最後一行判斷。
- 不擋 merge 的建議，每一條都以「小建議：」開頭（不用「順帶一提」「小提醒」等其他說法）；同一輪另外在收尾 issue #70 留一則留言，每條一行「小建議：（PR #<編號>）<內容>」。擋 merge 的問題不要標成小建議。
