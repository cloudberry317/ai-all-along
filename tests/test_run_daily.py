"""scripts/run_daily.py 的測試：不連網，抓新聞和 Gemini 都用假的。"""
import datetime as dt
import json
import pathlib
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import fetch_news  # noqa: E402
import run_daily  # noqa: E402
from lib import gemini, review  # noqa: E402

# 台灣時間 2026-12-12 07:00（UTC 還是 12-11 23:00）
NOW = dt.datetime(2026, 12, 11, 23, 0, tzinfo=dt.timezone.utc)
SCHEMA = json.loads((ROOT / "schemas" / "brief.schema.json").read_text(encoding="utf-8"))
OLD = {"date": "2026-12-11", "generated_at": "2026-12-10T23:05:00Z", "items": []}


def text(s):
    return {"zh": f"{s} 中文", "en": f"{s} English"}


def articles(n=2):
    return [{"title": f"Article {i}", "url": f"https://example.com/{i}", "source": "openai",
             "published": "2026-12-11T10:00:00Z", "summary": f"Summary {i}"} for i in range(1, n + 1)]


def pick(*refs):
    return {"items": [{"ref": r, "category": "models", "title": text("標題"),
                       "teaser": text("亮點"), "summary": text("摘要")} for r in refs]}


def verdict(*ids, ok=True):
    return {"results": [{"id": i, "pass": ok, "problems": [] if ok else ["不行"]} for i in ids]}


@pytest.fixture
def env(monkeypatch, tmp_path):
    """假的抓新聞和 Gemini；回覆照順序給。回傳 (資料夾, 設定函式)。"""
    state = {"articles": articles(), "replies": []}
    monkeypatch.setattr(fetch_news, "fetch_recent", lambda *a, **k: state["articles"])
    monkeypatch.setattr(fetch_news, "article_text", lambda url: "")  # 預設讀不到原文

    def gen(prompt, **kwargs):
        r = state["replies"].pop(0)
        if isinstance(r, Exception):
            raise r
        return r
    monkeypatch.setattr(gemini, "generate_json", gen)
    monkeypatch.setattr(review, "link_ok", lambda url: True)
    (tmp_path / "brief").mkdir()
    (tmp_path / "brief" / "latest.json").write_text(json.dumps(OLD), encoding="utf-8")
    return tmp_path, state


def latest(d):
    return json.loads((d / "brief" / "latest.json").read_text(encoding="utf-8"))


def test_full_run_writes_valid_files_with_taiwan_date(env):
    d, state = env
    state["replies"] = [pick("a1", "a2"), verdict("openai-2026-12-12-1", "openai-2026-12-12-2")]
    assert run_daily.run_daily(d, NOW) == 0
    data = latest(d)
    assert Draft202012Validator(SCHEMA, format_checker=FormatChecker()).is_valid(data)
    assert data["date"] == "2026-12-12"  # 不是 UTC 的 12-11
    assert data["generated_at"] == "2026-12-11T23:00:00Z"
    assert len(data["items"]) == 2
    assert json.loads((d / "brief" / "2026-12-12.json").read_text(encoding="utf-8")) == data
    assert not list((d / "brief").glob(".*.tmp"))


@pytest.mark.parametrize("now", [
    dt.datetime(2026, 12, 12, 17, 0, tzinfo=dt.timezone.utc),             # UTC
    dt.datetime(2026, 12, 12, 17, 0),                                      # 沒有時區：當成 UTC
    dt.datetime(2026, 12, 13, 2, 0, tzinfo=dt.timezone(dt.timedelta(hours=9))),  # 其他時區
])
def test_naive_now_and_other_timezone_use_taiwan_date(env, now):
    d, state = env
    # 三種寫法都是 UTC 12-12 17:00 = 台灣 12-13 01:00
    state["replies"] = [pick("a1"), verdict("openai-2026-12-13-1")]
    assert run_daily.run_daily(d, now) == 0
    assert latest(d)["date"] == "2026-12-13"
    assert (d / "brief" / "2026-12-13.json").is_file()


def test_review_drops_failed_items(env):
    d, state = env
    # 第二次呼叫混合結果：用一個回覆同時讓 1 通過、2 不通過，重寫失敗就拿掉
    state["replies"] = [
        pick("a1", "a2"),
        {"results": [{"id": "openai-2026-12-12-1", "pass": True, "problems": []},
                     {"id": "openai-2026-12-12-2", "pass": False, "problems": ["x"]}]},
        {"items": []},  # 重寫沒給結果
    ]
    assert run_daily.run_daily(d, NOW) == 0
    assert [i["id"] for i in latest(d)["items"]] == ["openai-2026-12-12-1"]


def test_no_news_keeps_latest(env):
    d, state = env
    state["articles"] = []
    assert run_daily.run_daily(d, NOW) == run_daily.EXIT_NOTHING
    assert latest(d) == OLD
    assert not (d / "brief" / "2026-12-12.json").exists()


def test_nothing_picked_keeps_latest(env):
    d, state = env
    state["replies"] = [{"items": []}]
    assert run_daily.run_daily(d, NOW) == run_daily.EXIT_NOTHING
    assert latest(d) == OLD


def test_all_items_dropped_keeps_latest(env):
    d, state = env
    state["replies"] = [pick("a1"), verdict("openai-2026-12-12-1", ok=False), {"items": []}]
    assert run_daily.run_daily(d, NOW) == run_daily.EXIT_NOTHING
    assert latest(d) == OLD
    assert not (d / "brief" / "2026-12-12.json").exists()


@pytest.mark.parametrize("error", [gemini.GeminiError("boom"), gemini.QuotaExhaustedError("quota")])
def test_gemini_failure_keeps_latest(env, error):
    d, state = env
    state["replies"] = [error]
    assert run_daily.run_daily(d, NOW) == 2
    assert latest(d) == OLD
    assert not (d / "brief" / "2026-12-12.json").exists()


def test_fetch_failure_keeps_latest(env, monkeypatch):
    d, _ = env

    def boom(*a, **k):
        raise RuntimeError("network down")
    monkeypatch.setattr(fetch_news, "fetch_recent", boom)
    assert run_daily.run_daily(d, NOW) == 2
    assert latest(d) == OLD


def test_creates_missing_data_dir(env):
    d, state = env
    target = d / "new" / "data"
    state["replies"] = [pick("a1"), verdict("openai-2026-12-12-1")]
    assert run_daily.run_daily(target, NOW) == 0
    assert (target / "brief" / "latest.json").is_file()


def test_main_passes_args(env):
    d, state = env
    state["replies"] = [pick("a1"), verdict("openai-2026-12-12-1")]
    assert run_daily.main(["--data-dir", str(d), "--now", "2026-12-11T23:00:00Z"]) == 0
    assert latest(d)["date"] == "2026-12-12"


def test_recent_briefs_are_passed_to_the_picker(env, monkeypatch):
    d, state = env
    old = {"date": "2026-12-11", "generated_at": "2026-12-10T23:05:00Z",
           "items": [{"title": text("昨天報過"), "teaser": text("亮點"), "url": "https://example.com/old"}]}
    (d / "brief" / "2026-12-11.json").write_text(json.dumps(old), encoding="utf-8")
    # 今天已經有的檔案會被取代，不算「前幾天報過」
    (d / "brief" / "2026-12-12.json").write_text(json.dumps(
        {**old, "date": "2026-12-12", "items": [{**old["items"][0], "title": text("今天稍早")}]}), encoding="utf-8")
    prompts = []
    replies = [pick("a1"), verdict("openai-2026-12-12-1")]

    def gen(prompt, **kwargs):
        prompts.append(prompt)
        return replies.pop(0)
    monkeypatch.setattr(gemini, "generate_json", gen)
    assert run_daily.run_daily(d, NOW) == 0
    assert "昨天報過" in prompts[0] and "今天稍早" not in prompts[0]
    assert "全雙工" in prompts[1]  # 內容審查也會檢查標題夠不夠白話


def brief_file(d, date, *ids):
    items = [{"id": i, "category": "models", "title": text(i), "teaser": text(i), "summary": text(i),
              "url": f"https://example.com/{i}", "source": "openai"} for i in ids]
    (d / "brief" / f"{date}.json").write_text(json.dumps(
        {"date": date, "generated_at": f"{date}T00:00:00Z", "items": items}), encoding="utf-8")


def test_highlights_are_picked_again_every_day(env):
    d, state = env
    brief_file(d, "2026-12-11", "openai-old-1", "openai-old-2")
    new, old = "openai-2026-12-12-1", "openai-old-2"
    state["replies"] = [pick("a1"), verdict(new), {"ids": [new, old]}]
    assert run_daily.run_daily(d, NOW) == 0
    assert state["replies"] == []
    data = json.loads((d / "highlights" / "latest.json").read_text(encoding="utf-8"))
    schema = json.loads((ROOT / "schemas" / "highlights.schema.json").read_text(encoding="utf-8"))
    assert Draft202012Validator(schema, format_checker=FormatChecker()).is_valid(data)
    assert data["week"] == "2026-W50"
    assert [(i["id"], i["date"]) for i in data["items"]] == [(new, "2026-12-12"), (old, "2026-12-11")]
    assert json.loads((d / "highlights" / "2026-W50.json").read_text(encoding="utf-8")) == data


@pytest.mark.parametrize("reply", [
    gemini.QuotaExhaustedError("quota"), gemini.GeminiError("boom"), {"ids": []}, {"wrong": 1}])
def test_highlights_failure_keeps_old_highlights_and_publishes_the_brief(env, reply, capsys):
    d, state = env
    brief_file(d, "2026-12-11", "openai-old-1", "openai-old-2")
    (d / "highlights").mkdir()
    (d / "highlights" / "latest.json").write_text("previous", encoding="utf-8")
    state["replies"] = [pick("a1"), verdict("openai-2026-12-12-1"), reply]
    assert run_daily.run_daily(d, NOW) == 0
    assert latest(d)["date"] == "2026-12-12"
    assert (d / "highlights" / "latest.json").read_text(encoding="utf-8") == "previous"
    assert [p.name for p in (d / "highlights").iterdir()] == ["latest.json"]
    assert "::warning::" in capsys.readouterr().out  # GitHub 的執行頁面看得到


def test_long_titles_are_shortened_but_never_dropped(env):
    d, state = env
    item_id = "openai-2026-12-12-1"
    long = pick("a1")
    long["items"][0]["title"] = {"zh": "很長的標題" * 8, "en": "Title"}
    short = {"id": item_id, "title": text("短標題"), "teaser": text("亮點"), "summary": text("摘要")}
    state["replies"] = [long, verdict(item_id), {"items": [short]}, verdict(item_id)]
    assert run_daily.run_daily(d, NOW) == 0
    assert latest(d)["items"][0]["title"] == text("短標題")
    state["replies"] = [long, verdict(item_id), {"items": []}]
    assert run_daily.run_daily(d, NOW) == 0
    assert latest(d)["items"][0]["title"]["zh"] == "很長的標題" * 8


def rewritten(item_id, s):
    return {"id": item_id, "title": text(s), "teaser": text(s), "summary": text(s)}


def test_picked_stories_are_rewritten_from_the_article(env, monkeypatch):
    """讀得到原文的照原文重寫，審查也對照原文；讀不到的維持原本的版本。"""
    d, state = env
    monkeypatch.setattr(fetch_news, "article_text", lambda url: "FULL ARTICLE" if url.endswith("/1") else "")
    prompts, replies = [], [
        pick("a1", "a2"),
        {"items": [rewritten("openai-2026-12-12-1", "照原文"), rewritten("openai-2026-12-12-2", "沒讀到原文")]},
        verdict("openai-2026-12-12-1", "openai-2026-12-12-2")]

    def gen(prompt, **kwargs):
        prompts.append(prompt)
        return replies.pop(0) if replies else {}
    monkeypatch.setattr(gemini, "generate_json", gen)
    assert run_daily.run_daily(d, NOW) == run_daily.EXIT_OK
    assert [i["title"]["zh"] for i in latest(d)["items"]] == ["照原文 中文", "標題 中文"]
    assert "FULL ARTICLE" not in prompts[0]
    assert "FULL ARTICLE" in prompts[1] and "openai-2026-12-12-2" not in prompts[1]
    assert "FULL ARTICLE" in prompts[2]


@pytest.mark.parametrize("reply", [gemini.GeminiError("壞了"), {"items": "?"},
                                   {"items": [{"id": "openai-2026-12-12-1", "title": text("少欄位")}]}])
def test_rewrite_failure_keeps_the_first_version(env, monkeypatch, reply):
    d, state = env
    monkeypatch.setattr(fetch_news, "article_text", lambda url: "FULL ARTICLE")
    state["replies"] = [pick("a1"), reply, verdict("openai-2026-12-12-1")]
    assert run_daily.run_daily(d, NOW) == run_daily.EXIT_OK
    assert latest(d)["items"][0]["title"]["zh"] == "標題 中文"


@pytest.mark.parametrize("words", [
    "詳見 https://example.com/a", "到WWW.example.org看", "到chatgpt-gift.com領取", "Visit free-ai.xyz.", "claude.ai/download",
    "見 bit.ly/abc", "youtu.be/abc", "Example.dev/start",
])
def test_web_address_in_text_is_found(words):
    assert run_daily._has_web_address({"id": "x", "title": text("標題"), "teaser": text("亮點"),
                                       "summary": {"zh": "摘要", "en": words}})


@pytest.mark.parametrize("words", [
    "GPT-5.6 上線", "Booking.com 加入 AI", "character.ai", "Node.js and llama.cpp", "E.Sun Bank", "24/7 support, v4.5/v5", "Node.js/React",
])
def test_names_with_dots_are_not_web_addresses(words):
    assert not run_daily._has_web_address({"id": "x", "title": text(words), "teaser": text("亮點"), "summary": text("摘要")})


def test_item_with_web_address_is_not_published(env):
    d, state = env
    picked = pick("a1", "a2")
    picked["items"][0] = {**picked["items"][0], "summary": text("到 chatgpt-gift.com 領取")}
    state["replies"] = [picked, verdict("openai-2026-12-12-1", "openai-2026-12-12-2")]
    assert run_daily.run_daily(d, NOW) == 0
    assert [i["id"] for i in latest(d)["items"]] == ["openai-2026-12-12-2"]


def test_only_items_with_web_address_keeps_latest(env):
    d, state = env
    picked = pick("a1")
    picked["items"][0] = {**picked["items"][0], "title": text("https://example.com")}
    state["replies"] = [picked, verdict("openai-2026-12-12-1")]
    assert run_daily.run_daily(d, NOW) == run_daily.EXIT_NOTHING
    assert latest(d) == OLD
