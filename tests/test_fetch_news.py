"""scripts/fetch_news.py 的單元測試：不連網，用 tests/fixtures/fetch_news/ 的範例檔。"""
import datetime as dt
import json
import pathlib
import sys
import time

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
import fetch_news  # noqa: E402

FIX = pathlib.Path(__file__).parent / "fixtures" / "fetch_news"
NOW = dt.datetime(2026, 12, 11, 12, 0, tzinfo=dt.timezone.utc)


@pytest.fixture
def fake_net(monkeypatch):
    def fake_get(url, *_):
        if url == "https://example.com/feed":
            return (FIX / "sample.rss").read_bytes()
        if url == "https://www.anthropic.com/news":
            return (FIX / "anthropic.html").read_bytes()
        raise RuntimeError("boom")
    monkeypatch.setattr(fetch_news, "_get", fake_get)


def write_brief(data_dir, date, urls):
    d = data_dir / "brief"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{date}.json").write_text(json.dumps({"items": [{"url": u} for u in urls]}))


def test_parse_rss():
    src = {"id": "good"}
    items = fetch_news.parse_rss((FIX / "sample.rss").read_bytes(), src)
    assert len(items) == 4
    first = items[0]
    assert first["summary"] == "A new model."
    assert first["published"] == "2026-12-11T02:00:00Z"
    assert set(first) == {"title", "url", "source", "published", "summary"}


def test_parse_html():
    items = fetch_news.parse_html((FIX / "anthropic.html").read_bytes(),
                                  {"id": "anthropic", "rss": "https://www.anthropic.com/news"})
    assert [i["url"] for i in items] == ["https://www.anthropic.com/news/new-thing",
                                          "https://www.anthropic.com/news/older-thing"]
    assert items[0]["title"] == "Anthropic ships a new thing"
    assert items[0]["published"] == "2026-12-11T00:00:00Z"


def test_fetch_recent_filters_dedupes_and_skips_broken(fake_net, tmp_path):
    write_brief(tmp_path, "2026-12-08", ["https://example.com/seen"])
    got = fetch_news.fetch_recent(tmp_path, now=NOW, sources_path=FIX / "sources.yaml")
    urls = [a["url"] for a in got]
    # 舊文章、已出現過的網址、標題重複的、壞掉的來源都被排除
    assert sorted(urls) == ["https://example.com/a", "https://www.anthropic.com/news/new-thing"]
    assert "https://example.com/dup" not in urls


def test_brief_older_than_7_days_not_excluded(fake_net, tmp_path):
    write_brief(tmp_path, "2026-12-01", ["https://example.com/seen"])
    got = fetch_news.fetch_recent(tmp_path, now=NOW, sources_path=FIX / "sources.yaml")
    assert "https://example.com/seen" in [a["url"] for a in got]


def test_missing_and_bad_brief_files_ok(fake_net, tmp_path):
    (tmp_path / "brief").mkdir()
    (tmp_path / "brief" / "2026-12-10.json").write_text("not json")
    got = fetch_news.fetch_recent(tmp_path, now=NOW, sources_path=FIX / "sources.yaml")
    assert got
    assert fetch_news.fetch_recent(tmp_path / "nope", now=NOW, sources_path=FIX / "sources.yaml")


def test_todays_own_brief_is_not_excluded(fake_net, tmp_path):
    # 同一天重跑會取代今天的檔案，不能把今天已經選過的重要新聞排除掉
    first = fetch_news.fetch_recent(tmp_path, now=NOW, sources_path=FIX / "sources.yaml")
    write_brief(tmp_path, "2026-12-11", [a["url"] for a in first])
    assert fetch_news.fetch_recent(tmp_path, now=NOW, sources_path=FIX / "sources.yaml") == first


@pytest.mark.parametrize("date, generated_at, hours", [
    ("2026-12-10", "2026-12-10T06:00:00Z", 30),  # 昨天比較早更新：從那時開始看，不漏新聞
    ("2026-12-10", "2026-12-10T15:00:00Z", 24),  # 至少看 24 小時
    ("2026-12-09", "2026-12-09T01:00:00Z", 48),  # 昨天沒更新：往前看，最多 48 小時
    ("2026-12-11", "2026-12-11T01:00:00Z", 48),  # 今天的不算
    ("2026-12-01", "2026-12-01T01:00:00Z", 48),  # 停更好幾天：一樣看 48 小時
])
def test_window_starts_at_previous_brief(tmp_path, date, generated_at, hours):
    (tmp_path / "brief").mkdir()
    (tmp_path / "brief" / f"{date}.json").write_text(json.dumps({"generated_at": generated_at, "items": []}))
    assert fetch_news.window_start(tmp_path, NOW) == NOW - dt.timedelta(hours=hours)


def test_date_only_article_posted_after_last_run_is_kept(monkeypatch, tmp_path):
    # 12-10 21:00 更新過；同一天 22:00 才發布、但只標日期（00:00）的文章，隔天要抓得到
    (tmp_path / "brief").mkdir()
    (tmp_path / "brief" / "2026-12-11.json").write_text(
        json.dumps({"generated_at": "2026-12-10T21:00:00Z", "items": []}))
    now = dt.datetime(2026, 12, 11, 21, 0, tzinfo=dt.timezone.utc)

    def article(name, published):
        return {"title": name, "url": f"https://x.com/{name}", "source": "s", "published": published, "summary": ""}

    monkeypatch.setattr(fetch_news, "fetch_source", lambda source: [
        article("date-only", "2026-12-10T00:00:00Z"), article("old-date", "2026-12-09T00:00:00Z"),
        article("before", "2026-12-10T20:00:00Z"), article("after", "2026-12-10T22:00:00Z")])
    got = fetch_news.fetch_recent(tmp_path, now=now, sources=[{"id": "s"}])
    assert [a["title"] for a in got] == ["after", "date-only"]


def test_html_source_without_summary_reads_it_from_the_article(monkeypatch, tmp_path):
    list_page = (FIX / "anthropic.html").read_bytes()
    pages = {"https://www.anthropic.com/news": list_page,
             "https://www.anthropic.com/news/new-thing": b'<meta property="og:description" content="What it does.">'}
    monkeypatch.setattr(fetch_news, "_get", lambda url, *_: pages[url])
    sources = [{"id": "anthropic", "rss": "https://www.anthropic.com/news", "format": "html"}]
    assert [a["summary"] for a in fetch_news.fetch_recent(tmp_path, now=NOW, sources=sources)] == ["What it does."]
    pages["https://www.anthropic.com/news"] = b'<meta name="description" content="What it does.">' + list_page
    assert [a["summary"] for a in fetch_news.fetch_recent(tmp_path, now=NOW, sources=sources)] == [""]  # 整站的介紹
    del pages["https://www.anthropic.com/news/new-thing"]  # 文章打不開：保留只有標題的那則
    assert [a["summary"] for a in fetch_news.fetch_recent(tmp_path, now=NOW, sources=sources)] == [""]


def test_normalize_title():
    assert fetch_news.normalize_title("  New   Model Launched! ") == fetch_news.normalize_title("new model launched")


def test_cli_writes_file(fake_net, tmp_path):
    out = tmp_path / "out.json"
    code = fetch_news.main(["--data-dir", str(tmp_path), "--sources", str(FIX / "sources.yaml"),
                            "--now", "2026-12-11T12:00:00Z", "-o", str(out)])
    assert code == 0
    assert len(json.loads(out.read_text())) == 3


def test_parse_html_date_outside_link():
    items = fetch_news.parse_html((FIX / "anthropic_sibling.html").read_bytes(),
                                  {"id": "anthropic", "rss": "https://www.anthropic.com/news"})
    assert [(i["url"].rsplit("/", 1)[1], i["published"][:10]) for i in items] == [
        ("risk-report-updates", "2026-12-09"),
        ("joint-statement", "2026-12-05"),
    ]
    assert [i["summary"] for i in items] == ["Summary", ""]  # 有簡介就帶上，AI 才有內容可以寫


def test_load_recent_items_skips_today_and_broken_entries(tmp_path):
    folder = tmp_path / "brief"
    folder.mkdir()
    now = dt.datetime(2026, 12, 11, 23, 0, tzinfo=dt.timezone.utc)  # 台灣 12-12

    def put(date, items):
        (folder / f"{date}.json").write_text(json.dumps({"items": items}), encoding="utf-8")
    good = {"title": {"zh": "標題", "en": "T"}, "teaser": {"zh": "亮點", "en": "t"},
            "summary": {"zh": "摘要 GPT-Live-1.2", "en": "s"}, "url": "https://x.example/1"}
    put("2026-12-12", [good])                                  # 今天：不算
    put("2026-12-11", [good, {"title": None}, "壞的", {"title": {"zh": "沒有亮點"}}])
    put("2026-12-05", [{**good, "title": {"zh": "第 7 天"}}])
    put("2026-12-04", [{**good, "title": {"zh": "太舊"}}])
    (folder / "2026-12-10.json").write_text("{壞掉", encoding="utf-8")
    (folder / "2026-12-09.json").write_text("[]", encoding="utf-8")
    assert fetch_news.load_recent_items(tmp_path, now) == [
        {"date": "2026-12-11", "title": "標題", "teaser": "亮點", "summary": "摘要 GPT-Live-1.2"},
        {"date": "2026-12-11", "title": "沒有亮點", "teaser": "", "summary": ""},
        {"date": "2026-12-05", "title": "第 7 天", "teaser": "亮點", "summary": "摘要 GPT-Live-1.2"},
    ]
    assert fetch_news.load_seen_urls(tmp_path, now) == {"https://x.example/1"}


def test_article_text_takes_the_longest_article_without_menus(monkeypatch):
    body = "".join(f"<p>Paragraph {n} {'word ' * 30}</p>" for n in range(9))
    html = f"""<body><nav><p>MENU</p></nav><article><p>Related story</p></article>
        <article><h2>Heading</h2><script>bad()</script>{body}<blockquote><p>Quote once</p></blockquote></article>
        <footer><p>FOOTER</p></footer></body>"""
    monkeypatch.setattr(fetch_news, "_get", lambda url, *_: html.encode())
    out = fetch_news.article_text("https://example.com/a")
    assert out.startswith("Heading\nParagraph 0") and out.count("Quote once") == 1
    assert not any(word in out for word in ("MENU", "FOOTER", "bad()", "Related"))
    monkeypatch.setattr(fetch_news, "ARTICLE_CHARS", 500)
    assert len(fetch_news.article_text("https://example.com/a")) == 500


def test_article_text_is_empty_when_the_page_cannot_be_read(monkeypatch):
    monkeypatch.setattr(fetch_news, "_get", lambda url, *_: b"<body><p>Please log in</p></body>")
    assert fetch_news.article_text("https://example.com/a") == ""

    def boom(url, *_):
        raise OSError("403")
    monkeypatch.setattr(fetch_news, "_get", boom)
    assert fetch_news.article_text("https://example.com/a") == ""


class FakeResponse:
    """假的網站回應：每次給一塊內容，中間停 pause 秒。"""

    def __init__(self, chunks, pause=0.0):
        self.chunks, self.pause = chunks, pause

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def raise_for_status(self):
        pass

    def iter_content(self, _size):
        for chunk in self.chunks:
            time.sleep(self.pause)
            yield chunk


def test_a_page_that_keeps_trickling_is_given_up(monkeypatch):
    monkeypatch.setattr(fetch_news._session, "get", lambda *a, **k: FakeResponse([b"x"] * 100, pause=0.05))
    start = time.monotonic()
    with pytest.raises(TimeoutError):
        fetch_news._get("https://example.com/slow", 0.2)
    assert time.monotonic() - start < 1

    monkeypatch.setattr(fetch_news, "ARTICLE_SECONDS", 0.2)
    assert fetch_news.article_text("https://example.com/slow") == ""  # 改用簡介，不影響其他新聞


def test_a_huge_page_is_given_up_and_a_normal_one_is_read(monkeypatch):
    monkeypatch.setattr(fetch_news, "MAX_BYTES", 10)
    monkeypatch.setattr(fetch_news._session, "get", lambda *a, **k: FakeResponse([b"12345"] * 3))
    with pytest.raises(ValueError):
        fetch_news._get("https://example.com/huge")
    monkeypatch.setattr(fetch_news._session, "get", lambda *a, **k: FakeResponse([b"12345"] * 2))
    assert fetch_news._get("https://example.com/ok") == b"1234512345"


<<<<<<< HEAD
def test_parse_html_takes_launches_outside_news_folder():
    def card(href, extra="<time>Dec 21, 2026</time>"):
        return f'<li><a href="{href}">{extra}<h3>Title {href}</h3></a></li>'
    page = "<ul>" + "".join([
        card("/claude-opus-5-6-and-sonnet-5-6"), card("/research/aligning-claude"), card("/news/a-post"),
        card("/news/a-post/"),  # 同一篇
        card("/news"), card("/"), card("https://other.example/post"),  # 列表頁、首頁、別的網站
        card("/careers", extra=""),  # 沒有日期
    ]) + "</ul>"
    items = fetch_news.parse_html(page, {"id": "anthropic", "rss": "https://www.anthropic.com/news"})
    assert [i["url"].split(".com", 1)[1] for i in items] == [
        "/claude-opus-5-6-and-sonnet-5-6", "/research/aligning-claude", "/news/a-post"]
=======
def test_every_source_broken_is_an_error_not_a_quiet_day(monkeypatch, tmp_path):
    sources = [{"id": "a", "rss": "https://a.example/rss"}, {"id": "b", "rss": "https://b.example/news", "format": "html"}]

    def one_down_one_empty(url, *_):
        if "a.example" in url:
            raise RuntimeError("boom")
        return b"<html></html>"  # 網頁改版：打得開，但一則都讀不到
    monkeypatch.setattr(fetch_news, "_get", one_down_one_empty)
    with pytest.raises(RuntimeError, match="全部讀不到"):
        fetch_news.fetch_recent(tmp_path, now=NOW, sources=sources)
>>>>>>> caf24cc (wip notify)
