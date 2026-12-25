"""scripts/make_tools.py 的單元測試：不連網，Gemini 用假的回覆。"""
import datetime as dt
import json
import pathlib
import re
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_tools  # noqa: E402
from lib import gemini  # noqa: E402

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


@pytest.fixture
def fake_gemini(monkeypatch):
    """假的 Gemini：寫文字的呼叫照輸入的 id 回覆；審查呼叫一律通過。"""
    calls = []

    def gen(prompt, **kwargs):
        calls.append(prompt)
        if "results" in json.dumps(kwargs.get("schema") or {}):
            ids = [row["item"]["id"] for row in _payload_rows(prompt)]
            return {"results": [{"id": i, "pass": True, "problems": []} for i in ids]}
        ids = _ids_in(prompt)
        return {"items": [{"id": i, "blurb": text(i), "best_for": text(i + " best"),
                           "highlight": text(i + " hl")} for i in ids]}

    monkeypatch.setattr(gemini, "generate_json", gen)
    return calls


def _ids_in(prompt):
    prompt = prompt.split("回覆 JSON")[0]  # 不算提示詞最後的範例
    return list(dict.fromkeys(re.findall(r'"id": "((?:model|app):[a-z0-9-]+)"', prompt)))


def _payload_rows(prompt):
    ids = dict.fromkeys(re.findall(r'"id": "((?:model|app):[a-z0-9-]+)"', prompt))
    return [{"item": {"id": i}} for i in ids]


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


def test_pick_models_caps_at_five_sorted_by_best_rank():
    ranking = {"boards": [board("chat", [(i, f"Model {i}", "Google") for i in range(1, 9)])]}
    models = make_tools.pick_models(ranking, ["google"])  # 大小寫不拘
    assert [m["name"] for m in models] == [f"Model {i}" for i in range(1, 6)]


def test_first_run_starts_from_seed_without_gemini(fake_gemini, tmp_path):
    data = make_tools.make_tools(
        make_tools.load_tool_list(TOOLS_YAML),
        ranking=SAMPLE_RANKING, prev=tmp_path / "missing.json", seed_path=SEED_PATH, now=NOW,
    )
    validate_schema(data)
    assert data["generated_at"] == "2026-12-13T23:40:00Z"
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    # 產品文字照抄起始內容，都不是新的
    for c in seed["companies"]:
        assert company(data, c["id"])["apps"] == c["apps"]
    assert fake_gemini == []  # 模型介紹由程式寫，不呼叫 Gemini
    anthropic = company(data, "anthropic")
    assert [m["id"] for m in anthropic["models"]] == ["claude-opus-5-5", "claude-sonnet-5-5"]
    assert anthropic["models"][0]["blurb"]["zh"].startswith("Anthropic 的模型，最擅長")
    assert company(data, "perplexity")["models"] == []
    google = company(data, "google")
    assert [m["name"] for m in google["models"]][:2] == ["Veo 4", "Gemini 4 Neon"]  # 影片 #1 比聊天 #2 好


def test_no_new_items_and_no_news_means_no_gemini_call(fake_gemini, tmp_path):
    first = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                  prev=None, seed_path=SEED_PATH, now=NOW)
    fake_gemini.clear()
    again = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                  prev=first, seed_path=SEED_PATH, now=NOW)
    assert fake_gemini == []
    assert again["companies"] == first["companies"]


def test_new_app_is_marked_and_gets_compare_text(fake_gemini):
    tools = make_tools.load_tool_list(TOOLS_YAML)
    tools[0]["apps"].append({"id": "claude-design", "name": "Claude Design", "type": "creative",
                             "pricing": "paid", "platforms": ["web"], "compare": True})
    tools[1]["apps"] = [a for a in tools[1]["apps"] if a["id"] != "notebooklm"]
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    app = company(data, "anthropic")["apps"][-1]
    assert app["id"] == "claude-design" and app["is_new"] is True
    assert app["compare"]["best_for"] == text("app:claude-design best")
    assert _ids_in(fake_gemini[0]) == ["app:claude-design"]
    # 清單拿掉的產品不再出現
    assert "notebooklm" not in [a["id"] for a in company(data, "google")["apps"]]
    # 讀不到排行、上次沒有模型 → 模型是空的
    assert company(data, "anthropic")["models"] == []


def test_compare_removed_when_list_drops_it(fake_gemini):
    tools = make_tools.load_tool_list(TOOLS_YAML)
    tools[0]["apps"][0].pop("compare")
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    assert "compare" not in company(data, "anthropic")["apps"][0]
    assert fake_gemini == []


def test_major_update_in_daily_picks_rewrites_only_that_item(fake_gemini, tmp_path):
    brief_dir = tmp_path / "brief"
    brief_dir.mkdir()
    (brief_dir / "2026-12-12.json").write_text(json.dumps({"items": [{
        "id": "x-1", "title": {"zh": "NotebookLM 推出影片摘要", "en": "NotebookLM adds video overviews"},
        "teaser": text("t"), "summary": text("s")}]}), encoding="utf-8")
    (brief_dir / "2026-12-01.json").write_text(json.dumps({"items": [{
        "id": "old", "title": {"zh": "Sora 大改版", "en": "Sora overhaul"},
        "teaser": text("t"), "summary": text("s")}]}), encoding="utf-8")  # 超過 7 天，不算
    briefs = make_tools.load_recent_briefs(brief_dir, NOW)
    assert [b["id"] for b in briefs] == ["x-1"]

    data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=None, prev=None,
                                 seed_path=SEED_PATH, briefs=briefs, now=NOW)
    validate_schema(data)
    assert _ids_in(fake_gemini[0]) == ["app:notebooklm"]
    assert "NotebookLM adds video overviews" in fake_gemini[0]
    nb = next(a for a in company(data, "google")["apps"] if a["id"] == "notebooklm")
    assert nb["blurb"] == text("app:notebooklm") and nb["is_new"] is False


def test_gemini_judges_no_major_update_keeps_old_text(monkeypatch):
    monkeypatch.setattr(gemini, "generate_json", lambda prompt, **kw: {"items": []})
    briefs = [{"id": "x", "title": {"zh": "有人用 Claude 寫報告", "en": "Someone used Claude"}}]
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=None, prev=None,
                                 seed_path=SEED_PATH, briefs=briefs, now=NOW)
    assert company(data, "anthropic")["apps"] == company(seed, "anthropic")["apps"]


def test_gemini_error_keeps_old_text_and_still_lists_models(monkeypatch):
    def boom(prompt, **kw):
        raise gemini.QuotaExhaustedError("daily quota")
    monkeypatch.setattr(gemini, "generate_json", boom)
    briefs = [{"id": "x", "title": {"zh": "ChatGPT 改版", "en": "ChatGPT update"}}]
    data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                 prev=None, seed_path=SEED_PATH, briefs=briefs, now=NOW)
    validate_schema(data)
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    assert company(data, "openai")["models"]
    assert company(data, "openai")["apps"] == company(seed, "openai")["apps"]


def test_model_blurb_only_says_what_the_rankings_show():
    ranks = [{"board": "chat", "rank": 6}, {"board": "agents", "rank": 1}, {"board": "coding", "rank": 3}]
    assert make_tools.model_blurb("Anthropic", ranks) == {
        "zh": "Anthropic 的模型，最擅長自己一步步完成工作，也擅長做網頁和小 App、聊天和回答問題。",
        "en": "A model from Anthropic, strongest at finishing multi-step tasks on its own; "
              "also good at building web pages and apps, as well as chat and Q&A.",
    }
    assert make_tools.model_blurb("Meta", [{"board": "video", "rank": 1}]) == {
        "zh": "Meta 的模型，擅長用文字產生影片。", "en": "A model from Meta, good at making videos from text."}


def test_old_ai_written_model_blurbs_are_replaced(fake_gemini):
    prev = {"companies": [{"id": "anthropic", "apps": [], "models": [{
        "id": "claude-fable-5-2", "name": "Claude Fable 5.2",
        "blurb": {"zh": "擅長敘事與創意寫作", "en": "Creative storyteller"},
        "ranks": [{"board": "agents", "rank": 1}]}]}]}
    for ranking in (None, {"boards": [board("agents", [(1, "Claude Fable 5.2 (Max)", "anthropic")])]}):
        data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=ranking, prev=prev,
                                     seed_path=SEED_PATH, now=NOW)
        assert company(data, "anthropic")["models"][0]["blurb"]["zh"] == "Anthropic 的模型，擅長自己一步步完成工作。"


def test_published_typo_is_fixed_when_text_is_reused():
    text_ = {"zh": "處理行程和代辦事項，也能代辦訂位", "en": "plans"}
    assert make_tools._text(text_)["zh"] == "處理行程和待辦事項，也能代辦訂位"


def test_microsoft_models_use_arena_org_name(fake_gemini):
    ranking = {"boards": [board("images", [(5, "MAI-Image 2.7", "microsoft-ai")])]}
    data = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=ranking, prev=None,
                                 seed_path=SEED_PATH, now=NOW)
    assert [m["name"] for m in company(data, "microsoft")["models"]] == ["MAI-Image 2.7"]


def test_review_sees_the_news_behind_an_update(fake_gemini):
    briefs = [{"id": "x", "title": {"zh": "NotebookLM 推出影片摘要", "en": "NotebookLM adds video overviews"}}]
    make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=None, prev=None,
                          seed_path=SEED_PATH, briefs=briefs, now=NOW)
    assert "NotebookLM adds video overviews" in fake_gemini[1]  # 第二次呼叫是內容審查


@pytest.mark.parametrize("name", ["NotebookLM", "Gemini Notebook"])
def test_renamed_app_matches_news_with_either_name(name):
    briefs = [{"title": {"zh": f"{name} 推出影片摘要", "en": f"{name} adds video overviews"}}]
    assert make_tools._related_news("Gemini Notebook (NotebookLM)", briefs)
    assert make_tools._related_news("Perplexity", briefs) == []


def test_ranking_missing_keeps_previous_models(fake_gemini):
    first = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=SAMPLE_RANKING,
                                  prev=None, seed_path=SEED_PATH, now=NOW)
    fake_gemini.clear()
    again = make_tools.make_tools(make_tools.load_tool_list(TOOLS_YAML), ranking=None,
                                  prev=first, seed_path=SEED_PATH, now=NOW)
    assert fake_gemini == []
    assert company(again, "anthropic")["models"] == company(first, "anthropic")["models"]


def test_cli_writes_valid_file(fake_gemini, tmp_path):
    out = tmp_path / "tools" / "latest.json"
    ranking = tmp_path / "ranking.json"
    ranking.write_text(json.dumps(SAMPLE_RANKING), encoding="utf-8")
    code = make_tools.main(["--ranking", str(ranking), "--prev", str(tmp_path / "none.json"),
                            "--brief-dir", str(tmp_path / "nobrief"), "--now", "2026-12-13T23:40:00Z",
                            "-o", str(out)])
    assert code == 0
    validate_schema(json.loads(out.read_text(encoding="utf-8")))


def test_old_app_newly_compared_keeps_blurb_when_gemini_fails(monkeypatch):
    def boom(prompt, **kw):
        raise gemini.GeminiError("down")

    monkeypatch.setattr(gemini, "generate_json", boom)
    tools = make_tools.load_tool_list(TOOLS_YAML)
    deepseek = next(a for c in tools for a in c["apps"] if a["id"] == "deepseek-chat")
    deepseek["compare"] = True  # 起始內容裡 DeepSeek 沒有比較文字
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    app = next(a for a in company(data, "deepseek")["apps"] if a["id"] == "deepseek-chat")
    assert app["blurb"] and "compare" not in app


def test_official_url_is_copied_from_the_list(fake_gemini):
    tools = make_tools.load_tool_list(TOOLS_YAML)
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    urls = {a["id"]: a.get("url") for c in data["companies"] for a in c["apps"]}
    assert urls == {a["id"]: a["url"] for c in tools for a in c["apps"]}


@pytest.mark.parametrize("bad", [None, "", "http://example.com/", "javascript:alert(1)", "https://", "https://a b"])
def test_bad_official_url_is_left_out(fake_gemini, bad):
    tools = make_tools.load_tool_list(TOOLS_YAML)
    tools[0]["apps"][0]["url"] = bad
    data = make_tools.make_tools(tools, ranking=None, prev=None, seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    app = company(data, tools[0]["id"])["apps"][0]
    assert "url" not in app and app["blurb"]
