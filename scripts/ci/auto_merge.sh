#!/usr/bin/env bash
# 檢查一個 PR 是否符合自動 merge 條件；符合就 squash merge 並觸發部署。
# 條件見 docs/workflow.md「自動 merge」。需要環境變數：GH_TOKEN、REPO、OWNER。
set -euo pipefail
pr="$1"
log() { echo "PR #$pr: $*"; }

# 改到這些路徑的 PR 一律由擁有者手動 merge。
PROTECTED_RE='^(\.github/|docs/spec\.md$|docs/adr/|docs/workflow\.md$|GLOSSARY\.md$|AGENTS\.md$|CLAUDE\.md$|\.claude/|\.agents/|config/|mockups/|scripts/ci/)'

info=$(gh api "repos/$REPO/pulls/$pr")
[ "$(jq -r .state <<<"$info")" = open ] || { log "not open"; exit 0; }
[ "$(jq -r .draft <<<"$info")" = false ] || { log "draft"; exit 0; }
[ "$(jq -r .base.ref <<<"$info")" = main ] || { log "base is not main"; exit 0; }
head_ref=$(jq -r .head.ref <<<"$info")
head_sha=$(jq -r .head.sha <<<"$info")
[ "$(jq -r .head.repo.full_name <<<"$info")" = "$REPO" ] || { log "fork PR"; exit 0; }

case "$head_ref" in
  claude/*) author_tool="Claude Code" ;;
  antigravity/*) author_tool="Antigravity" ;;
  *) log "branch $head_ref is not from an AI tool"; exit 0 ;;
esac

if jq -e '.labels[].name | select(. == "manual-merge" or . == "needs-owner")' <<<"$info" >/dev/null; then
  log "has manual-merge or needs-owner label"; exit 0
fi

files=$(gh api "repos/$REPO/pulls/$pr/files?per_page=100" --jq '.[] | .filename, (.previous_filename // empty)')
if [ "$(jq -r .changed_files <<<"$info")" -gt 100 ]; then log "too many files"; exit 0; fi
if grep -Eq "$PROTECTED_RE" <<<"$files"; then
  log "touches protected paths:"; grep -E "$PROTECTED_RE" <<<"$files"; exit 0
fi

# 最後一次推送的時間（head commit 的 committer 時間）。
head_time=$(gh api "repos/$REPO/commits/$head_sha" --jq .commit.committer.date)

# 找最新一則審查結論：擁有者帳號留的、含「審查者：<工具>」署名、結尾是 ✅ 或 ❌。
verdict=$(gh api "repos/$REPO/issues/$pr/comments?per_page=100" | jq -r --arg owner "$OWNER" '
  [ .[] | select(.user.login == $owner)
        | select(.body | test("審查者：(Claude Code|Antigravity)"))
        | select(.body | test("(✅ 可以 merge|❌ 需要修改)\\s*$")) ]
  | last // empty
  | [ (.body | capture("審查者：(?<t>Claude Code|Antigravity)").t),
      (if (.body | test("✅ 可以 merge\\s*$")) then "pass" else "fail" end),
      .created_at ] | @tsv')
[ -n "$verdict" ] || { log "no review verdict yet"; exit 0; }
IFS=$'\t' read -r reviewer result reviewed_at <<<"$verdict"
[ "$reviewer" != "$author_tool" ] || { log "reviewer is the same tool as the author"; exit 0; }
[ "$result" = pass ] || { log "latest verdict is ❌"; exit 0; }
[[ "$reviewed_at" > "$head_time" ]] || { log "new commits after the review"; exit 0; }

# 所有檢查都要完成且成功（不算這個流程自己），而且一定要有 PR checks。
runs=$(gh api "repos/$REPO/commits/$head_sha/check-runs?per_page=100" --jq '[.check_runs[] | select(.name != "evaluate")]')
jq -e 'any(.[]; .name == "checks")' <<<"$runs" >/dev/null || { log "PR checks have not run"; exit 0; }
if jq -e 'any(.[]; .status != "completed")' <<<"$runs" >/dev/null; then log "checks still running"; exit 0; fi
if jq -e 'any(.[]; (.conclusion | IN("success","skipped","neutral")) | not)' <<<"$runs" >/dev/null; then
  log "some checks failed"; exit 0
fi

log "all conditions met, merging"
gh api -X PUT "repos/$REPO/pulls/$pr/merge" -f merge_method=squash -f sha="$head_sha" >/dev/null
# 用 GITHUB_TOKEN merge 不會觸發 push 事件，所以手動觸發部署。
gh workflow run deploy.yml --repo "$REPO" --ref main || log "deploy dispatch failed"
