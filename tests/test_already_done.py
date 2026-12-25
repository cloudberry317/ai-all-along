"""scripts/ci/already_done.sh 的測試：用假的 gh 指令回覆執行紀錄，不連網。"""
import datetime as dt
import json
import os
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "ci" / "already_done.sh"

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


def run(tmp_path, now, runs=(), *, period="day", hour=5, event="schedule", run_id="999"):
    """runs：[(id, 整次結果, update job 的結果)]；回傳 (run 輸出, 呼叫過的網址)。"""
    (tmp_path / "gh").write_text(FAKE_GH, encoding="utf-8")
    (tmp_path / "gh").chmod(0o755)
    (tmp_path / "runs.json").write_text(json.dumps(
        {"workflow_runs": [{"id": i, "conclusion": c} for i, c, _ in runs]}))
    for i, _, update in runs:
        jobs = [{"name": "check", "conclusion": "success"}, {"name": "update", "conclusion": update}]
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
        "GITHUB_RUN_ID": run_id,
        "NOW_EPOCH": str(int(tw(now).timestamp())),
    }
    subprocess.run(["bash", str(SCRIPT), "daily.yml", period, str(hour)], env=env, check=True)
    calls = tmp_path / "calls"
    return output.read_text().strip(), calls.read_text().splitlines() if calls.exists() else []


def test_manual_run_always_runs(tmp_path):
    out, calls = run(tmp_path, "2026-12-25T02:00", [(1, "success", "success")], event="workflow_dispatch")
    assert out == "run=true" and calls == []


def test_too_early_is_skipped(tmp_path):
    assert run(tmp_path, "2026-12-25T04:59")[0] == "run=false"


@pytest.mark.parametrize("now", ["2026-12-25T05:00", "2026-12-25T08:30", "2026-12-25T23:59"])
def test_runs_when_nothing_succeeded_yet(tmp_path, now):
    out, calls = run(tmp_path, now)
    assert out == "run=true"
    assert "created=>=2026-12-24T16:00:00Z" in calls[0]  # 台灣時間當天 00:00


def test_skipped_run_does_not_count_as_updated(tmp_path):
    # 太早而跳過的執行，整次結果也是 success，但 update 是 skipped
    assert run(tmp_path, "2026-12-25T06:00", [(1, "success", "skipped")])[0] == "run=true"


def test_updated_run_is_enough(tmp_path):
    runs = [(3, "success", "skipped"), (2, "success", "success"), (1, "failure", "failure")]
    assert run(tmp_path, "2026-12-25T07:00", runs)[0] == "run=false"


def test_run_still_deploying_counts(tmp_path):
    assert run(tmp_path, "2026-12-25T07:00", [(1, None, "success")])[0] == "run=false"


def test_failed_update_or_failed_deploy_is_retried(tmp_path):
    runs = [(2, "failure", "failure"), (1, "failure", "success")]  # 後者是更新好了但部署失敗
    assert run(tmp_path, "2026-12-25T07:00", runs)[0] == "run=true"


def test_run_still_updating_does_not_count(tmp_path):
    assert run(tmp_path, "2026-12-25T07:00", [(1, None, None)])[0] == "run=true"


def test_own_run_is_ignored(tmp_path):
    out, calls = run(tmp_path, "2026-12-25T07:00", [(999, None, None)])
    assert out == "run=true" and len(calls) == 1


@pytest.mark.parametrize("now", ["2026-12-21T06:00", "2026-12-22T09:00", "2026-12-27T23:00"])
def test_week_starts_on_monday_in_taiwan(tmp_path, now):
    out, calls = run(tmp_path, now, period="week", hour=6)
    assert out == "run=true"
    assert "created=>=2026-12-20T16:00:00Z" in calls[0]
