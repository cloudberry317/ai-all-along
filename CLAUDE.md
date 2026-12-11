@AGENTS.md

## Claude Code 專用

- 專案規則都在上面的 AGENTS.md，這裡只放 Claude Code 才需要的補充。
- Claude Code 的分支命名：`claude/<簡短主題>`。
- Skills 讀取位置是 `.claude/skills/`；改了任何 skill，記得把 `.agents/skills/` 也同步成一樣。
- 在雲端（Claude 專案、排程）只能用 `gh api` 操作 GitHub，`gh pr`、`gh issue` 這類指令會被擋。例如看 PR 改動：`gh api repos/cloudberry317/ai-all-along/pulls/<編號> -H "Accept: application/vnd.github.diff"`。
- 思考程度用 medium；子代理已在 `.claude/agents/` 設好。
- 審查 Antigravity 開的 PR 時，可以用 `/code-review`，再依 AGENTS.md 的「審查者守則」留言。
