"""scripts/ci/content_branch.sh 的測試：用本機的假遠端，不連網。"""
import pathlib
import shutil
import subprocess

import pytest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "ci" / "content_branch.sh"
KINDS = ["brief", "highlights", "ranking", "tools"]

pytestmark = pytest.mark.skipif(not (shutil.which("bash") and shutil.which("git")), reason="需要 bash 和 git")


def git(cwd, *args):
    subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                   cwd=cwd, check=True, capture_output=True)


def run(cwd, *args):
    return subprocess.run(["bash", str(SCRIPT), *args], cwd=cwd, capture_output=True, text=True)


@pytest.fixture
def repo(tmp_path):
    """假的 GitHub（remote.git）和一份 main 的 checkout（work），還沒有 content 分支。"""
    git(tmp_path, "init", "-q", "--bare", "-b", "main", "remote.git")
    git(tmp_path, "clone", "-q", "remote.git", "work")
    work = tmp_path / "work"
    git(work, "checkout", "-q", "-B", "main")
    git(work, "commit", "-q", "--allow-empty", "-m", "main")
    git(work, "push", "-q", "origin", "main")
    return work


def push_content(work, kinds=KINDS):
    git(work, "checkout", "-q", "--orphan", "seed")
    for kind in kinds:
        path = work / "data" / kind / "latest.json"
        path.parent.mkdir(parents=True)
        path.write_text(f'{{"kind": "{kind}"}}')
        git(work, "add", str(path))
    git(work, "commit", "-q", "-m", "content")
    git(work, "push", "-q", "origin", "seed:content")
    git(work, "checkout", "-q", "main")


@pytest.mark.parametrize("args", [("checkout",), ("export", "_content")])
def test_missing_branch_stops_and_is_not_recreated(repo, args):
    result = run(repo, *args)
    assert result.returncode == 1
    assert "沒有 content 分支" in result.stderr
    remote = subprocess.run(["git", "ls-remote", "--heads", "origin", "content"], cwd=repo, capture_output=True, text=True)
    assert remote.stdout == "" and not (repo / "content").exists()


def test_unreachable_remote_stops(repo):
    git(repo, "remote", "set-url", "origin", str(repo / "nowhere"))
    result = run(repo, "export", "_content")
    assert result.returncode == 1 and "查不到 content 分支" in result.stderr


def test_a_similar_branch_name_does_not_count(repo):
    git(repo, "push", "-q", "origin", "main:refs/heads/old/content")
    assert run(repo, "export", "_content").returncode == 1


def test_export_copies_the_content(repo):
    push_content(repo)
    result = run(repo, "export", "_content")
    assert result.returncode == 0, result.stderr
    assert sorted(p.parent.name for p in (repo / "_content" / "data").glob("*/latest.json")) == KINDS


def test_export_stops_when_a_kind_is_missing(repo):
    push_content(repo, [k for k in KINDS if k != "ranking"])
    result = run(repo, "export", "_content")
    assert result.returncode == 1 and "data/ranking/latest.json" in result.stderr


def test_checkout_then_commit_pushes_the_change(repo, tmp_path, monkeypatch):
    push_content(repo)
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    assert run(repo, "checkout").returncode == 0
    (repo / "content" / "data" / "brief" / "latest.json").write_text("{}")
    result = run(repo, "commit", "Daily update")
    assert result.returncode == 0, result.stderr
    assert out.read_text() == "changed=true\n"
    shutil.rmtree(repo / "_content", ignore_errors=True)
    assert run(repo, "export", "_content").returncode == 0
    assert (repo / "_content" / "data" / "brief" / "latest.json").read_text() == "{}"


def test_commit_clears_the_old_glossary_data(repo):
    push_content(repo, [*KINDS, "terms"])
    assert run(repo, "checkout").returncode == 0
    assert run(repo, "commit", "Rankings update").returncode == 0
    assert run(repo, "export", "_content").returncode == 0
    assert sorted(p.name for p in (repo / "_content" / "data").iterdir()) == KINDS
