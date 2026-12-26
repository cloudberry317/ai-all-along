"""scripts/run_weekly.py 的單元測試：不連網，Arena 用 tests/fixtures/ranking/。"""
import datetime as dt
import json
import pathlib
import subprocess
import sys

from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_ranking  # noqa: E402
import run_weekly  # noqa: E402

# 排程在 UTC 週日 23:xx 跑 = 台灣週一 2026-12-14，ISO 週 2026-W51
NOW = dt.datetime(2026, 12, 13, 23, 20, tzinfo=dt.timezone.utc)
WEEK = "2026-W51"
FIXTURES = ROOT / "tests" / "fixtures" / "ranking"
LOADER = make_ranking.load_dir_loader(FIXTURES)


def text(s):
    return {"zh": f"{s} 中文", "en": f"{s} English"}


def write_brief(data_dir, date, ids):
    folder = data_dir / "brief"
    folder.mkdir(parents=True, exist_ok=True)
    items = [{"id": i, "category": "products", "title": text(i), "teaser": text(i + " t"),
              "summary": text(i + " s"), "url": f"https://example.com/{i}", "source": "ithome",
              "published_at": "2026-12-12T00:00:00Z"} for i in ids]
    (folder / f"{date}.json").write_text(json.dumps(
        {"date": date, "generated_at": "2026-12-12T23:05:00Z", "items": items}), encoding="utf-8")


def valid(kind, path):
    schema = json.loads((ROOT / "schemas" / f"{kind}.schema.json").read_text(encoding="utf-8"))
    data = json.loads(path.read_text(encoding="utf-8"))
    assert list(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(data)) == []
    return data


def test_first_run_writes_every_block(tmp_path):
    write_brief(tmp_path, "2026-12-13", ["a-1", "a-2", "a-3", "a-4"])
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_OK

    assert not (tmp_path / "highlights").exists()  # 本週焦點由每日排程做
    rk = valid("ranking", tmp_path / "ranking" / "latest.json")
    assert rk["week"] == WEEK and (tmp_path / "ranking" / "2026-12-14.json").exists()
    tools = valid("tools", tmp_path / "tools" / "latest.json")
    assert any(c["models"] for c in tools["companies"])  # 模型來自這週的排行
    terms = valid("terms", tmp_path / "terms" / "latest.json")
    assert terms["terms"]
    assert not list(tmp_path.rglob("*.tmp"))


def test_ranking_failure_keeps_old_ranking_and_tools_keep_models(tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    old_ranking = (tmp_path / "ranking" / "latest.json").read_text(encoding="utf-8")
    old_models = {c["id"]: c["models"] for c in valid("tools", tmp_path / "tools" / "latest.json")["companies"]}

    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")

    later = NOW + dt.timedelta(days=7)
    code = run_weekly.run_weekly(tmp_path, later, ranking_loader=broken)
    assert code == run_weekly.EXIT_PARTIAL
    assert (tmp_path / "ranking" / "latest.json").read_text(encoding="utf-8") == old_ranking
    assert not (tmp_path / "ranking" / "2026-12-21.json").exists()
    tools = valid("tools", tmp_path / "tools" / "latest.json")
    assert {c["id"]: c["models"] for c in tools["companies"]} == old_models


def test_invalid_output_is_not_written(monkeypatch, tmp_path):
    import make_terms
    monkeypatch.setattr(make_terms, "make_terms", lambda *a, **k: {"generated_at": "bad", "terms": []})
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_PARTIAL
    assert not (tmp_path / "terms" / "latest.json").exists()


def test_every_step_failing_returns_error(monkeypatch, tmp_path):
    import make_terms
    import make_tools

    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")
    monkeypatch.setattr(make_tools, "make_tools", lambda *a, **k: None)
    monkeypatch.setattr(make_terms, "make_terms", lambda *a, **k: None)
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=broken)
    assert code == run_weekly.EXIT_ERROR
    assert not any((tmp_path / k).exists() for k in ("ranking", "tools", "terms"))


def test_run_never_calls_ai():
    code = "import sys; sys.path.insert(0, 'scripts'); import run_weekly; sys.exit('lib.gemini' in sys.modules)"
    assert subprocess.run([sys.executable, "-c", code], cwd=ROOT).returncode == 0


def test_cli(tmp_path):
    code = run_weekly.main(["--data-dir", str(tmp_path), "--ranking-input-dir", str(FIXTURES),
                            "--now", "2026-12-13T23:20:00Z"])
    assert code == 0
    valid("tools", tmp_path / "tools" / "latest.json")


def swap_top_two(path):
    """把聊天排行前兩名對調，之後和這份比就會有升降。"""
    data = json.loads(path.read_text(encoding="utf-8"))
    first, second = data["boards"][0]["models"][:2]
    first["raw_name"], second["raw_name"] = second["raw_name"], first["raw_name"]
    path.write_text(json.dumps(data), encoding="utf-8")


def chat_previous_ranks(data_dir):
    chat = valid("ranking", data_dir / "ranking" / "latest.json")["boards"][0]["models"]
    return [m["previous_rank"] for m in chat[:2]]


def test_ranks_are_compared_with_a_week_ago_not_yesterday(tmp_path):
    folder = tmp_path / "ranking"
    run_weekly.run_weekly(tmp_path, NOW - dt.timedelta(days=7), ranking_loader=LOADER)
    swap_top_two(folder / "2026-12-07.json")
    # 改成每天跑以前的檔名是週次，照樣要認得
    (folder / "2026-12-07.json").rename(folder / "2026-W50.json")
    run_weekly.run_weekly(tmp_path, NOW - dt.timedelta(days=1), ranking_loader=LOADER)
    assert chat_previous_ranks(tmp_path) == [None, None]  # 前一份才 6 天，還沒滿一週

    for days in range(7):  # 每天都和一週前比，不拿昨天的檔案來比
        assert run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=days), ranking_loader=LOADER) == run_weekly.EXIT_OK
        assert chat_previous_ranks(tmp_path) == [2, 1]
    # 12/14 那份滿一週了，改和它比，名次一樣
    run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=7), ranking_loader=LOADER)
    assert chat_previous_ranks(tmp_path) == [1, 2]


def files(data_dir):
    return {str(p.relative_to(data_dir)): p.read_text(encoding="utf-8") for p in data_dir.rglob("*.json")}


def test_nothing_is_written_when_nothing_changed(tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    before = files(tmp_path)
    # 第一次跑沒有前一份可比，滿 7 天才有，在那之前都沒有變動
    for days in (1, 6):
        assert run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=days), ranking_loader=LOADER) == run_weekly.EXIT_OK
        assert files(tmp_path) == before
    run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=7), ranking_loader=LOADER)
    before = files(tmp_path)
    run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=14), ranking_loader=LOADER)  # 又一個週一，只有週次不同
    assert files(tmp_path) == before


def test_companies_keep_old_models_when_the_ranking_cannot_be_saved(monkeypatch, tmp_path):
    save = run_weekly._save

    def refuse_ranking(data_dir, kind, data, names):
        if kind == "ranking":
            raise ValueError("ranking 不符合 schema")
        save(data_dir, kind, data, names)
    monkeypatch.setattr(run_weekly, "_save", refuse_ranking)
    assert run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER) == run_weekly.EXIT_PARTIAL
    assert not any(c["models"] for c in valid("tools", tmp_path / "tools" / "latest.json")["companies"])


def test_rerun_in_the_same_week_keeps_new_marks(tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    for kind, pick in (("tools", lambda d: d["companies"][0]["apps"][0]), ("terms", lambda d: d["terms"][-1])):
        path = tmp_path / kind / "latest.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        pick(data)["is_new"] = True
        marked = pick(data)["id"]
        path.write_text(json.dumps(data), encoding="utf-8")
        run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
        data = valid(kind, path)
        items = data["terms"] if kind == "terms" else run_weekly._apps(data)
        assert [i["id"] for i in items if i["is_new"]] == [marked]
        if kind == "terms":
            assert items[0]["id"] == marked  # 新的排最前面
    # 下一週就不再是新的
    run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=7), ranking_loader=LOADER)
    assert not any(t["is_new"] for t in valid("terms", tmp_path / "terms" / "latest.json")["terms"])


def test_retry_after_arena_failure_updates_the_models_too(tmp_path):
    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")

    hour = dt.timedelta(hours=1)
    assert run_weekly.run_weekly(tmp_path, NOW, ranking_loader=broken) == run_weekly.EXIT_PARTIAL
    terms = (tmp_path / "terms" / "latest.json").read_text(encoding="utf-8")
    assert run_weekly.run_weekly(tmp_path, NOW + hour, ranking_loader=LOADER) == run_weekly.EXIT_OK
    assert (tmp_path / "terms" / "latest.json").read_text(encoding="utf-8") == terms
    assert any(c["models"] for c in valid("tools", tmp_path / "tools" / "latest.json")["companies"])

    # 其他部分都好了，Arena 讀不到仍算失敗，後面的排程才會再試
    before = files(tmp_path)
    assert run_weekly.run_weekly(tmp_path, NOW + 2 * hour, ranking_loader=broken) == run_weekly.EXIT_PARTIAL
    assert files(tmp_path) == before


def test_retry_after_companies_failed_catches_up_with_the_ranking(monkeypatch, tmp_path):
    with monkeypatch.context() as m:
        m.setattr(run_weekly.make_tools, "make_tools", lambda *a, **k: None)
        assert run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER) == run_weekly.EXIT_PARTIAL
    later = NOW + dt.timedelta(hours=1)
    assert run_weekly.run_weekly(tmp_path, later, ranking_loader=LOADER) == run_weekly.EXIT_OK
    assert any(c["models"] for c in valid("tools", tmp_path / "tools" / "latest.json")["companies"])


def test_an_app_added_midweek_is_new_until_the_week_ends(tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    path = tmp_path / "tools" / "latest.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    added = data["companies"][0]["apps"].pop()["id"]  # 當作週一還沒有這個產品
    path.write_text(json.dumps(data), encoding="utf-8")

    def new_after(days):
        run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=days), ranking_loader=LOADER)
        return [a["id"] for a in run_weekly._apps(valid("tools", path)) if a["is_new"]]

    assert [new_after(d) for d in (2, 3, 6)] == [[added]] * 3  # 週三加入，到週日都是新的
    assert new_after(7) == []


def test_models_below_the_top_ten_reach_the_makers_page(monkeypatch, tmp_path):
    def loader(subset):
        rows = LOADER(subset)
        if subset != "agent":
            return rows
        overall = [r for r in rows if r["organization"] != "TestOrg"]
        filler = [{**overall[0], "rank": 10 + i, "model_name": f"Filler {i}", "organization": "Other"} for i in range(9)]
        return overall + filler + [{**overall[0], "rank": 40, "model_name": "DeepSeek-V9", "organization": "DeepSeek"}]

    def names():
        companies = valid("tools", tmp_path / "tools" / "latest.json")["companies"]
        return [m["name"] for c in companies if c["id"] == "deepseek" for m in c["models"]]

    assert run_weekly.run_weekly(tmp_path, NOW, ranking_loader=loader) == run_weekly.EXIT_OK
    boards = valid("ranking", tmp_path / "ranking" / "latest.json")["boards"]
    assert max(len(b["models"]) for b in boards) <= 10
    assert "DeepSeek-V9" in names()


def test_missing_app_texts_keep_the_old_file_and_the_other_steps_still_write(tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    before = files(tmp_path)
    for kind in ("ranking", "terms"):
        (tmp_path / kind / "latest.json").unlink()
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER, tools_seed=tmp_path / "missing.json")
    assert code == run_weekly.EXIT_PARTIAL
    assert files(tmp_path) == before  # 產品留著舊檔，排行和名詞照常寫回來


def test_terms_added_on_two_days_of_a_week_stay_sorted(tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    path = tmp_path / "terms" / "latest.json"
    full = valid("terms", path)
    by_name = sorted((t["name"].lower(), t["id"]) for t in full["terms"])
    early, late = by_name[1][1], by_name[-1][1]

    def add_on(days, *not_yet):
        """那天之前還沒有 not_yet 這幾個名詞。"""
        data = json.loads(path.read_text(encoding="utf-8"))
        data["terms"] = [t for t in data["terms"] if t["id"] not in not_yet]
        path.write_text(json.dumps(data), encoding="utf-8")
        run_weekly.run_weekly(tmp_path, NOW + dt.timedelta(days=days), ranking_loader=LOADER)
        return [t["id"] for t in valid("terms", path)["terms"]]

    add_on(1, late)
    ids = add_on(3, early)
    # 兩個都是新的，排最前面，彼此照字母，不照加入的先後；其餘也照字母
    assert ids == [early, late] + [i for _, i in by_name if i not in (early, late)]
