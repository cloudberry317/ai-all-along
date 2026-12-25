"""scripts/run_weekly.py 的單元測試：不連網，Arena 用 tests/fixtures/ranking/，Gemini 用假的回覆。"""
import datetime as dt
import json
import pathlib
import re
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_highlights  # noqa: E402
import make_ranking  # noqa: E402
import run_weekly  # noqa: E402
from lib import gemini  # noqa: E402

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


@pytest.fixture
def fake_gemini(monkeypatch):
    """依回覆格式（schema）回答：挑本週焦點、整理模型名稱、寫各家 AI 文字；審查一律通過。"""
    calls = []

    def gen(prompt, schema=None, **kwargs):
        calls.append(prompt)
        props = (schema or {}).get("properties", {})
        if "results" in props:
            ids = dict.fromkeys(re.findall(r'"id": "([^"]+)"', prompt))
            return {"results": [{"id": i, "pass": True, "problems": []} for i in ids]}
        if "ids" in props:
            return {"ids": re.findall(r'"id": "([a-z0-9-]+)"', prompt)[:5]}
        if "models" in props:
            raws = dict.fromkeys(re.findall(r'"raw_name": "([^"]+)"', prompt))
            return {"models": [{"raw_name": r, "name": r.replace("-", " ").title()} for r in raws]}
        if "items" in props:
            ids = dict.fromkeys(re.findall(r'"id": "((?:model|app):[a-z0-9-]+)"', prompt.split("回覆 JSON")[0]))
            return {"items": [{"id": i, "blurb": text(i), "best_for": text(i), "highlight": text(i)} for i in ids]}
        raise AssertionError("沒想到的 Gemini 呼叫")

    monkeypatch.setattr(gemini, "generate_json", gen)
    return calls


def test_first_run_writes_every_block(fake_gemini, tmp_path):
    write_brief(tmp_path, "2026-12-13", ["a-1", "a-2", "a-3", "a-4"])
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_OK

    hl = valid("highlights", tmp_path / "highlights" / "latest.json")
    assert hl["week"] == WEEK and (tmp_path / "highlights" / f"{WEEK}.json").exists()
    rk = valid("ranking", tmp_path / "ranking" / "latest.json")
    assert rk["week"] == WEEK and (tmp_path / "ranking" / f"{WEEK}.json").exists()
    tools = valid("tools", tmp_path / "tools" / "latest.json")
    assert any(c["models"] for c in tools["companies"])  # 模型來自這週的排行
    terms = valid("terms", tmp_path / "terms" / "latest.json")
    assert terms["terms"]  # 沒有新名詞也從起始內容產出
    assert not list(tmp_path.rglob("*.tmp"))


def test_no_daily_picks_yet_skips_highlights_but_writes_the_rest(fake_gemini, tmp_path):
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_OK  # 不夠資料不算失敗
    assert not (tmp_path / "highlights").exists()
    for kind in ("ranking", "tools", "terms"):
        valid(kind, tmp_path / kind / "latest.json")


def test_ranking_failure_keeps_old_ranking_and_tools_keep_models(fake_gemini, tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    old_ranking = (tmp_path / "ranking" / "latest.json").read_text(encoding="utf-8")
    old_models = {c["id"]: c["models"] for c in valid("tools", tmp_path / "tools" / "latest.json")["companies"]}

    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")

    later = NOW + dt.timedelta(days=7)
    code = run_weekly.run_weekly(tmp_path, later, ranking_loader=broken)
    assert code == run_weekly.EXIT_PARTIAL
    assert (tmp_path / "ranking" / "latest.json").read_text(encoding="utf-8") == old_ranking
    assert not (tmp_path / "ranking" / "2026-W52.json").exists()
    tools = valid("tools", tmp_path / "tools" / "latest.json")
    assert tools["generated_at"].startswith("2026-12-20")
    assert {c["id"]: c["models"] for c in tools["companies"]} == old_models


def test_highlights_failure_keeps_previous_file(fake_gemini, monkeypatch, tmp_path):
    (tmp_path / "highlights").mkdir()
    (tmp_path / "highlights" / "latest.json").write_text("previous", encoding="utf-8")
    write_brief(tmp_path, "2026-12-13", ["a-1", "a-2", "a-3"])

    def boom(items, now=None):
        raise gemini.QuotaExhaustedError("quota")

    monkeypatch.setattr(make_highlights, "make_highlights", boom)
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_PARTIAL
    assert (tmp_path / "highlights" / "latest.json").read_text(encoding="utf-8") == "previous"
    valid("ranking", tmp_path / "ranking" / "latest.json")


def test_invalid_output_is_not_written(fake_gemini, monkeypatch, tmp_path):
    import make_terms
    monkeypatch.setattr(make_terms, "make_terms", lambda *a, **k: {"generated_at": "bad", "terms": []})
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_PARTIAL
    assert not (tmp_path / "terms" / "latest.json").exists()


def test_every_step_failing_returns_error(monkeypatch, tmp_path):
    def boom(prompt, **kw):
        raise gemini.QuotaExhaustedError("quota")

    monkeypatch.setattr(gemini, "generate_json", boom)
    import make_terms
    import make_tools
    monkeypatch.setattr(make_tools, "make_tools", lambda *a, **k: None)
    monkeypatch.setattr(make_terms, "make_terms", lambda *a, **k: None)
    write_brief(tmp_path, "2026-12-13", ["a-1", "a-2", "a-3"])
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    assert code == run_weekly.EXIT_ERROR
    assert not any((tmp_path / k).exists() for k in ("highlights", "ranking", "tools", "terms"))


def test_cli(fake_gemini, tmp_path):
    code = run_weekly.main(["--data-dir", str(tmp_path), "--ranking-input-dir", str(FIXTURES),
                            "--now", "2026-12-13T23:20:00Z"])
    assert code == 0
    valid("tools", tmp_path / "tools" / "latest.json")


def test_highlights_skipped_and_rest_failing_returns_error(monkeypatch, tmp_path):
    import make_terms
    import make_tools

    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")

    monkeypatch.setattr(make_tools, "make_tools", lambda *a, **k: None)
    monkeypatch.setattr(make_terms, "make_terms", lambda *a, **k: None)
    # 沒有每日精選 → 本週焦點略過（不算失敗），其他三步都失敗 → 一塊都沒寫入
    code = run_weekly.run_weekly(tmp_path, NOW, ranking_loader=broken)
    assert code == run_weekly.EXIT_ERROR


def test_rerun_in_the_same_week_still_compares_with_last_week(fake_gemini, tmp_path):
    week_ago = NOW - dt.timedelta(days=7)
    run_weekly.run_weekly(tmp_path, week_ago, ranking_loader=LOADER)
    # 上週檔案裡把聊天前兩名對調，這週就會有升降
    path = tmp_path / "ranking" / "2026-W50.json"
    last = json.loads(path.read_text(encoding="utf-8"))
    first, second = last["boards"][0]["models"][:2]
    first["raw_name"], second["raw_name"] = second["raw_name"], first["raw_name"]
    path.write_text(json.dumps(last), encoding="utf-8")

    for _ in range(2):  # 第二次是同一週重跑
        assert run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER) == run_weekly.EXIT_OK
        chat = valid("ranking", tmp_path / "ranking" / "latest.json")["boards"][0]["models"]
        assert [m["previous_rank"] for m in chat[:2]] == [2, 1]


def test_rerun_in_the_same_week_keeps_new_marks(fake_gemini, tmp_path):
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


def test_only_missing_redoes_just_the_failed_parts(fake_gemini, monkeypatch, tmp_path):
    write_brief(tmp_path, "2026-12-13", ["a-1", "a-2", "a-3"])

    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")

    assert run_weekly.run_weekly(tmp_path, NOW, ranking_loader=broken) == run_weekly.EXIT_PARTIAL
    before = {k: (tmp_path / k / "latest.json").read_text(encoding="utf-8") for k in ("highlights", "terms")}
    later = NOW + dt.timedelta(hours=1)
    assert run_weekly.run_weekly(tmp_path, later, ranking_loader=LOADER, only_missing=True) == run_weekly.EXIT_OK
    for kind, content in before.items():
        assert (tmp_path / kind / "latest.json").read_text(encoding="utf-8") == content
    # 補上排行後，各家 AI 也跟著更新
    assert any(c["models"] for c in valid("tools", tmp_path / "tools" / "latest.json")["companies"])

    fake_gemini.clear()
    assert run_weekly.run_weekly(tmp_path, later, ranking_loader=broken, only_missing=True) == run_weekly.EXIT_OK
    assert fake_gemini == []  # 都寫好了，什麼都不做
    next_week = NOW + dt.timedelta(days=7)
    assert run_weekly.run_weekly(tmp_path, next_week, ranking_loader=broken, only_missing=True) == run_weekly.EXIT_PARTIAL


def test_only_missing_redoes_tools_that_are_behind_the_ranking(fake_gemini, monkeypatch, tmp_path):
    def broken(subset):
        raise make_ranking.RankingError("Arena 資料異常")

    hour = dt.timedelta(hours=1)
    tools = tmp_path / "tools" / "latest.json"
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=broken)  # 各家 AI 已寫，但沒有排行
    with monkeypatch.context() as m:  # 第二次補上排行，換各家 AI 失敗
        m.setattr(run_weekly.make_tools, "make_tools", lambda *a, **k: None)
        code = run_weekly.run_weekly(tmp_path, NOW + hour, ranking_loader=LOADER, only_missing=True)
        assert code == run_weekly.EXIT_PARTIAL
    assert not any(c["models"] for c in valid("tools", tools)["companies"])
    assert run_weekly.run_weekly(tmp_path, NOW + 2 * hour, ranking_loader=LOADER, only_missing=True) == run_weekly.EXIT_OK
    assert any(c["models"] for c in valid("tools", tools)["companies"])


def test_only_missing_retries_an_app_without_text(fake_gemini, tmp_path):
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER)
    path = tmp_path / "tools" / "latest.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    missing = data["companies"][0]["apps"].pop()["id"]  # 上次文字沒寫成，所以沒放
    path.write_text(json.dumps(data), encoding="utf-8")
    run_weekly.run_weekly(tmp_path, NOW, ranking_loader=LOADER, only_missing=True)
    app = next(a for a in run_weekly._apps(valid("tools", path)) if a["id"] == missing)
    assert app["is_new"] is True
