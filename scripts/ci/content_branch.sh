#!/usr/bin/env bash
# 每日更新、排行更新和部署共用：讀取和推送 content 分支（正式內容只在這個分支，見 ADR 0007）。
#
#   bash scripts/ci/content_branch.sh checkout          # 在 ./content 放好 content 分支，給更新流程寫入
#   bash scripts/ci/content_branch.sh commit "<訊息>"   # 有變動才 commit 並推送；輸出 changed=true/false 給 GITHUB_OUTPUT
#   bash scripts/ci/content_branch.sh export <資料夾>   # 把內容複製到資料夾，給部署用；少了任何一種內容就失敗
#
# 要在 main 的 checkout 根目錄執行。只動 content/ 這個 worktree，不碰 main。
# 找不到 content 分支時一律失敗，不另建空的：不然網站會變空白（2026-12-25 誤刪過一次）。還原方法見 docs/workflow.md。
set -euo pipefail

DIR=content
BRANCH=content

# 網站要用的內容，每種都要有 latest.json。
KINDS="brief highlights ranking tools"

# ls-remote 結束碼：0 有這個分支、2 沒有；其他是查不到（例如網路錯誤）。
fetch_content() {
  local code=0
  git ls-remote --exit-code --heads origin "refs/heads/$BRANCH" >/dev/null || code=$?
  if [ "$code" -eq 2 ]; then
    echo "::error::GitHub 上沒有 content 分支，可能被誤刪。這次停止，網站保留原本的內容。還原方法見 docs/workflow.md「content 分支不見了」" >&2
    exit 1
  elif [ "$code" -ne 0 ]; then
    echo "::error::查不到 content 分支（git ls-remote 結束碼 $code），這次停止" >&2
    exit 1
  fi
  git fetch --depth=1 origin "$BRANCH"
}

case "${1:-}" in
  checkout)
    fetch_content
    git worktree add -B "$BRANCH" "$DIR" FETCH_HEAD
    mkdir -p "$DIR/data"
    ;;
  commit)
    msg="${2:?需要 commit 訊息}"
    rm -rf "$DIR/data/terms"  # 名詞解釋已經拿掉，順便清掉 content 分支上的舊檔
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
  export)
    out="${2:?需要輸出的資料夾}"
    fetch_content
    mkdir -p "$out"
    git archive FETCH_HEAD | tar -x -C "$out"
    for kind in $KINDS; do
      if [ ! -s "$out/data/$kind/latest.json" ]; then
        echo "::error::content 分支少了 data/$kind/latest.json，這次不部署，網站保留原本的內容" >&2
        exit 1
      fi
    done
    ;;
  *)
    echo "用法：$0 checkout | commit <訊息> | export <資料夾>" >&2
    exit 2
    ;;
esac
