"""scripts/ci/report_failure.sh 的測試：失敗通知一天最多一次。用假的 gh 指令，不連網。"""
import datetime as dt
import json
import os
import pathlib
import shutil
import subprocess

import pytest
import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "ci" / "report_failure.sh"
WORKFLOWS = ROOT / ".github" / "workflows"

needs_tools = pytest.mark.skipif(not (shutil.which("bash") and shutil.which("jq")), reason="需要 bash 和 jq")

FAKE_GH = r"""#!/usr/bin/env bash
set -euo pipefail
echo "$2" >> "$FAKE_DIR/calls"
name="${2##*/workflows/}"
jq -r "$4" "$FAKE_DIR/${name%%/*}.json"
"""


def run(tmp_path, daily=(), weekly=(), gh=FAKE_GH):
    """daily、weekly：今天失敗過的執行 id。回傳 (結束碼, 輸出, 呼叫過的網址)。"""
    (tmp_path / "gh").write_text(gh, encoding="utf-8")
    (tmp_path / "gh").chmod(0o755)
    for name, ids in (("daily.yml", daily), ("weekly.yml", weekly)):
        (tmp_path / f"{name}.json").write_text(json.dumps({"workflow_runs": [{"id": i} for i in ids]}))
    now = dt.datetime.fromisoformat("2026-12-28T06:00+08:00")
    env = {**os.environ, "PATH": f"{tmp_path}{os.pathsep}{os.environ['PATH']}", "FAKE_DIR": str(tmp_path),
           "GITHUB_REPOSITORY": "owner/repo", "GITHUB_RUN_ID": "999", "NOW_EPOCH": str(int(now.timestamp()))}
    done = subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True, text=True, encoding="utf-8")
    calls = tmp_path / "calls"
    return done.returncode, done.stdout, calls.read_text().splitlines() if calls.exists() else []


@needs_tools
@pytest.mark.parametrize("daily, weekly, code", [
    ([], [], 1),       # 今天第一次失敗：通知
    ([999], [], 1),    # 只查到自己
    ([5], [], 0),      # 每日更新稍早失敗過
    ([], [7], 0),      # 排行更新稍早失敗過，合起來一天一次
    ([999, 5], [], 0),
])
def test_only_the_first_failure_of_the_day_fails_the_run(tmp_path, daily, weekly, code):
    returncode, out, calls = run(tmp_path, daily, weekly)
    assert returncode == code
    assert ("::error::" if code else "::warning::") in out
    assert "status=failure&created=>=2026-12-27T16:00:00Z&" in calls[0]  # 台灣時間今天 00:00


@needs_tools
def test_notifies_when_github_cannot_be_asked(tmp_path):
    assert run(tmp_path, [5], gh="#!/usr/bin/env bash\nexit 1\n")[0] == 1


@pytest.mark.parametrize("name", ["daily", "weekly"])
def test_no_job_fails_the_run_except_the_report(name):
    jobs = yaml.safe_load((WORKFLOWS / f"{name}.yml").read_text(encoding="utf-8"))["jobs"]
    assert set(jobs) == {"check", "update", "deploy", "report"}
    assert jobs["check"]["continue-on-error"] is True and jobs["update"]["continue-on-error"] is True
    assert jobs["update"]["steps"][-1]["id"] == "done"  # 前面有任何一步失敗就不會標記完成
    assert jobs["deploy"]["with"] == {"quiet": True}
    assert set(jobs["report"]["needs"]) == {"check", "update", "deploy"}
    assert "continue-on-error" not in jobs["report"]
    # 排隊時被後來的執行擠掉（取消）不可以用掉今天的通知
    assert "needs.deploy.outputs.applied == 'false'" in jobs["report"]["if"]  # 更正沒套上也要通知
    assert all(f"needs.{j}.result != 'cancelled'" in jobs["report"]["if"] for j in ("update", "deploy"))
    # 時間上限要由步驟先到：整個 job 到時間會變成「取消」，不算失敗
    pipeline = next(s for s in jobs["update"]["steps"] if s.get("id") == "run")
    assert pipeline["timeout-minutes"] < jobs["update"]["timeout-minutes"]

    called = yaml.safe_load((WORKFLOWS / "deploy.yml").read_text(encoding="utf-8"))["jobs"]
    notify = called.pop("applied")  # 只在平常的部署跑，而且就是要讓執行失敗
    assert "inputs.quiet != true" in notify["if"] and "needs.build.outputs.applied == 'false'" in notify["if"]
    steps = {s["id"]: s for s in called["build"]["steps"] if "id" in s}
    assert all(steps[i]["continue-on-error"] is True for i in ("tools", "corrections", "notices"))
    for job in called.values():
        assert job["continue-on-error"] == "${{ inputs.quiet == true }}"  # 平常的部署失敗仍然會通知
        assert job["steps"][-1]["id"] == "done"
