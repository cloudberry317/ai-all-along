@AGENTS.md

## Claude Code 專用

- 專案規則都在上面的 AGENTS.md，這裡只放 Claude Code 才需要的補充。
- Claude Code 的分支命名：`claude/<簡短主題>`。
- 在雲端（Claude 專案、排程）只能用 `gh api` 操作 GitHub，`gh pr`、`gh issue` 這類指令會被擋。例如看 PR 改動：`gh api repos/cloudberry317/ai-all-along/pulls/<編號> -H "Accept: application/vnd.github.diff"`。
- 子代理已在 `.claude/agents/` 設好。
