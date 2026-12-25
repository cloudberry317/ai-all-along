#!/usr/bin/env bash
# 每日、每週流程共用：判斷這一次排程要不要跑。
#
#   bash scripts/ci/already_done.sh <workflow 檔名> <day|week> <最早幾點>
#
# GitHub 的排程常常晚好幾個小時才開始，有時整個漏掉，所以每個流程一天排很多次，
# 由這個腳本決定真正要跑的是哪一次：
# - 手動觸發（不是 schedule）：一律跑。
# - 台灣時間還沒到「最早幾點」：太早，跳過（留給後面的排程，新聞才夠新）。
# - 今天（day）或本週（week，從週一算起）已經更新成功：跳過。
# - 其他：跑。前一次失敗（例如 Gemini 忙線）時，下一次排程就會自動再試。
#
# 「更新成功」看的是名叫 update 的 job，不是整次執行的結果：被跳過的執行，GitHub 也算 success。
# 更新好了、還在部署的執行也算；部署失敗的不算，下一次排程會重來。
# 日期、週次都用台灣時間。輸出 run=true/false 給 GITHUB_OUTPUT。
# 需要 GH_TOKEN 和 GITHUB_REPOSITORY。NOW_EPOCH（選用）是測試用的現在時間。
set -euo pipefail

workflow="${1:?需要 workflow 檔名，例如 daily.yml}"
period="${2:?需要 day 或 week}"
not_before="${3:?需要最早幾點（台灣時間，0–23）}"
now="${NOW_EPOCH:-$(date +%s)}"

out() {
  echo "$1"
  echo "run=$2" >> "${GITHUB_OUTPUT:-/dev/null}"
  exit 0
}

tw() { TZ=Asia/Taipei date -d "@$now" "$1"; }

today=$(tw +%F)
case "$period" in
  day)  start_day="$today" ;;
  week) start_day=$(date -d "$today -$(( $(tw +%u) - 1 )) days" +%F) ;;
  *)    echo "第二個參數要是 day 或 week" >&2; exit 2 ;;
esac

if [ "${GITHUB_EVENT_NAME:-}" != "schedule" ]; then
  out "不是排程觸發（${GITHUB_EVENT_NAME:-未知}），照常執行" true
fi

if [ "$(tw +%-H)" -lt "$not_before" ]; then
  out "台灣時間 $(tw +%H:%M)，還沒到 $not_before 點，留給後面的排程，跳過" false
fi

# 台灣時間那天 00:00 換成 UTC，給 GitHub 的 created 篩選用。
since=$(date -u -d "$start_day 00:00 +0800" +%Y-%m-%dT%H:%M:%SZ)

# 還沒結束的執行 conclusion 是 null，也要看：它可能已經更新好、正在部署。
runs=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs?created=>=$since&per_page=100" \
  --jq '.workflow_runs[] | select(.conclusion == null or .conclusion == "success") | .id')

for id in $runs; do
  [ "$id" != "${GITHUB_RUN_ID:-}" ] || continue
  updated=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$id/jobs?per_page=100" \
    --jq 'any(.jobs[]; .name == "update" and .conclusion == "success")')
  if [ "$updated" = true ]; then
    out "從 $start_day（台灣時間）起已經更新成功（執行 $id），跳過" false
  fi
done
out "從 $start_day（台灣時間）起還沒有更新成功，照常執行" true
