"""從精選來源清單抓最近一天的文章（給 make_brief 匯入）。

用法：
    python scripts/fetch_news.py --data-dir data [--now 2026-12-11T23:00:00Z] [-o out.json]

做的事：
- 讀 config/sources.yaml 的所有來源；RSS 用 feedparser，format: html 的用 requests + beautifulsoup4。
- 只留下上一次每日精選之後發布的文章：至少看 24 小時，最多 48 小時。每天實際更新的時間會差幾個小時，
  固定只看 24 小時會漏掉中間的新聞。同網址或標題正規化後相同的只留一則。
- 讀 <data-dir>/brief/YYYY-MM-DD.json 過去 7 天的檔案（不含今天），排除已出現過的網址；檔案不夠有多少讀多少。
  今天的檔案會被這次的結果取代，所以不排除，同一天重跑才不會把重要的新聞換掉。
- 某個來源壞掉時記錄後跳過，不讓整次失敗。
"""
from __future__ import annotations

import argparse
import calendar
import datetime as dt
import json
import logging
import pathlib
import re
import sys
import threading
import time
import unicodedata
from urllib.parse import urldefrag, urljoin, urlsplit

import feedparser
import requests
import yaml
from bs4 import BeautifulSoup

log = logging.getLogger("fetch_news")

ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_SOURCES = ROOT / "config" / "sources.yaml"
WINDOW = dt.timedelta(days=1)
MAX_WINDOW = dt.timedelta(days=2)
HISTORY_DAYS = 7
TIMEOUT = 30  # 秒；讀一個來源清單的總時間
ARTICLE_SECONDS = 20  # 打開一篇文章的總時間；超過就跳過，只用來源給的簡介
MAX_BYTES = 10_000_000  # 一頁最多下載多少，正常的文章和清單遠小於這個
ARTICLE_CHARS = 5000  # 每篇原文最多讀幾個字，省 token
ARTICLE_MIN = 400  # 比這短的多半是擋機器人或要登入的頁面，不算讀到原文
USER_AGENT = "ai-all-along-bot/1.0 (+https://github.com/cloudberry317/ai-all-along)"
TW = dt.timezone(dt.timedelta(hours=8))

# 測試時可以換掉
_session = requests.Session()


def _get(url: str, seconds: float = TIMEOUT) -> bytes:
    """下載整頁，最多花 seconds 秒、MAX_BYTES 個位元組，超過就丟出例外。

    requests 的 timeout 只管「多久沒有動靜」，一直很慢地傳資料的網站不會觸發，
    所以在另一個執行緒下載，時間到就不等了（daemon：不會擋住程式結束）。
    """
    done: dict = {}

    def download() -> None:
        try:
            done["body"] = _download(url, seconds)
        except Exception as e:  # 交給外面丟，和沒有執行緒時一樣
            done["error"] = e

    worker = threading.Thread(target=download, daemon=True)
    worker.start()
    worker.join(seconds)
    if "error" in done:
        raise done["error"]
    if "body" not in done:
        raise TimeoutError(f"超過 {seconds:g} 秒還沒下載完")
    return done["body"]


def _download(url: str, seconds: float) -> bytes:
    stop = time.monotonic() + seconds
    with _session.get(url, timeout=seconds, headers={"User-Agent": USER_AGENT}, stream=True) as resp:
        resp.raise_for_status()
        body = bytearray()
        for chunk in resp.iter_content(64 * 1024):
            body += chunk
            if len(body) > MAX_BYTES:
                raise ValueError(f"超過 {MAX_BYTES // 1_000_000} MB")
            if time.monotonic() > stop:  # 外面已經不等了，湊滿一塊就停
                raise TimeoutError(f"超過 {seconds:g} 秒還沒下載完")
        return bytes(body)


def normalize_title(title: str) -> str:
    text = unicodedata.normalize("NFKC", title).casefold()
    return re.sub(r"[\W_]+", "", text)


def _clean_text(html: str) -> str:
    return re.sub(r"\s+", " ", BeautifulSoup(html or "", "lxml").get_text(" ")).strip()


def _iso(d: dt.datetime) -> str:
    return d.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_rss(content: bytes | str, source: dict) -> list[dict]:
    feed = feedparser.parse(content)
    items = []
    for e in feed.entries:
        title = _clean_text(e.get("title", ""))
        url = (e.get("link") or "").strip()
        parsed = e.get("published_parsed") or e.get("updated_parsed")
        if not title or not url or not parsed:
            continue
        published = dt.datetime.fromtimestamp(calendar.timegm(parsed), dt.timezone.utc)
        items.append({
            "title": title,
            "url": url,
            "source": source["id"],
            "published": _iso(published),
            "summary": _clean_text(e.get("summary", "")),
        })
    return items


def _parse_date(text: str) -> dt.datetime | None:
    text = text.strip()
    for fmt in ("%b %d, %Y", "%B %d, %Y", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(text, fmt).replace(tzinfo=dt.timezone.utc)
        except ValueError:
            pass
    try:
        d = dt.datetime.fromisoformat(text.replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return None


def parse_html(content: bytes | str, source: dict) -> list[dict]:
    """讀新聞列表網頁：同一個網站、有標題和日期的連結算一則。

    不看網址開頭：Anthropic 的重要發表不一定放在 /news/ 底下（例如 /claude-opus-5-6-and-sonnet-5-6）。
    """
    soup = BeautifulSoup(content, "lxml")
    base = source["rss"]
    host = urlsplit(base).netloc
    items, seen = [], {base.rstrip("/")}
    for a in soup.find_all("a", href=True):
        url = urldefrag(urljoin(base, a["href"]))[0]
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.netloc != host or not parts.path.strip("/") or url.rstrip("/") in seen:
            continue
        time_tag = _find_date_tag(a)
        heading = a.find(re.compile(r"^h[1-6]$"))
        if not time_tag or not heading:
            continue
        published = _parse_date(time_tag.get("datetime") or time_tag.get_text())
        title = _clean_text(str(heading))
        if not published or not title:
            continue
        seen.add(url.rstrip("/"))
        items.append({
            "title": title,
            "url": url,
            "source": source["id"],
            "published": _iso(published),
            "summary": _html_summary(a),
        })
    return items


def _html_summary(link) -> str:
    """連結裡標題下面的簡介；沒有就回傳空字串。"""
    for p in link.find_all("p"):
        text = _clean_text(str(p))
        if text and not p.find("time"):
            return text
    return ""


def _find_date_tag(link, max_levels: int = 4):
    """找這則新聞的 <time>：先找連結裡面，再往外找幾層。

    Anthropic 的列表頁把日期放在連結外面（和連結同一個區塊），
    所以往外找；只有那一層剛好一個 <time> 才算，免得拿到別則的日期。
    """
    node = link
    for _ in range(max_levels + 1):
        tags = node.find_all("time")
        if len(tags) == 1:
            return tags[0]
        if len(tags) > 1 or node.parent is None:
            return None
        node = node.parent
    return None


def fetch_source(source: dict) -> list[dict]:
    content = _get(source["rss"])
    if source.get("format") == "html":
        return parse_html(content, source)
    return parse_rss(content, source)


def page_description(content: bytes | str) -> str:
    """文章網頁自己寫的簡介（meta description）；沒有就回傳空字串。"""
    soup = BeautifulSoup(content, "lxml")
    for attrs in ({"property": "og:description"}, {"name": "description"}):
        tag = soup.find("meta", attrs=attrs)
        text = _clean_text(tag.get("content", "")) if tag else ""
        if text:
            return text
    return ""


def article_text(url: str) -> str:
    """打開文章網頁，取出內文的前 ARTICLE_CHARS 個字；讀不到（擋機器人、要登入、版面認不出來）就回傳空字串。"""
    start = time.monotonic()
    try:
        page = _get(url, ARTICLE_SECONDS)
        log.info("打開 %s 花了 %.1f 秒", url, time.monotonic() - start)
        soup = BeautifulSoup(page, "lxml")
        for tag in soup(["script", "style", "noscript", "nav", "header", "footer", "aside", "form", "figure"]):
            tag.decompose()
        # 先找標成文章的區塊；一頁可能有好幾個（相關文章），取內文最長的
        for name in ("article", "main", "body"):
            text = max((_paragraphs(node) for node in soup.find_all(name)), key=len, default="")
            if len(text) >= ARTICLE_MIN:
                return text[:ARTICLE_CHARS]
    except Exception as e:
        log.warning("讀不到原文 %s（%.1f 秒）：%s", url, time.monotonic() - start, e)
        return ""
    log.warning("讀不到原文 %s：找不到內文", url)
    return ""


def _paragraphs(node) -> str:
    rows = (_clean_text(str(p)) for p in node.find_all(["p", "li", "h2", "h3", "blockquote"])
            if not p.find(["p", "li", "blockquote"]))  # 外層的引言、清單不重複算
    return "\n".join(r for r in rows if r)


def _add_missing_summaries(articles: list[dict], sources: list[dict]) -> None:
    """網頁來源的列表多半只有標題：要用到的那幾篇，再打開文章讀簡介。讀不到就維持只有標題。

    有些文章沒寫自己的簡介，放的是整個網站的介紹（和列表頁相同），那種不能當成新聞內容。
    """
    list_urls = {s["id"]: s["rss"] for s in sources if s.get("format") == "html"}
    site_text: dict[str, str] = {}
    for a in articles:
        src = a["source"]
        if src not in list_urls or a["summary"]:
            continue
        try:
            if src not in site_text:
                site_text[src] = page_description(_get(list_urls[src]))
            text = page_description(_get(a["url"], ARTICLE_SECONDS))
            a["summary"] = "" if text == site_text[src] else text
        except Exception as e:
            log.warning("no summary for %s: %s", a["url"], e)


def load_sources(path: pathlib.Path = DEFAULT_SOURCES) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)["sources"]


def _history(data_dir: pathlib.Path, now: dt.datetime) -> list[tuple[str, dict]]:
    """過去 7 天（不含今天）每日精選的條目：[(日期, 條目)…]，新的日子在前；檔案缺了或壞了就略過。"""
    rows: list[tuple[str, dict]] = []
    today = now.astimezone(TW).date()
    for n in range(1, HISTORY_DAYS + 1):
        date = str(today - dt.timedelta(days=n))
        path = pathlib.Path(data_dir) / "brief" / f"{date}.json"
        if not path.is_file():
            continue
        try:
            items = json.loads(path.read_text(encoding="utf-8")).get("items", [])
            rows.extend((date, i) for i in items if isinstance(i, dict))
        except (OSError, ValueError, TypeError, AttributeError) as e:
            log.warning("skip unreadable brief %s: %s", path, e)
    return rows


def load_seen_urls(data_dir: pathlib.Path, now: dt.datetime) -> set[str]:
    """過去 7 天（不含今天）每日精選的網址。"""
    return {i["url"] for _, i in _history(data_dir, now) if isinstance(i.get("url"), str)}


def load_recent_items(data_dir: pathlib.Path, now: dt.datetime) -> list[dict]:
    """過去 7 天（不含今天）報過的事：[{"date", "title", "teaser", "summary"}…]（中文），新的在前。

    給 make_brief 比對用：同一件事換一家媒體報導時網址不同，只看網址擋不住。
    要附摘要：標題寫白話後，產品型號常常只留在摘要裡。
    """
    out = []
    for date, item in _history(data_dir, now):
        row = {"date": date}
        for key in ("title", "teaser", "summary"):
            value = item.get(key)
            zh = value.get("zh") if isinstance(value, dict) else None
            row[key] = zh.strip() if isinstance(zh, str) else ""
        if row["title"]:
            out.append(row)
    return out


def window_start(data_dir: pathlib.Path, now: dt.datetime) -> dt.datetime:
    """從什麼時候開始算新聞：上一次（不含今天）每日精選的產生時間，限制在 24–48 小時前。"""
    today = now.astimezone(TW).date()
    for n in range(1, MAX_WINDOW.days + 1):
        path = pathlib.Path(data_dir) / "brief" / f"{today - dt.timedelta(days=n)}.json"
        try:
            last = dt.datetime.fromisoformat(
                json.loads(path.read_text(encoding="utf-8"))["generated_at"].replace("Z", "+00:00"))
            return max(now - MAX_WINDOW, min(now - WINDOW, last))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue  # 沒有這天的檔案或讀不到，看前一天
    return now - MAX_WINDOW  # 前兩天都沒有更新：看到上限，少漏一點新聞


def fetch_recent(data_dir, now: dt.datetime | None = None, sources: list[dict] | None = None,
                 sources_path: pathlib.Path = DEFAULT_SOURCES) -> list[dict]:
    """回傳上一次每日精選之後、去重、排除過去 7 天已出現過的文章（新的在前）。所有來源都讀不到時丟出例外。

    每則有 title、url、source、published（ISO 8601 UTC）、summary。
    """
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    if sources is None:
        sources = load_sources(sources_path)
    seen_urls = load_seen_urls(pathlib.Path(data_dir), now)
    cutoff = window_start(pathlib.Path(data_dir), now)

    articles: list[dict] = []
    working = 0
    for source in sources:
        try:
            found = fetch_source(source)
            if not found:  # 網頁改版時常常不會出錯，只是一則都讀不到
                log.warning("source %s returned no articles", source.get("id"))
            else:
                working += 1
            articles.extend(found)
        except Exception as e:  # 單一來源壞掉不影響其他來源
            log.warning("skip source %s: %s", source.get("id"), e)

    if sources and not working:  # 不是今天沒新聞，是抓新聞的地方壞了：要算失敗，才會通知
        raise RuntimeError(f"{len(sources)} 個來源全部讀不到文章")

    articles.sort(key=lambda a: a["published"], reverse=True)
    result, urls, titles = [], set(), set()
    for a in articles:
        published = dt.datetime.strptime(a["published"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
        # 只有日期的來源（例如 Anthropic）時間是 00:00，實際可能是那天任何時候發布，所以算到那天結束。
        latest = published + dt.timedelta(days=1) if published.time() == dt.time(0) else published
        if published > now or latest < cutoff:
            continue
        key = normalize_title(a["title"])
        if a["url"] in seen_urls or a["url"] in urls or key in titles:
            continue
        urls.add(a["url"])
        titles.add(key)
        result.append(a)
    _add_missing_summaries(result, sources)
    return result


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Fetch recent articles from the Source List.")
    p.add_argument("--data-dir", default=str(ROOT / "data"), help="含 brief/ 的資料夾")
    p.add_argument("--sources", default=str(DEFAULT_SOURCES), help="精選來源清單路徑")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；預設是目前時間")
    p.add_argument("-o", "--output", help="輸出 JSON 檔；省略時印到 stdout")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    now = None
    if args.now:
        now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00"))
    articles = fetch_recent(args.data_dir, now=now, sources_path=pathlib.Path(args.sources))
    text = json.dumps(articles, ensure_ascii=False, indent=2)
    if args.output:
        pathlib.Path(args.output).write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    log.info("%d articles", len(articles))
    return 0


if __name__ == "__main__":
    sys.exit(main())
