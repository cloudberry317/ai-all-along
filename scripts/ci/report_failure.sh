#!/usr/bin/env bash
# 每日更新和排行更新共用：這次失敗時，決定要不要通知擁有者。
#
#   bash scripts/ci/report_failure.sh
#
# GitHub 在一次執行「失敗」時寄通知。排程一天會試很多次，擁有者決定一天最多收一次（2026-12-28），所以：
# - 今天（台灣時間）兩個流程都還沒有失敗過：讓這次執行失敗（結束碼 1），GitHub 會通知。
# - 今天已經通知過：只在執行頁面留下警告，這次執行算成功。會不會再試不看這個，見 already_done.sh。
# 查不到紀錄時當作還沒通知過，寧可多通知一次。
#
# 需要 GH_TOKEN 和 GITHUB_REPOSITORY。NOW_EPOCH（選用）是測試用的現在時間。
set -euo pipefail

now="${NOW_EPOCH:-$(date +%s)}"
today=$(TZ=Asia/Taipei date -d "@$now" +%F)
since=$(date -u -d "$today 00:00 +0800" +%Y-%m-%dT%H:%M:%SZ)

for workflow in daily.yml weekly.yml; do
  earlier=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs?status=failure&created=>=$since&per_page=100" \
    --jq "[.workflow_runs[] | select((.id | tostring) != \"${GITHUB_RUN_ID:-}\")][0].id // empty") || earlier=""
  if [ -n "$earlier" ]; then
    echo "::warning::這次更新失敗，網站照舊顯示上一次的內容。今天已經通知過（執行 $earlier），不再通知"
    exit 0
  fi
done
echo "::error::這次更新失敗，網站照舊顯示上一次的內容，後面的排程會再試。原因見這次執行裡失敗的步驟"
exit 1
