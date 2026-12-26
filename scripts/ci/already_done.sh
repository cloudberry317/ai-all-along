#!/usr/bin/env bash
# 每日更新和排行更新共用：判斷這一次排程要做什麼。
#
#   bash scripts/ci/already_done.sh <workflow 檔名> <day|week> <最早幾點>
#
# GitHub 的排程常常晚好幾個小時才開始，有時整個漏掉，所以每個流程一天排很多次，
# 由這個腳本決定這一次要做什麼，輸出 action 給 GITHUB_OUTPUT：
# - run：更新內容。手動觸發一律是 run；排程則是時間到了，而且今天（day）或
#   本週（week，從週一算起）還沒更新成功。前一次失敗（例如 Gemini 忙線）時，下一次就會再試。
# - redeploy：內容已經更新好，但最近一次部署失敗。只重新部署，不重新產生內容。
# - skip：太早（台灣時間還沒到「最早幾點」，留給後面的排程，新聞才夠新），或已經做完。
#
# 「更新成功」的意思是 update 這個 job 成功，而且裡面「Commit to the content branch」真的有跑。
# 不能只看執行或 job 的結果：什麼都沒做就跳過的，GitHub 也算 success。
# 日期、週次都用台灣時間。需要 GH_TOKEN 和 GITHUB_REPOSITORY。NOW_EPOCH（選用）是測試用的現在時間。
set -euo pipefail

workflow="${1:?需要 workflow 檔名，例如 daily.yml}"
period="${2:?需要 day 或 week}"
not_before="${3:?需要最早幾點（台灣時間，0–23）}"
now="${NOW_EPOCH:-$(date +%s)}"

out() {
  echo "$1"
  echo "action=$2" >> "${GITHUB_OUTPUT:-/dev/null}"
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
  out "不是排程觸發（${GITHUB_EVENT_NAME:-未知}），照常執行" run
fi

if [ "$(tw +%-H)" -lt "$not_before" ]; then
  out "台灣時間 $(tw +%H:%M)，還沒到 $not_before 點，留給後面的排程，跳過" skip
fi

# 台灣時間那天 00:00 換成 UTC，給 GitHub 的 created 篩選用。
since=$(date -u -d "$start_day 00:00 +0800" +%Y-%m-%dT%H:%M:%SZ)
# 由新到舊；還沒結束的執行也要看，它可能已經更新好、正在部署。
runs=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$workflow/runs?created=>=$since&per_page=100" \
  --jq '.workflow_runs | sort_by(.id) | reverse | .[].id')

# 由新到舊找兩件事：有沒有更新成功（done_by），和最近一次部署的結果（last_deploy）。
# 更新成功那次可能因為內容沒有變動而沒部署；更早只成功一部分的那次有部署但失敗，所以要繼續往前找。
done_by=""
last_deploy=""
for id in $runs; do
  [ "$id" != "${GITHUB_RUN_ID:-}" ] || continue
  # deploy.yml 是被呼叫的流程，它的 job 名稱是「deploy / <job>」。
  state=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$id/jobs?per_page=100" --jq '
    [ any(.jobs[]; .name == "update" and .conclusion == "success"
          and any(.steps[]?; .name == "Commit to the content branch" and .conclusion == "success")),
      ( [ .jobs[] | select(.name == "deploy" or (.name | startswith("deploy / "))) ] as $d
        | if any($d[]; .name == "deploy / deploy" and .conclusion == "success") then "ok"
          elif any($d[]; .conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out") then "failed"
          elif any($d[]; .conclusion != "skipped") then "running"
          elif ($d | length) == 0 then "unlisted"
          else "none" end )
    ] | "\(.[0]) \(.[1])"')
  read -r updated deploy <<<"$state"
  # 還沒列出部署的 job：剛更新成功的正要部署，其他的不會部署。
  if [ "$deploy" = unlisted ]; then
    if [ "$updated" = true ]; then deploy=running; else deploy=none; fi
  fi
  if [ "$updated" = true ] && [ -z "$done_by" ]; then done_by="$id"; fi
  if [ "$deploy" != none ] && [ -z "$last_deploy" ]; then last_deploy="$deploy"; fi
  if [ -n "$done_by" ] && [ -n "$last_deploy" ]; then break; fi
done
if [ -n "$done_by" ]; then
  if [ "$last_deploy" = failed ]; then
    out "從 $start_day（台灣時間）起已經更新內容（執行 $done_by），但部署失敗，只重新部署" redeploy
  fi
  out "從 $start_day（台灣時間）起已經更新成功（執行 $done_by），跳過" skip
fi
out "從 $start_day（台灣時間）起還沒有更新成功，照常執行" run
