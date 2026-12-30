"""scripts/apply_notices.py 的單元測試。"""
import datetime as dt
import json
import pathlib
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import apply_notices  # noqa: E402
import make_brief  # noqa: E402


def notice(nid, until, **extra):
    text = {"zh": "字", "en": "text"}
    return {"id": nid, "from": "2026-12-01", "until": until, "title": text, "summary": text,
            "url": "https://example.com/", "source": "Example", **extra}


def run(tmp_path, monkeypatch, notices):
    config = tmp_path / "notices.yaml"
    config.write_text(yaml.safe_dump({"notices": notices}), encoding="utf-8")
    monkeypatch.setattr(apply_notices, "NOTICES", config)
    now = dt.datetime(2026, 12, 30, 17, 0, tzinfo=dt.timezone.utc)  # 台灣已經是 12/31
    code = apply_notices.main([str(tmp_path / "data")], now=now)
    out = tmp_path / "data" / "notices" / "latest.json"
    return code, json.loads(out.read_text(encoding="utf-8")) if out.exists() else None


def test_expired_notices_are_left_out_and_the_nearest_deadline_is_first(tmp_path, monkeypatch):
    code, data = run(tmp_path, monkeypatch, [
        notice("later", "2027-01-05"), notice("today", "2026-12-31"), notice("over", "2026-12-30")])
    assert code == 0 and [n["id"] for n in data["notices"]] == ["today", "later"]


def test_empty_list_is_fine_and_bad_list_writes_nothing(tmp_path, monkeypatch):
    (tmp_path / "a").mkdir()
    (tmp_path / "b").mkdir()
    assert run(tmp_path / "a", monkeypatch, []) == (0, {"notices": []})
    assert run(tmp_path / "b", monkeypatch, [notice("x", "12/31")]) == (1, None)


def test_real_notice_titles_follow_the_title_length_rule():
    for n in yaml.safe_load(apply_notices.NOTICES.read_text(encoding="utf-8"))["notices"]:
        short = {"zh": "短", "en": "ok"}
        assert make_brief.length_note({"title": n["title"], "teaser": short, "summary": short}) == "", n["id"]
