"""scripts/make_tools.py 的單元測試：不連網。"""
import datetime as dt
import json
import pathlib
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_tools  # noqa: E402

NOW = dt.datetime(2026, 12, 13, 23, 40, tzinfo=dt.timezone.utc)  # 台灣 12-14
SCHEMA = json.loads((ROOT / "schemas" / "tools.schema.json").read_text(encoding="utf-8"))
SEED_PATH = ROOT / "data" / "seed" / "tools" / "latest.json"
SAMPLE_RANKING = json.loads((ROOT / "data" / "sample" / "ranking" / "latest.json").read_text(encoding="utf-8"))
TOOLS_YAML = ROOT / "config" / "tools.yaml"


def text(s):
    return {"zh": f"{s} 中文", "en": f"{s} English"}


def validate_schema(data):
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(data))
    assert errors == [], errors


def company(data, cid):
    return next(c for c in data["companies"] if c["id"] == cid)


def board(bid, models):
    return {"id": bid, "name": {"zh": bid, "en": bid}, "published": "2026-12-10",
            "models": [{"rank": r, "name": n, "raw_name": n.lower(), "organization": o,
                        "rating": 1000, "previous_rank": None} for r, n, o in models]}


def test_base_name_and_slug():
    assert make_tools.base_name("Claude Opus 5.5 (thinking)") == "Claude Opus 5.5"
    assert make_tools.base_name("GPT-6（high）") == "GPT-6"
    assert make_tools.slug("Claude Opus 5.5") == "claude-opus-5-5"
    assert make_tools.slug("FLUX.3 Pro") == "flux-3-pro"


def test_thinking_modes_merge_and_take_best_rank_per_board():
    ranking = {"boards": [
        board("chat", [(1, "Claude Opus 5.5 (thinking)", "Anthropic"), (4, "Claude Opus 5.5", "Anthropic"),
                       (6, "Claude Sonnet 5.5", "Anthropic")]),
        board("agents", [(3, "Claude Opus 5.5", "Anthropic"), (5, "Claude Opus 5.5 (thinking)", "Anthropic")]),
        board("coding", [(2, "Claude Sonnet 5.5 (thinking)", "Anthropic"), (7, "GPT-6", "OpenAI")]),
    ]}
    models = make_tools.pick_models(ranking, ["Anthropic"])
    assert [m["id"] for m in models] == ["claude-opus-5-5", "claude-sonnet-5-5"]
    assert models[0]["name"] == "Claude Opus 5.5"
    assert models[0]["ranks"] == [{"board": "chat", "rank": 1}, {"board": "agents", "rank": 3}]
    assert models[1]["ranks"] == [{"board": "chat", "rank": 6}, {"board": "coding", "rank": 2}]


def test_split_version():
    names = {"Gemini 3.1 Flash Image": {"series": "Gemini Nano Banana", "version": 2}}
    cases = {
        "Claude Opus 5.6": ("claude opus", 5.6), "Claude 3.7 Sonnet": ("claude sonnet", 3.7),
        "GPT-6.2 Sol": ("gpt sol", 6.2), "GPT-Image-2.6 Flare": ("gpt image flare", 2.6),
        "DeepSeek-V4.1-Flash": ("deepseek flash", 4.1), "Gemini 3.1 Pro Preview": ("gemini pro", 3.1),
        "Muse Wonder": ("muse wonder", None), "o3": ("o3", None), "GPT OSS 120B": ("gpt oss 120b", None),
        "Gemini 3.1 Flash Image": ("gemini nano banana", 2.0),
    }
    assert {n: make_tools.split_version(n, names) for n in cases} == cases
    assert make_tools.base_name("DeepSeek-V4.1-Flash-20261214 (Max)") == "DeepSeek-V4.1-Flash"


def test_each_series_keeps_only_the_newest_as_current():
    ranking = {"boards": [
        board("agents", [(1, "Claude Fable 5.2", "Anthropic"), (2, "Claude Opus 5.5", "Anthropic"),
                         (3, "Claude Opus 5.6", "Anthropic"), (4, "Claude Opus 5", "Anthropic"),
                         (5, "Claude Pro 3.9", "Anthropic")]),
        board("chat", [(12, "Claude Sonnet 5.6", "Anthropic"), (300, "Claude Opus 3", "Anthropic"),
                       (90, "Claude Tiny 5", "Anthropic")]),
        board("images", [(1, "GPT-Image-2.5 Flare", "Anthropic"), (2, "GPT-Image-2.6 Flare", "Anthropic"),
                         (3, "GPT-Image-2", "Anthropic")]),
    ]}
    models = make_tools.pick_models(ranking, ["anthropic"], {"replaced": ["GPT-Image-2"], "names": {}})
    assert [(m["name"], m["kind"]) for m in models if not m.get("previous")] == [
        ("Claude Fable 5.2", "language"), ("Claude Opus 5.6", "language"),
        ("GPT-Image-2.6 Flare", "image"), ("Claude Sonnet 5.6", "language")]
    # 前一代：緊接的上一版、官方說已淘汰的；更舊的、落後兩個大版本的系列和名次太後面的不列
    assert [m["name"] for m in models if m.get("previous")] == [
        "Claude Opus 5.5", "GPT-Image-2.5 Flare", "GPT-Image-2"]


def test_a_new_major_version_does_not_retire_other_series():
    ranking = {"boards": [board("agents", [(1, "Claude Opus 6", "Anthropic"), (2, "Claude Fable 5.2", "Anthropic"),
                                           (3, "Claude Opus 5.6", "Anthropic"), (4, "Claude Sonnet 5.6", "Anthropic")])]}
    models = make_tools.pick_models(ranking, ["anthropic"])
    assert [(m["name"], m.get("previous", False)) for m in models] == [
        ("Claude Opus 6", False), ("Claude Fable 5.2", False), ("Claude Sonnet 5.6", False), ("Claude Opus 5.6", True)]


def test_released_model_beats_its_own_preview():
    ranking = {"boards": [
        board("chat", [(1, "Gemini 4 Neon Preview", "Google")]),
        board("agents", [(6, "Gemini 4 Neon", "Google"), (9, "Gemini 3.9 Neon", "Google")]),
    ]}
    models = make_tools.pick_models(ranking, ["google"])
    assert [(m["name"], m.get("previous", False)) for m in models] == [
        ("Gemini 4 Neon", False), ("Gemini 3.9 Neon", True)]


def test_newest_version_is_listed_even_when_only_the_old_one_ranks_high():
    ranking = {"boards": [board("coding", [(5, "Grok 4.6", "xAI"), (99, "Grok 4.7", "xAI")])]}
    models = make_tools.pick_models(ranking, ["xai"])
    assert [(m["name"], m.get("previous", False)) for m in models] == [("Grok 4.7", False), ("Grok 4.6", True)]


def test_first_run_uses_approved_texts(tmp_path):
    data = make_tools.make_tools(
        make_tools.load_tool_list(TOOLS_YAML),
        ranking=SAMPLE_RANKING, prev=tmp_path / "missing.json", seed_path=SEED_PATH, now=NOW,
    )
    validate_schema(data)
    assert data["generated_at"] == "2026-12-13T23:40:00Z"
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    # 產品文字照抄 data/seed/，都不是新的
    for c in seed["companies"]:
        assert company(data, c["id"])["apps"] == c["apps"]
    anthropic = company(data, "anthropic")
    assert [m["id"] for m in anthropic["models"]] == ["claude-opus-5-5", "claude-sonnet-5-5"]
    assert anthropic["models"][0]["blurb"]["zh"].startswith("Anthropic 的模型，最擅長")
    assert company(data, "perplexity")["models"] == []
    google = company(data, "google")
    assert [m["name"] for m in google["models"]][:2] == ["Gemini 4 Neon", "Veo 4"]  # 上了 AI 代理排行的優先


def test_rerun_with_last_output_changes_nothing():
    first = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                  prev=None, seed_path=SEED_PATH, now=NOW)
    again = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                  prev=first, seed_path=SEED_PATH, now=NOW)
    assert again["companies"] == first["companies"]


def test_published_text_is_replaced_by_the_approved_one():
    prev = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), prev=None, seed_path=SEED_PATH, now=NOW)
    approved = company(prev, "anthropic")["apps"][0]["blurb"]
    prev["companies"][0]["apps"][0]["blurb"] = text("old")
    data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), prev=prev, seed_path=SEED_PATH, now=NOW)
    assert company(data, "anthropic")["apps"][0]["blurb"] == approved


def test_new_app_needs_approved_text_and_is_marked_new(tmp_path):
    new = {"id": "claude-design", "name": "Claude Design", "type": "creative",
           "pricing": "paid", "platforms": ["web"], "compare": True}
    tools = make_tools.load_tool_list(TOOLS_YAML)
    prev = make_tools.make_tools(tools, prev=None, seed_path=SEED_PATH, now=NOW)
    tools[0]["apps"].append(new)
    tools[1]["apps"] = [a for a in tools[1]["apps"] if a["id"] != "notebooklm"]
    data = make_tools.make_tools(tools, prev=prev, seed_path=SEED_PATH, now=NOW)
    assert "claude-design" not in [a["id"] for a in company(data, "anthropic")["apps"]]  # 還沒有介紹文字
    assert "notebooklm" not in [a["id"] for a in company(data, "google")["apps"]]  # 清單拿掉的不再出現

    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    compare = {"best_for": text("best"), "highlight": text("hl")}
    seed["companies"][0]["apps"].append({"id": "claude-design", "blurb": text("intro"), "compare": compare})
    seed_path = tmp_path / "seed.json"
    seed_path.write_text(json.dumps(seed), encoding="utf-8")
    data = make_tools.make_tools(tools, prev=prev, seed_path=seed_path, now=NOW)
    validate_schema(data)
    apps = company(data, "anthropic")["apps"]
    assert apps[-1]["blurb"] == text("intro") and apps[-1]["compare"] == compare
    assert [a["id"] for a in apps if a["is_new"]] == ["claude-design"]


def test_unreadable_texts_fail_instead_of_dropping_every_app(tmp_path):
    with pytest.raises(ValueError):
        make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), seed_path=tmp_path / "missing.json", now=NOW)


def test_every_listed_app_has_approved_text():
    texts = make_tools.load_texts(SEED_PATH)
    listed = [a for c in make_tools.load_tool_list(TOOLS_YAML) for a in c.get("apps") or []]
    assert {a["id"] for a in listed} == set(texts)
    assert [a["id"] for a in listed if a.get("compare") and "compare" not in texts[a["id"]]] == []


def test_compare_removed_when_list_drops_it():
    tools = make_tools.load_tool_list(TOOLS_YAML)
    tools[0]["apps"][0].pop("compare")
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    assert "compare" not in company(data, "anthropic")["apps"][0]


def test_model_blurb_only_says_what_the_rankings_show():
    ranks = [{"board": "chat", "rank": 6}, {"board": "agents", "rank": 1}, {"board": "coding", "rank": 3}]
    assert make_tools.model_blurb("Anthropic", ranks) == {
        "zh": "Anthropic 的模型，最擅長自己一步步完成工作，也擅長做網頁和小 App、聊天和回答問題。",
        "en": "A model from Anthropic, strongest at finishing multi-step tasks on its own; "
              "also good at building web pages and apps, as well as chat and Q&A.",
    }
    assert make_tools.model_blurb("Meta", [{"board": "video", "rank": 1}]) == {
        "zh": "Meta 的模型，擅長用文字產生影片。", "en": "A model from Meta, good at making videos from text."}


def test_old_ai_written_model_blurbs_are_replaced():
    prev = {"companies": [{"id": "anthropic", "apps": [], "models": [{
        "id": "claude-fable-5-2", "name": "Claude Fable 5.2",
        "blurb": {"zh": "擅長敘事與創意寫作", "en": "Creative storyteller"},
        "ranks": [{"board": "agents", "rank": 1}]}]}]}
    for ranking in (None, {"boards": [board("agents", [(1, "Claude Fable 5.2 (Max)", "anthropic")])]}):
        data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=ranking, prev=prev,
                                     seed_path=SEED_PATH, now=NOW)
        assert company(data, "anthropic")["models"][0]["blurb"]["zh"] == "Anthropic 的模型，擅長自己一步步完成工作。"


def test_microsoft_models_use_arena_org_name():
    ranking = {"boards": [board("images", [(5, "MAI-Image 2.7", "microsoft-ai")])]}
    data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=ranking, prev=None,
                                 seed_path=SEED_PATH, now=NOW)
    assert [m["name"] for m in company(data, "microsoft")["models"]] == ["MAI-Image 2.7"]


def test_ranking_missing_keeps_previous_models():
    first = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                  prev=None, seed_path=SEED_PATH, now=NOW)
    again = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=None,
                                  prev=first, seed_path=SEED_PATH, now=NOW)
    assert company(again, "anthropic")["models"] == company(first, "anthropic")["models"]


def test_cli_writes_valid_file(tmp_path):
    out = tmp_path / "tools" / "latest.json"
    ranking = tmp_path / "ranking.json"
    ranking.write_text(json.dumps(SAMPLE_RANKING), encoding="utf-8")
    code = make_tools.main(["--ranking", str(ranking), "--prev", str(tmp_path / "none.json"),
                            "--now", "2026-12-13T23:40:00Z",
                            "-o", str(out)])
    assert code == 0
    validate_schema(json.loads(out.read_text(encoding="utf-8")))


def test_app_without_compare_text_is_left_out_of_compare():
    tools = make_tools.load_tool_list(TOOLS_YAML)
    deepseek = next(a for c in tools for a in c["apps"] if a["id"] == "deepseek-chat")
    deepseek["compare"] = True  # DeepSeek 沒有比較文字
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    app = next(a for a in company(data, "deepseek")["apps"] if a["id"] == "deepseek-chat")
    assert app["blurb"] and "compare" not in app


def test_official_url_is_copied_from_the_list():
    tools = make_tools.load_tool_list(TOOLS_YAML)
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    urls = {a["id"]: a.get("url") for c in data["companies"] for a in c["apps"]}
    assert urls == {a["id"]: a["url"] for c in tools for a in c["apps"]}


@pytest.mark.parametrize("bad", [None, "", "http://example.com/", "javascript:alert(1)", "https://", "https://a b"])
def test_bad_official_url_is_left_out(bad):
    tools = make_tools.load_tool_list(TOOLS_YAML)
    tools[0]["apps"][0]["url"] = bad
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    app = company(data, tools[0]["id"])["apps"][0]
    assert "url" not in app and app["blurb"]


def test_pick_models_prefers_main_board():
    def m(name, rank):
        return {"organization": "google", "name": name, "rank": rank}

    ranking = {"boards": [
        {"id": "chat", "models": [m("Argon", 3), m("Neon", 4)]},
        {"id": "agents", "models": [m("Neon", 6), m("Carbon", 7), m("Helium", 9)]},
        {"id": "video", "models": [m("Omni", 1), m("Omni Lite", 5)]},
    ]}
    names = [x["name"] for x in make_tools.pick_models(ranking, ["google"])]
    assert names == ["Neon", "Carbon", "Helium", "Omni", "Argon", "Omni Lite"]
