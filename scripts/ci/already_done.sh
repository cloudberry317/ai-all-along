#!/usr/bin/env bash
# 每日、每週流程共用：判斷這一次要不要跑。
#
#   bash scripts/ci/already_done.sh <workflow 檔名> <day|week>
#
# 手動觸發（不是 schedule）一律要跑。排程觸發時，如果這個 workflow 在今天（day）
# 或本週（week，從週一算起）已經有一次成功，就跳過：第二個排程只是備用，
# 補 GitHub 偶爾漏掉的排程，不重跑已經成功的更新。日期、週次都用台灣時間。
# 輸出 run=true/false 給 GITHUB_OUTPUT。需要 GH_TOKEN 和 GITHUB_REPOSITORY。
set -euo pipefail

workflow="${1:?需要 workflow 檔名，例如 daily.yml}"
period="${2:?需要 day 或 week}"

out() {
  echo "$1"
  echo "run=$2" >> "${GITHUB_OUTPUT:-/dev/null}"
  exit 0
}

if [ "${GITHUB_EVENT_NAME:-}" != "schedule" ]; then
  out "不是排程觸發（${GITHUB_EVENT_NAME:-未知}），照常執行" true
fi

today=$(TZ=Asia/Taipei date +%F)
case "$period" in
  day)  start_day="$today" ;;
  week) start_day=$(date -d "$today -$(( $(TZ=Asia/Taipei date +%u) - 1 )) days" +%F) ;;
  *)    echo "第二個參數要是 day 或 week" >&2; exit 2 ;;
esac
# 台灣時間那天 00:00 換成 UTC，給 GitHub 的 created 篩選用。
since=$(date -u -d "$start_day 00:00 +0800" +%Y-%m-%dT%H:%M:%SZ)

count=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs?status=success&created=>=$since&per_page=1" \
  --jq '.total_count')

if [ "$count" -gt 0 ]; then
  out "從 $start_day（台灣時間）起已經成功跑過 $count 次，這次是備用排程，跳過" false
fi
out "從 $start_day（台灣時間）起還沒有成功的紀錄，照常執行" true
