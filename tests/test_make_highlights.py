"""scripts/make_highlights.py 的單元測試：不連網，Gemini 用假的回覆。"""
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
from lib import gemini  # noqa: E402

# 台灣時間 2026-12-14（週一）07:20，ISO 週 2026-W51；UTC 還是 12-13（W50）
NOW = dt.datetime(2026, 12, 13, 23, 20, tzinfo=dt.timezone.utc)
SCHEMA = json.loads((ROOT / "schemas" / "highlights.schema.json").read_text(encoding="utf-8"))


def text(s):
    return {"zh": f"{s} 中文", "en": f"{s} English"}


def news(item_id, category="products"):
    return {"id": item_id, "category": category, "title": text(item_id + " title"),
            "teaser": text(item_id + " teaser"), "summary": text(item_id + " summary"),
            "url": f"https://example.com/{item_id}", "source": "ithome",
            "published_at": "2026-12-10T00:00:00Z"}


def write_brief(folder, date, ids):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{date}.json").write_text(json.dumps({
        "date": date, "generated_at": "2026-12-10T23:05:00Z", "items": [news(i) for i in ids],
    }), encoding="utf-8")


def validate_schema(data):
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(data))
    assert errors == [], errors


@pytest.fixture
def fake_gemini(monkeypatch):
    """挑選回覆用 pick（id 串列）；審查一律通過，或把 fail 裡的 id 判不通過、重寫也失敗。"""
    state = {"calls": [], "pick": [], "alerts": [], "fail": set()}

    def gen(prompt, schema=None, **kwargs):
        state["calls"].append(prompt)
        props = (schema or {}).get("properties", {})
        if "ids" in props:
            return {"ids": state["pick"], "alert_ids": state["alerts"]}
        ids = list(dict.fromkeys(re.findall(r'"id": "([a-z0-9-]+)"', prompt)))
        if "results" in props:
            return {"results": [{"id": i, "pass": i not in state["fail"], "problems": ["誇大"]} for i in ids]}
        return {"items": []}  # 重寫：不給結果

    monkeypatch.setattr(gemini, "generate_json", gen)
    return state


def test_week_uses_taiwan_time_and_reads_only_last_seven_days(fake_gemini, tmp_path):
    brief = tmp_path / "brief"
    write_brief(brief, "2026-12-14", ["a-1", "a-2"])
    write_brief(brief, "2026-12-08", ["b-1", "b-2"])
    write_brief(brief, "2026-12-07", ["old-1"])  # 第 8 天，不算
    items = make_highlights.load_recent_items(brief, NOW)
    assert [i["id"] for i in items] == ["a-1", "a-2", "b-1", "b-2"]
    assert items[2]["date"] == "2026-12-08"

    fake_gemini["pick"] = ["b-2", "a-1", "nope", "a-1", "b-1"]
    data = make_highlights.make_highlights(items, now=NOW)
    validate_schema(data)
    assert data["week"] == "2026-W51"
    assert data["generated_at"] == "2026-12-13T23:20:00Z"
    assert [i["id"] for i in data["items"]] == ["b-2", "a-1", "b-1"]
    first = data["items"][0]
    assert first["date"] == "2026-12-08" and first["url"] == "https://example.com/b-2"
    assert first["summary"] == text("b-2 summary") and "published_at" not in first
    assert len(fake_gemini["calls"]) == 2  # 一次挑選 + 一次審查


def test_caps_at_five(fake_gemini, tmp_path):
    ids = [f"n-{i}" for i in range(8)]
    write_brief(tmp_path, "2026-12-13", ids)
    fake_gemini["pick"] = ids
    data = make_highlights.make_highlights(make_highlights.load_recent_items(tmp_path, NOW), now=NOW)
    assert len(data["items"]) == 5


def test_fewer_than_three_items_skips_gemini_pick(fake_gemini, tmp_path):
    write_brief(tmp_path, "2026-12-12", ["only-1", "only-2"])  # 不夠 7 天、只有 2 則
    data = make_highlights.make_highlights(make_highlights.load_recent_items(tmp_path, NOW), now=NOW)
    validate_schema(data)
    assert [i["id"] for i in data["items"]] == ["only-1", "only-2"]
    assert len(fake_gemini["calls"]) == 1  # 只有審查


def test_no_daily_picks_returns_none(fake_gemini, tmp_path):
    assert make_highlights.make_highlights(make_highlights.load_recent_items(tmp_path / "none", NOW), now=NOW) is None
    assert fake_gemini["calls"] == []


def test_review_drops_items_and_all_dropped_returns_none(fake_gemini, tmp_path):
    write_brief(tmp_path, "2026-12-13", ["x-1", "x-2", "x-3"])
    items = make_highlights.load_recent_items(tmp_path, NOW)
    fake_gemini["pick"] = ["x-1", "x-2", "x-3"]
    fake_gemini["fail"] = {"x-2"}
    data = make_highlights.make_highlights(items, now=NOW)
    assert [i["id"] for i in data["items"]] == ["x-1", "x-3"]

    fake_gemini["fail"] = {"x-1", "x-2", "x-3"}
    assert make_highlights.make_highlights(items, now=NOW) is None


def test_gemini_error_propagates(monkeypatch, tmp_path):
    write_brief(tmp_path, "2026-12-13", ["x-1", "x-2", "x-3"])

    def boom(prompt, **kw):
        raise gemini.QuotaExhaustedError("quota")

    monkeypatch.setattr(gemini, "generate_json", boom)
    with pytest.raises(gemini.QuotaExhaustedError):
        make_highlights.make_highlights(make_highlights.load_recent_items(tmp_path, NOW), now=NOW)


def test_alerts_are_reviewed_and_kept_apart_from_the_highlights(fake_gemini, tmp_path):
    write_brief(tmp_path, "2026-12-14", ["a-1", "a-2", "a-3", "a-4", "a-5"])
    items = make_highlights.load_recent_items(tmp_path, NOW)
    fake_gemini["pick"], fake_gemini["alerts"] = ["a-1", "a-2"], ["a-2", "nope", "a-3", "a-4"]
    data = make_highlights.make_highlights(items, now=NOW)
    validate_schema(data)
    assert [i["id"] for i in data["items"]] == ["a-1"]
    assert [i["id"] for i in data["alerts"]] == ["a-2", "a-3"]  # 最多 2 則

    fake_gemini["fail"] = {"a-2", "a-3"}
    assert "alerts" not in make_highlights.make_highlights(items, now=NOW)
