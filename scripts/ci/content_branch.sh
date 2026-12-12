#!/usr/bin/env bash
# 每日、每週流程共用：準備和推送 content 分支（正式內容只在這個分支，見 ADR 0007）。
#
#   bash scripts/ci/content_branch.sh checkout          # 在 ./content 放好 content 分支；不存在就建立（不含任何檔案）
#   bash scripts/ci/content_branch.sh commit "<訊息>"   # 有變動才 commit 並推送；輸出 changed=true/false 給 GITHUB_OUTPUT
#
# 要在 main 的 checkout 根目錄執行。只動 content/ 這個 worktree，不碰 main。
set -euo pipefail

DIR=content
BRANCH=content

case "${1:-}" in
  checkout)
    # ls-remote 結束碼：0 有這個分支、2 沒有；其他（例如網路錯誤）直接失敗，不要誤建新分支。
    code=0
    git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null || code=$?
    if [ "$code" -ne 0 ] && [ "$code" -ne 2 ]; then
      echo "查不到 content 分支（git ls-remote 結束碼 $code）" >&2
      exit 1
    fi
    if [ "$code" -eq 0 ]; then
      git fetch --depth=1 origin "$BRANCH"
      git worktree add -B "$BRANCH" "$DIR" FETCH_HEAD
    else
      echo "content 分支不存在，建立一個新的（沒有歷史、沒有檔案）"
      git worktree add --detach "$DIR"
      git -C "$DIR" checkout --orphan "$BRANCH"
      git -C "$DIR" rm -rfq --ignore-unmatch .
      git -C "$DIR" clean -fdxq
    fi
    mkdir -p "$DIR/data"
    ;;
  commit)
    msg="${2:?需要 commit 訊息}"
    git -C "$DIR" add -A data
    if git -C "$DIR" diff --cached --quiet; then
      echo "content 沒有變動"
      echo "changed=false" >> "${GITHUB_OUTPUT:-/dev/null}"
      exit 0
    fi
    git -C "$DIR" -c user.name="github-actions[bot]" \
      -c user.email="41898273+github-actions[bot]@users.noreply.github.com" \
      commit -qm "$msg"
    git -C "$DIR" push origin "HEAD:refs/heads/$BRANCH"
    echo "changed=true" >> "${GITHUB_OUTPUT:-/dev/null}"
    ;;
  *)
    echo "用法：$0 checkout | commit <訊息>" >&2
    exit 2
    ;;
esac
