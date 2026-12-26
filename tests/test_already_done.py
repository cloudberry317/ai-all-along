"""scripts/ci/already_done.sh 的測試：用假的 gh 指令回覆執行紀錄，不連網。"""
import datetime as dt
import json
import os
import pathlib
import shutil
import subprocess

import pytest
import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "ci" / "already_done.sh"
COMMIT = "Commit to the content branch"

pytestmark = pytest.mark.skipif(not (shutil.which("bash") and shutil.which("jq")), reason="需要 bash 和 jq")

# 假的 gh：照網址讀預先寫好的 JSON，再套用 --jq；每次呼叫的網址記到 calls。
FAKE_GH = r"""#!/usr/bin/env bash
set -euo pipefail
echo "$2" >> "$FAKE_DIR/calls"
case "$2" in
  */workflows/*/runs*) file=runs.json ;;
  */jobs*) id="${2##*/runs/}"; file="jobs-${id%%/*}.json" ;;
esac
jq -r "$4" "$FAKE_DIR/$file"
"""


def tw(text):
    return dt.datetime.fromisoformat(text + "+08:00")


def job(name, conclusion, steps=()):
    return {"name": name, "conclusion": conclusion, "steps": [{"name": n, "conclusion": c} for n, c in steps]}


def updated(deploy="success", *, update="success"):
    """真的更新過內容的執行；deploy 是部署的結果（None = 還在部署）。"""
    return [job("check", "success"), job("update", update, [(COMMIT, "success")]),
            job("deploy / build", "success"), job("deploy / deploy", deploy)]


# 太早或已做完而跳過的執行
SKIPPED = [job("check", "success"), job("update", "skipped"), job("deploy", "skipped")]
# 排到隊時才發現不用跑：update 是 success，但裡面的步驟都跳過
NOOP = [job("check", "success"), job("update", "success", [(COMMIT, "skipped")]), job("deploy", "skipped")]
FAILED = [job("check", "success"), job("update", "failure", [(COMMIT, "success")]), job("deploy", "skipped")]
# 更新成功但內容沒有變動，不用部署
UNCHANGED = updated()[:2] + [job("deploy", "skipped")]
# 只成功一部分（照樣 commit、部署），部署也失敗
PARTLY_DEPLOY_FAILED = updated("failure", update="failure")
REDEPLOYED = [job("check", "success"), job("update", "skipped"),
              job("deploy / build", "success"), job("deploy / deploy", "success")]


def run(tmp_path, now, runs=(), *, period="day", hour=5, event="schedule", gh=FAKE_GH, check=True):
    """runs：每次執行的 jobs，由舊到新；回傳 (action, 呼叫過的網址)。"""
    (tmp_path / "gh").write_text(gh, encoding="utf-8")
    (tmp_path / "gh").chmod(0o755)
    (tmp_path / "runs.json").write_text(json.dumps({"workflow_runs": [{"id": i} for i in range(1, len(runs) + 1)]}))
    for i, jobs in enumerate(runs, 1):
        (tmp_path / f"jobs-{i}.json").write_text(json.dumps({"jobs": jobs}))
    output = tmp_path / "output"
    output.write_text("")
    env = {
        **os.environ,
        "PATH": f"{tmp_path}{os.pathsep}{os.environ['PATH']}",
        "FAKE_DIR": str(tmp_path),
        "GITHUB_OUTPUT": str(output),
        "GITHUB_REPOSITORY": "owner/repo",
        "GITHUB_EVENT_NAME": event,
        "GITHUB_RUN_ID": "999",
        "NOW_EPOCH": str(int(tw(now).timestamp())),
    }
    done = subprocess.run(["bash", str(SCRIPT), "daily.yml", period, str(hour)], env=env, check=check)
    calls = tmp_path / "calls"
    action = output.read_text().strip().removeprefix("action=")
    return (action if done.returncode == 0 else "error"), calls.read_text().splitlines() if calls.exists() else []


def test_manual_run_always_runs(tmp_path):
    assert run(tmp_path, "2026-12-25T02:00", [updated()], event="workflow_dispatch") == ("run", [])


def test_too_early_is_skipped(tmp_path):
    assert run(tmp_path, "2026-12-25T04:59")[0] == "skip"


@pytest.mark.parametrize("now", ["2026-12-25T05:00", "2026-12-25T08:30", "2026-12-25T23:59"])
def test_runs_when_nothing_succeeded_yet(tmp_path, now):
    action, calls = run(tmp_path, now)
    assert action == "run"
    assert "/workflows/daily.yml/runs?created=>=2026-12-24T16:00:00Z&" in calls[0]  # 台灣時間當天 00:00


@pytest.mark.parametrize("runs, action", [
    ([SKIPPED], "run"),
    ([NOOP], "run"),
    ([FAILED], "run"),
    ([[job("check", "success"), job("update", None, [(COMMIT, None)])]], "run"),  # 還在更新，不算
    ([updated(update="failure")], "run"),  # 排行更新只成功一部分
    ([updated()], "skip"),
    ([FAILED, updated(), SKIPPED, NOOP], "skip"),
    ([updated(None)], "skip"),  # 正在部署
    ([UNCHANGED], "skip"),
    ([updated("failure")], "redeploy"),
    ([updated("cancelled")], "redeploy"),
    ([updated()[:2] + [job("deploy / build", "failure"), job("deploy / deploy", "skipped")]], "redeploy"),
    ([updated("failure"), NOOP, SKIPPED], "redeploy"),
    ([updated("failure"), REDEPLOYED, SKIPPED], "skip"),
    ([updated(), updated("failure")], "redeploy"),  # 手動再更新一次，但沒部署成功
    # 第一次只成功一部分又部署失敗，下一次全部成功但內容沒有變動、沒有部署
    ([PARTLY_DEPLOY_FAILED, UNCHANGED], "redeploy"),
    ([PARTLY_DEPLOY_FAILED, UNCHANGED, SKIPPED, NOOP], "redeploy"),
    ([PARTLY_DEPLOY_FAILED, UNCHANGED, REDEPLOYED], "skip"),
    ([PARTLY_DEPLOY_FAILED, UNCHANGED, updated(None)[:1] + updated(None)[2:]], "skip"),  # 正在重新部署
    ([PARTLY_DEPLOY_FAILED, updated()[:2]], "skip"),  # 剛更新好，部署的 job 還沒列出來
    ([updated("failure"), [job("check", None)]], "redeploy"),  # 另一個排程才剛開始
    ([updated(update="failure"), UNCHANGED], "skip"),
    ([PARTLY_DEPLOY_FAILED], "run"),
])
def test_action(tmp_path, runs, action):
    assert run(tmp_path, "2026-12-25T07:00", runs)[0] == action


def test_github_error_fails_instead_of_updating_again(tmp_path):
    gh = FAKE_GH.replace("  */jobs*)", "  */jobs*) exit 1 ;;\n  never)")
    assert run(tmp_path, "2026-12-25T07:00", [updated()], gh=gh, check=False)[0] == "error"


@pytest.mark.parametrize("now", ["2026-12-21T06:00", "2026-12-22T09:00", "2026-12-27T23:00"])
def test_week_starts_on_monday_in_taiwan(tmp_path, now):
    action, calls = run(tmp_path, now, period="week", hour=6)
    assert action == "run"
    assert "created=>=2026-12-20T16:00:00Z" in calls[0]


@pytest.mark.parametrize("name, period", [("daily", "day"), ("weekly", "day")])
def test_workflow_uses_the_names_the_script_looks_for(name, period):
    wf = yaml.safe_load((ROOT / ".github" / "workflows" / f"{name}.yml").read_text(encoding="utf-8"))
    jobs = wf["jobs"]
    assert COMMIT in [s.get("name") for s in jobs["update"]["steps"]]
    assert jobs["deploy"]["uses"].endswith("/deploy.yml")
    called = yaml.safe_load((ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8"))
    # 只重新部署時 update 是跳過的；沒有明寫 if，GitHub 會連發布一起跳過
    assert "!cancelled()" in jobs["deploy"]["if"]
    assert all("!cancelled()" in called["jobs"][j]["if"] for j in ("build", "deploy"))
    for job_name in ("check", "update"):
        assert any(f"already_done.sh {name}.yml {period} " in s.get("run", "") for s in jobs[job_name]["steps"])
