# Claude 審查通過後自己 merge，取代兩個工具互審的自動 merge

2026-12-25 擁有者決定：開發只用 Claude Code，暫時不用 Antigravity；PR 由沒有參與寫作的 `reviewer` 子代理審查，審查和 `PR checks` 都通過後，由 Claude 自己 merge。取代 ADR 0006。

ADR 0006 的 `Auto merge` 流程要求審查者和作者是不同的工具。只剩一個工具後，它不會 merge 任何 PR，卻仍在每次留言和檢查後執行，而且有寫入權限，所以移除。

## Considered Options

- 全部由擁有者 merge：最安全，但擁有者不想逐一處理 PR。
- 放寬 `Auto merge`，接受同一個工具的審查：仍要維護一個有寫入權限的流程，好處只是少一個步驟。

## Consequences

- 作者和審查者是同一家的模型，可能有相同的盲點。改到方向、產品文字、或放寬規則時，仍要擁有者明確同意；2027-01-01 起，現有產品的文字除外（ADR 0010）。
- GitHub 不會擋住檢查還沒跑完的 PR，merge 前要自己確認。
- 想再用 Antigravity 時，舊設定都還在 commit `aac0170`：`.agents`、`.github/workflows/auto-merge.yml`、`.github/workflows/skills-sync.yml`、`scripts/ci/auto_merge.sh`，當時的分工在 `docs/workflow.md`。恢復時另寫 ADR 取代本文。
