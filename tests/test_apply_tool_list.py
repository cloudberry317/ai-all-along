"""scripts/apply_tool_list.py 的單元測試。"""
import json
import pathlib
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import apply_tool_list  # noqa: E402

SEED = ROOT / "data" / "seed" / "tools" / "latest.json"
LIST = yaml.safe_load((ROOT / "config" / "tools.yaml").read_text(encoding="utf-8"))["companies"]


def app(aid, **extra):
    return {"id": aid, "name": "Old", "type": "chat", "pricing": "paid", "platforms": ["web"],
            "blurb": {"zh": "介紹", "en": "Intro"}, "is_new": False, **extra}


def cfg(aid):
    return {"id": aid, "name": "New", "type": "coding", "pricing": "free", "platforms": ["web", "mobile"],
            "url": "https://example.com/"}


def update(date):
    return {"date": date, "title": {"zh": date, "en": date}, "url": "https://example.com/news"}


def test_listed_facts_and_updates_replace_old_ones_but_texts_stay():
    compare = {"highlight": {"zh": "色", "en": "h"}}
    data = {"generated_at": "2026-12-25T00:00:00Z", "companies": [
        {"id": "co", "brand": "B", "company": "Old Co", "models": [{"id": "m"}],
         "apps": [app("one", compare=compare, updates=[update("2026-01-01")]), app("two", compare=compare)]}]}
    companies = [{"id": "co", "brand": "B", "company": "New Co", "apps": [{**cfg("one"), "compare": True}, cfg("two"), cfg("three")]}]
    out = apply_tool_list.apply(data, companies, {"one": [update("2026-12-01"), update("2026-12-20")]}, {})

    assert out["generated_at"] == data["generated_at"]
    company = out["companies"][0]
    assert company["company"] == "New Co"
    assert company["models"] == [{"id": "m"}]
    one, two = company["apps"]  # three 還沒有介紹，等排行更新
    assert (one["name"], one["pricing"], one["platforms"]) == ("New", "free", ["web", "mobile"])
    assert one["blurb"] == {"zh": "介紹", "en": "Intro"} and one["compare"] == compare
    assert [u["date"] for u in one["updates"]] == ["2026-12-20", "2026-12-01"]
    assert "updates" not in two and "compare" not in two


def test_app_without_url_does_not_block_other_corrections():
    data = {"generated_at": "x", "companies": [
        {"id": "co", "brand": "B", "company": "Co", "models": [], "apps": [app("one")]}]}
    facts = {k: v for k, v in cfg("one").items() if k != "url"}
    out = apply_tool_list.apply(data, [{"id": "co", "brand": "B", "company": "Co", "apps": [facts]}], {}, {})
    assert out["companies"][0]["apps"][0]["name"] == "New"


def test_removed_companies_and_apps_disappear():
    data = {"generated_at": "x", "companies": [
        {"id": "gone", "brand": "G", "company": "G", "models": [], "apps": [app("g")]},
        {"id": "co", "brand": "B", "company": "C", "models": [], "apps": [app("one"), app("old")]}]}
    out = apply_tool_list.apply(data, [{"id": "co", "brand": "B", "company": "C", "apps": [cfg("one")]}], {}, {})
    assert [c["id"] for c in out["companies"]] == ["co"]
    assert [a["id"] for a in out["companies"][0]["apps"]] == ["one"]


def test_positioning_is_added_by_model_id_and_stale_lines_go():
    data = {"generated_at": "x", "companies": [{"id": "co", "brand": "B", "company": "C", "apps": [], "models": [
        {"id": "known", "name": "Known"}, {"id": "new", "name": "New", "positioning": {"zh": "舊", "en": "old"}}]}]}
    lines = {"known": {"zh": "定位", "en": "Position", "url": "https://example.com/"}}
    out = apply_tool_list.apply(data, [{"id": "co", "brand": "B", "company": "C", "apps": []}], {}, lines)
    assert out["companies"][0]["models"] == [
        {"id": "known", "name": "Known", "positioning": {"zh": "定位", "en": "Position"}}, {"id": "new", "name": "New"}]


def test_real_config_applies_to_seed_and_passes_schema(tmp_path):
    path = tmp_path / "latest.json"
    path.write_text(SEED.read_text(encoding="utf-8"), encoding="utf-8")
    assert apply_tool_list.main([str(path)]) == 0
    assert '"updates"' in path.read_text(encoding="utf-8")


def test_invalid_result_leaves_file_untouched(tmp_path):
    path = tmp_path / "latest.json"
    broken = json.dumps({"generated_at": "not a time", "companies": []})
    path.write_text(broken, encoding="utf-8")
    assert apply_tool_list.main([str(path)]) == 1
    assert path.read_text(encoding="utf-8") == broken


def test_updates_only_name_listed_apps():
    listed = {a["id"] for c in LIST for a in c.get("apps") or []}
    updates = yaml.safe_load((ROOT / "config" / "app-updates.yaml").read_text(encoding="utf-8"))["updates"]
    assert set(updates) <= listed


def test_taiwan_note_follows_the_list():
    data = {"generated_at": "2026-12-25T00:00:00Z", "companies": [
        {"id": "co", "brand": "B", "company": "Co", "models": [], "apps": [app("one"), app("two", taiwan=False)]}]}
    companies = [{"id": "co", "brand": "B", "company": "Co", "apps": [{**cfg("one"), "taiwan": False}, cfg("two")]}]
    one, two = apply_tool_list.apply(data, companies, {}, {})["companies"][0]["apps"]
    assert one["taiwan"] is False and "taiwan" not in two  # 開放後從清單拿掉，標示就消失


def test_grouped_follows_the_list():
    data = {"generated_at": "2026-12-25T00:00:00Z", "companies": [
        {"id": "big", "brand": "B", "company": "Big", "grouped": True, "models": [], "apps": []},
        {"id": "small", "brand": "S", "company": "Small", "models": [], "apps": []}]}
    companies = [{"id": "big", "brand": "B", "company": "Big"},
                 {"id": "small", "brand": "S", "company": "Small", "grouped": True}]
    big, small = apply_tool_list.apply(data, companies, {}, {})["companies"]
    assert "grouped" not in big and small["grouped"] is True  # 從清單拿掉後，就恢復自己一塊


def featured_of(models, featured, names=None):
    data = {"generated_at": "x", "companies": [
        {"id": "co", "brand": "B", "company": "C", "apps": [], "models": models, "featured": ["stale"]}]}
    companies = [{"id": "co", "brand": "B", "company": "C", "featured": featured}]
    return apply_tool_list.apply(data, companies, {}, {}, names)["companies"][0].get("featured")


def test_featured_follows_the_series_to_its_current_version():
    models = [{"id": "pro-3", "name": "Pro 3"}, {"id": "mini-2", "name": "Mini 2"},
              {"id": "pro-2", "name": "Pro 2", "previous": True}]
    listed = {"main": {"name": "Pro 2"}, "newest": {"name": "Mini 2"}}
    assert featured_of(models, listed) == ["pro-3", "mini-2"]


def test_featured_skips_missing_models_and_repeats():
    models = [{"id": "pro-3", "name": "Pro 3"}, {"id": "old-1", "name": "Old 1", "previous": True}]
    assert featured_of(models, {"main": {"name": "Pro 3"}, "newest": {"name": "Pro 2"}}) == ["pro-3"]
    assert featured_of(models, {"main": {"name": "Old 1"}}) is None
    assert featured_of(models, {}) is None
