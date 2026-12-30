"""scripts/make_brief.py 的單元測試：不連網，Gemini 用假的回覆。"""
import datetime as dt
import json
import pathlib
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_brief  # noqa: E402
from lib import gemini  # noqa: E402

# 台灣時間 2026-12-12 07:00（UTC 前一天 23:00）
NOW = dt.datetime(2026, 12, 11, 23, 0, tzinfo=dt.timezone.utc)
SCHEMA = json.loads((ROOT / "schemas" / "brief.schema.json").read_text(encoding="utf-8"))
INFO = {"openai": {"name": "OpenAI", "lang": "en"}, "ithome": {"name": "iThome", "lang": "zh-TW"}}


def art(n, source="openai", url=None):
    return {"title": f"Article {n} {{x}}", "url": url or f"https://example.com/{n}",
            "source": source, "published": "2026-12-11T10:00:00Z", "summary": f"Summary {n}"}


def text(s):
    return {"zh": f"{s} 中文", "en": f"{s} English"}


def row(ref, category="models", **extra):
    return {"ref": ref, "category": category, "title": text("標題"),
            "teaser": text("亮點"), "summary": text("摘要"), **extra}


@pytest.fixture
def fake(monkeypatch):
    calls = []

    def install(reply):
        def gen(prompt, **kwargs):
            calls.append({"prompt": prompt, **kwargs})
            if isinstance(reply, Exception):
                raise reply
            return reply
        monkeypatch.setattr(gemini, "generate_json", gen)
        return calls
    return install


def run(articles, reply, fake):
    calls = fake(reply)
    return make_brief.make_brief(articles, now=NOW, source_info=INFO), calls


def test_output_passes_schema_and_uses_taiwan_date(fake):
    articles = [art(1), art(2, "ithome"), art(3)]
    res, calls = run(articles, {"items": [row("a2", "products", related=["a3"]), row("a1")]}, fake)
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(res.data))
    assert errors == []
    assert res.data["date"] == "2026-12-12"
    assert res.data["generated_at"] == "2026-12-11T23:00:00Z"
    assert [i["id"] for i in res.data["items"]] == ["ithome-2026-12-12-1", "openai-2026-12-12-1"]
    first = res.data["items"][0]
    assert first["url"] == "https://example.com/2" and first["source"] == "ithome"
    assert first["published_at"] == "2026-12-11T10:00:00Z"
    # 給內容審查的原文，含同一件事的其他報導
    assert "Article 2" in res.sources[first["id"]] and "Article 3" in res.sources[first["id"]]
    assert len(calls) == 1
    prompt = calls[0]["prompt"]
    assert "2026-12-12" in prompt and "iThome" in prompt and "Article 1 {x}" in prompt
    assert "{articles}" not in prompt and calls[0]["schema"] is make_brief.RESPONSE_SCHEMA


def test_category_caps_and_max_items(fake):
    articles = [art(n) for n in range(1, 21)]
    rows = [row(f"a{n}", "products") for n in range(1, 7)]           # products 只留 4
    rows += [row(f"a{n}", "models") for n in range(7, 11)]           # models 只留 3
    rows += [row(f"a{n}", c) for n, c in zip(range(11, 16), make_brief.CATEGORIES[2:])]
    res, _ = run(articles, {"items": rows}, fake)
    cats = [i["category"] for i in res.data["items"]]
    assert cats.count("products") == 4 and cats.count("models") == 3
    assert len(cats) == 10
    assert [i["url"] for i in res.data["items"]][:4] == [f"https://example.com/{n}" for n in range(1, 5)]


def test_bad_rows_are_skipped(fake):
    articles = [art(1), art(2), art(3), art(4), art(5, url="http://insecure.example/5")]
    bad_text = row("a3")
    bad_text["teaser"] = {"zh": "  ", "en": "x"}
    rows = [
        row("a1"),
        row("a1"),                     # 重複
        row("a9"),                     # 不存在
        row("a2", "rumors"),           # 類別不對
        bad_text,                      # 雙語不完整
        row("a5"),                     # 不是 https，不會送給 AI
        "nonsense",
        row("a4", related=["a1", "a4", "zz"]),
    ]
    res, calls = run(articles, {"items": rows}, fake)
    assert [i["url"] for i in res.data["items"]] == ["https://example.com/1", "https://example.com/4"]
    assert "insecure" not in calls[0]["prompt"]


def test_related_articles_are_not_reused(fake):
    res, _ = run([art(1), art(2)], {"items": [row("a1", related=["a2"]), row("a2")]}, fake)
    assert len(res.data["items"]) == 1


def test_no_articles_or_no_usable_items_returns_none(fake):
    calls = fake({"items": []})
    assert make_brief.make_brief([], now=NOW, source_info=INFO) is None
    assert calls == []  # 沒有文章就不呼叫 Gemini
    assert make_brief.make_brief([art(1)], now=NOW, source_info=INFO) is None


def test_bad_reply_and_quota_errors_propagate(fake):
    fake(["not", "a", "dict"])
    with pytest.raises(gemini.GeminiError):
        make_brief.make_brief([art(1)], now=NOW, source_info=INFO)
    fake(gemini.QuotaExhaustedError("daily"))
    with pytest.raises(gemini.QuotaExhaustedError):
        make_brief.make_brief([art(1)], now=NOW, source_info=INFO)


def test_cli_writes_output(fake, tmp_path):
    fake({"items": [row("a1")]})
    src = tmp_path / "articles.json"
    src.write_text(json.dumps([art(1)]), encoding="utf-8")
    out = tmp_path / "brief.json"
    assert make_brief.main(["--articles", str(src), "--now", "2026-12-11T23:00:00Z", "-o", str(out)]) == 0
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["date"] == "2026-12-12" and len(data["items"]) == 1


def test_prompt_section_exists():
    assert "{articles}" in make_brief._prompt("挑選") and "{rules}" in make_brief._prompt("挑選")
    assert "{drafts}" in make_brief._prompt("撰寫") and "{rules}" in make_brief._prompt("撰寫")
    assert make_brief._writing_rules().startswith("- 文字要短")


RECENT = [{"date": "2026-12-11", "title": "前一天的 {articles} 新聞", "teaser": "前一天的亮點",
           "summary": "前一天的摘要，型號 GPT-Live-1.2"}]


def test_recent_items_go_into_the_prompt(fake):
    calls = fake({"items": [row("a1")]})
    make_brief.make_brief([art(1)], now=NOW, source_info=INFO, recent=RECENT)
    prompt = calls[0]["prompt"]
    assert '"id": "r1"' in prompt and "2026-12-11" in prompt and "前一天的亮點" in prompt
    assert "GPT-Live-1.2" in prompt.split("文章：")[0]
    assert "前一天的 {articles} 新聞" in prompt  # 標題裡的大括號不會被換掉
    assert "{recent}" not in prompt


def test_repeat_without_new_development_is_skipped(fake):
    rows = [
        row("a1", repeat_of="r1", whats_new=""),
        row("a2", repeat_of="r1", whats_new="  "),
        row("a3", repeat_of="r1"),
        row("a4", repeat_of="r1", whats_new="今天正式在台灣開放"),
        row("a5", repeat_of="", whats_new=""),
        row("a6", repeat_of="無", whats_new=""),  # 不是清單裡的代號，當成沒有重複
        row("a7", repeat_of="[R1]", whats_new="無"),
    ]
    calls = fake({"items": rows})
    res = make_brief.make_brief([art(n) for n in range(1, 8)], now=NOW, source_info=INFO, recent=RECENT)
    assert len(calls) == 1
    assert [i["url"] for i in res.data["items"]] == [f"https://example.com/{n}" for n in (4, 5, 6)]
    # 只給程式檢查用的欄位不會寫進資料檔
    assert not {"repeat_of", "whats_new"} & set(res.data["items"][0])


def test_other_reports_of_old_news_are_skipped_too(fake):
    fake({"items": [row("a1", related=["a2"], repeat_of="r1", whats_new=""), row("a2"), row("a3")]})
    res = make_brief.make_brief([art(1), art(2), art(3)], now=NOW, source_info=INFO, recent=RECENT)
    assert [i["url"] for i in res.data["items"]] == ["https://example.com/3"]


def test_old_news_with_missing_text_still_blocks_its_other_reports(fake):
    old = row("a1", related=["a2"], repeat_of="r1", whats_new="")
    old["teaser"] = {"zh": "", "en": ""}
    fake({"items": [old, row("a2"), row("a3")]})
    res = make_brief.make_brief([art(1), art(2), art(3)], now=NOW, source_info=INFO, recent=RECENT)
    assert [i["url"] for i in res.data["items"]] == ["https://example.com/3"]


def test_cli_reads_recent_from_data_dir(fake, tmp_path):
    calls = fake({"items": [row("a1")]})
    (tmp_path / "brief").mkdir()
    (tmp_path / "brief" / "2026-12-11.json").write_text(
        json.dumps({"items": [{"title": text("昨天"), "teaser": text("亮點"), "url": "https://x.example"}]}),
        encoding="utf-8")
    src = tmp_path / "articles.json"
    src.write_text(json.dumps([art(1)]), encoding="utf-8")
    assert make_brief.main(["--articles", str(src), "--now", "2026-12-11T23:00:00Z",
                            "--data-dir", str(tmp_path), "-o", str(tmp_path / "o.json")]) == 0
    assert "昨天 中文" in calls[0]["prompt"]


def test_length_note_counts_latin_letters_as_half():
    ok = {"title": {"zh": "ChatGPT 可以開鏡頭，邊看邊聊", "en": "ChatGPT can now see through your camera"},
          "teaser": text("短"), "summary": text("短")}
    assert make_brief.zh_length("GPT-6 好") == 4
    assert make_brief.length_note(ok) == ""
    long = {**ok, "title": {"zh": "字" * 33, "en": "ok"}, "summary": {"zh": "短", "en": "word " * 43}}
    note = make_brief.length_note(long)
    assert "標題（title）的中文" in note and "摘要（summary）的英文" in note and "亮點句" not in note


def test_length_note_flags_titles_barely_over_one_line():
    def note(n):
        return make_brief.length_note({"title": {"zh": "字" * n, "en": "ok"}, "teaser": text("短"), "summary": text("短")})
    assert [n for n in range(1, 33) if note(n)] == list(range(17, 24))
    assert "只比一行多一點" in note(20)
