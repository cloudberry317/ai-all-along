"""從 fetch_news 抓到的文章產生當天的每日精選（還沒經過內容審查）。

用法：
    python scripts/fetch_news.py -o articles.json
    python scripts/make_brief.py --articles articles.json [--data-dir data] [--now 2026-12-11T23:00:00Z] [-o brief.json]

做的事：
- 一次 Gemini 呼叫（prompts/brief.md「挑選」）挑出最多 10 則，照話題度排序，寫中英標題、亮點句、摘要和新聞類別。
- 再打開挑中的文章，一次 Gemini 呼叫（「撰寫」）照原文重寫文字；讀不到原文的維持照簡介寫的版本。
- 程式再檢查一次 AI 的回覆：文章代號要存在、同一篇不重複、類別要對、雙語文字不可空白、
  網址要是 https；`products` 最多 4 則、其他類別最多 3 則、總共最多 10 則。不合格的那則跳過。
- 前幾天報過的事不再選，換一家媒體報導也一樣；有新進展才可以，AI 要寫出新在哪裡（whats_new），沒寫就跳過。
- 網址、來源、發布時間一律從原文章帶入，不用 AI 寫的。
- 日期用台灣時間（Asia/Taipei）算，generated_at 用 UTC。

給每日排程（scripts/run_daily.py）用：

    result = make_brief.make_brief(articles, now=now, recent=fetch_news.load_recent_items(data_dir, now))
    result.data      # 符合 schemas/brief.schema.json 的 dict；沒有可用的新聞時 result 是 None
    result.sources   # {條目 id: 原文標題和摘要}，給內容審查（lib/review.py）對照用

    make_brief.write_from_articles(result)   # 讀挑中文章的原文再寫一次，讀不到的維持原樣

寫檔（每日精選的檔案和 latest.json）由 run_daily.py 在內容審查之後做。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import pathlib
import re
import sys
from dataclasses import dataclass, field

import yaml

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import fetch_news  # noqa: E402
from lib import bilingual, gemini  # noqa: E402

log = logging.getLogger("make_brief")

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROMPT_PATH = ROOT / "prompts" / "brief.md"
DEFAULT_SOURCES = ROOT / "config" / "sources.yaml"
TW = dt.timezone(dt.timedelta(hours=8))

MAX_ITEMS = 10
# 新聞類別（優先度順序，見 docs/data-format.md）和每天的上限
CATEGORIES = ["products", "models", "safety-policy", "use-cases",
              "companies", "chips-compute", "funding"]
CATEGORY_CAP = {c: 3 for c in CATEGORIES} | {"products": 4}
# 太長的上限（比提示詞要求的多留一點）：中文是全形字數（英數字算半個字），英文是單字數。
# 超過時請 AI 縮短，但不會因此拿掉新聞。標題 32 個字是 412px 寬的手機兩行放得下的長度。
LENGTH_LIMITS = {"title": ("標題", 32, 14), "teaser": ("亮點句", 30, 18), "summary": ("摘要", 75, 42)}
# 中文標題在手機上一行放得下（16 個字以內），或明顯用到第二行（24 個字以上）；介於中間時第二行只剩幾個字，請 AI 改寫。
TITLE_ONE_LINE, TITLE_TWO_LINES = 16, 24
SUMMARY_CHARS = 600  # 每篇原文摘要最多送給 AI 的字數，省 token

_TEXT = {
    "type": "object",
    "properties": {"zh": {"type": "string"}, "en": {"type": "string"}},
    "required": ["zh", "en"],
}
RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "ref": {"type": "string"},
                    "related": {"type": "array", "items": {"type": "string"}},
                    "repeat_of": {"type": "string"},  # 前幾天報過同一件事時的代號，沒有就是空字串
                    "whats_new": {"type": "string"},  # 和那天比，新在哪裡；不會放到網站上
                    "category": {"type": "string", "enum": CATEGORIES},
                    "title": _TEXT,
                    "teaser": _TEXT,
                    "summary": _TEXT,
                },
                "required": ["ref", "repeat_of", "whats_new", "category", "title", "teaser", "summary"],
            },
        }
    },
    "required": ["items"],
}


WRITE_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"id": {"type": "string"}, "title": _TEXT, "teaser": _TEXT, "summary": _TEXT},
                "required": ["id", "title", "teaser", "summary"],
            },
        }
    },
    "required": ["items"],
}


@dataclass
class BriefResult:
    data: dict
    sources: dict[str, str] = field(default_factory=dict)


def tw_date(now: dt.datetime) -> str:
    return now.astimezone(TW).date().isoformat()


def load_source_info(path: pathlib.Path = DEFAULT_SOURCES) -> dict[str, dict]:
    """精選來源清單：{id: {"name", "lang"}}；讀不到就回傳空的（只是少一點提示）。"""
    try:
        with open(path, encoding="utf-8") as f:
            return {s["id"]: s for s in yaml.safe_load(f)["sources"]}
    except (OSError, KeyError, TypeError, yaml.YAMLError) as e:
        log.warning("讀不到精選來源清單 %s：%s", path, e)
        return {}


def make_brief(articles: list[dict], *, now: dt.datetime | None = None,
               source_info: dict[str, dict] | None = None,
               recent: list[dict] | None = None) -> BriefResult | None:
    """挑出當天的每日精選。沒有文章或 AI 沒挑出可用的條目時回傳 None。

    recent 是前幾天報過的事（fetch_news.load_recent_items），用來避免重複。

    每日額度用完（gemini.QuotaExhaustedError）和其他 GeminiError 直接往外丟，
    讓呼叫端保留上一次的內容。
    """
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    if source_info is None:
        source_info = load_source_info()

    by_ref = {f"a{n}": a for n, a in enumerate(articles, 1)
              if (a.get("url") or "").startswith("https://") and a.get("title")}
    if not by_ref:
        log.info("沒有可用的文章")
        return None

    date = tw_date(now)
    recent_rows = [{"id": f"r{n}", **r} for n, r in enumerate(recent or [], 1)]
    prompt = _fill(_prompt("挑選"), {
        "rules": _writing_rules(),
        "date": date,
        "max_items": str(MAX_ITEMS),
        "recent": json.dumps(recent_rows, ensure_ascii=False, indent=1),
        "articles": _articles_payload(by_ref, source_info),
    })
    reply = gemini.generate_json(prompt, schema=RESPONSE_SCHEMA, temperature=0.3)
    rows = reply.get("items") if isinstance(reply, dict) else None
    if not isinstance(rows, list):
        raise gemini.GeminiError("每日精選的回覆沒有 items")

    items, sources = _build_items(rows, by_ref, date, {r["id"] for r in recent_rows})
    if not items:
        log.warning("AI 沒有挑出可用的條目")
        return None
    data = {
        "date": date,
        "generated_at": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "items": items,
    }
    log.info("每日精選 %s：%d 則（%d 篇文章中挑選）", date, len(items), len(by_ref))
    return BriefResult(data=data, sources=sources)


def write_from_articles(result: BriefResult) -> None:
    """打開挑中的文章，照原文重寫標題、亮點句和摘要（一次 Gemini 呼叫），並把原文交給內容審查對照。

    精選來源只給標題和一兩句簡介，只看簡介寫容易補出原文沒有的事。讀不到原文的那幾則維持照簡介寫的版本；
    這一步的 Gemini 呼叫失敗時也一樣，不影響發布。直接改 result。
    """
    items = {i["id"]: i for i in result.data["items"]}
    texts = {item_id: text for item_id, i in items.items() if (text := fetch_news.article_text(i["url"]))}
    log.info("讀到 %d／%d 則的原文", len(texts), len(items))
    if not texts:
        return
    for item_id, text in texts.items():
        result.sources[item_id] = f"{result.sources.get(item_id, '')}\n\n（原文內容，太長時只有前面一段）\n{text}".strip()
    rows = [{"id": item_id, "draft": {k: items[item_id][k] for k in ("title", "teaser", "summary")},
             "source": result.sources[item_id]} for item_id in texts]
    prompt = _fill(_prompt("撰寫"), {"rules": _writing_rules(), "drafts": json.dumps(rows, ensure_ascii=False, indent=1)})
    try:
        reply = gemini.generate_json(prompt, schema=WRITE_SCHEMA, temperature=0.3)
    except gemini.GeminiError as e:
        log.warning("照原文重寫失敗，用照簡介寫的版本：%s", e)
        return
    written = reply.get("items") if isinstance(reply, dict) else None
    for row in written if isinstance(written, list) else []:
        item_id = row.get("id") if isinstance(row, dict) else None
        if not isinstance(item_id, str) or item_id not in texts:
            continue
        new = {k: bilingual.clean(row.get(k)) for k in ("title", "teaser", "summary")}
        if None not in new.values():
            items[item_id].update(new)


def _build_items(rows: list, by_ref: dict[str, dict], date: str,
                 recent_ids: set[str]) -> tuple[list[dict], dict[str, str]]:
    items: list[dict] = []
    sources: dict[str, str] = {}
    used: set[str] = set()
    per_category: dict[str, int] = {}
    per_source: dict[str, int] = {}
    for row in rows:
        if len(items) >= MAX_ITEMS:
            break
        problem = _check_row(row, by_ref, used)
        if problem:
            log.info("跳過一則：%s", problem)
            continue
        related = list(dict.fromkeys(
            r for r in row.get("related") or [] if isinstance(r, str) and r in by_ref
            and r != row["ref"] and r not in used))
        if _is_old_news(row, recent_ids):
            log.info("跳過 %s：前幾天報過了（%s），沒有新進展", row["ref"], row["repeat_of"])
            used.update([row["ref"], *related])  # 報導同一件舊聞的其他文章也不要
            continue
        missing = next((k for k in ("title", "teaser", "summary") if bilingual.clean(row.get(k)) is None), None)
        if missing:
            log.info("跳過一則：%s 的 %s 不是完整的中英文", row["ref"], missing)
            continue
        category = row["category"]
        if per_category.get(category, 0) >= CATEGORY_CAP[category]:
            log.info("跳過 %s：%s 已滿 %d 則", row["ref"], category, CATEGORY_CAP[category])
            continue
        article = by_ref[row["ref"]]
        used.add(row["ref"])
        used.update(related)  # 報導同一件事的不再當成另一則
        per_category[category] = per_category.get(category, 0) + 1
        src = article["source"]
        per_source[src] = per_source.get(src, 0) + 1
        item_id = f"{src}-{date}-{per_source[src]}"
        item = {
            "id": item_id,
            "category": category,
            "title": bilingual.clean(row["title"]),
            "teaser": bilingual.clean(row["teaser"]),
            "summary": bilingual.clean(row["summary"]),
            "url": article["url"],
            "source": src,
        }
        if article.get("published"):
            item["published_at"] = article["published"]
        items.append(item)
        sources[item_id] = _source_text(article, [by_ref[r] for r in related])
    return items, sources


def _check_row(row, by_ref: dict[str, dict], used: set[str]) -> str:
    """回傳這則的問題；沒問題回傳空字串。文字完不完整等確認不是舊聞後才看。"""
    if not isinstance(row, dict):
        return "格式不對"
    ref = row.get("ref")
    if ref not in by_ref:
        return f"沒有這篇文章：{ref!r}"
    if ref in used:
        return f"{ref} 重複了"
    if row.get("category") not in CATEGORY_CAP:
        return f"{ref} 的新聞類別不對：{row.get('category')!r}"
    if not re.match(r"^[a-z0-9][a-z0-9-]*$", by_ref[ref].get("source", "")):
        return f"{ref} 的來源 id 不對"
    return ""


def zh_length(text: str) -> float:
    """中文版面上大約幾個字寬：英文字母、數字和空格算半個字。"""
    return sum(0.5 if ch.isascii() else 1 for ch in text)


def length_note(item: dict) -> str:
    """哪些文字的長度要調整；都合適就回傳空字串。給內容審查的 polish 用。"""
    notes = []
    if TITLE_ONE_LINE < zh_length(item["title"]["zh"]) < TITLE_TWO_LINES:
        notes.append(f"標題（title）的中文只比一行多一點：補上 source 裡有的重點，寫到 {TITLE_TWO_LINES}–30 個字；"
                     f"沒有值得補的，就縮到 {TITLE_ONE_LINE} 個字以內")
    for key, (label, zh_max, en_max) in LENGTH_LIMITS.items():
        text = item[key]
        if zh_length(text["zh"]) > zh_max:
            notes.append(f"{label}（{key}）的中文太長，縮到 {zh_max} 個字以內")
        if len(text["en"].split()) > en_max:
            notes.append(f"{label}（{key}）的英文太長，縮到 {en_max} 個單字以內")
    return "；".join(notes)


def _is_old_news(row: dict, recent_ids: set[str]) -> bool:
    """AI 標成前幾天報過、又沒寫出新進展的，就是舊聞。"""
    # 只認清單裡有的代號：AI 有時用「無」「none」表示沒有重複
    refs = re.findall(r"r\d+", str(row.get("repeat_of") or "").lower())
    if not recent_ids.intersection(refs):
        return False
    whats_new = str(row.get("whats_new") or "").strip(" 。.-「」").lower()
    return whats_new in {"", "無", "沒有", "無新進展", "沒有新進展", "none", "n/a", "null"}


def _source_text(article: dict, related: list[dict]) -> str:
    lines = [f"{article['title']}\n{article.get('summary', '')}".strip()]
    for r in related:
        lines.append(f"（同一件事的其他報導，{r['source']}）{r['title']}\n{r.get('summary', '')}".strip())
    return "\n\n".join(lines)


def _articles_payload(by_ref: dict[str, dict], source_info: dict[str, dict]) -> str:
    rows = []
    for ref, a in by_ref.items():
        info = source_info.get(a.get("source"), {})
        rows.append({
            "ref": ref,
            "source": a.get("source"),
            "source_name": info.get("name", a.get("source")),
            "lang": info.get("lang", ""),
            "title": a["title"],
            "summary": (a.get("summary") or "")[:SUMMARY_CHARS],
            "published": a.get("published", ""),
        })
    return json.dumps(rows, ensure_ascii=False, indent=1)


def _prompt(section: str) -> str:
    """prompts/brief.md 的一個「## 」段落。"""
    text = PROMPT_PATH.read_text(encoding="utf-8")
    match = re.search(rf"^## {section}\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not match:
        raise RuntimeError(f"{PROMPT_PATH} 沒有「## {section}」段落")
    return match.group(1).strip()


def _writing_rules() -> str:
    """挑選和撰寫共用的文字規則。"""
    return _prompt("文字規則")


_PLACEHOLDER = re.compile(r"\{(date|max_items|recent|articles|rules|drafts)\}")


def _fill(template: str, values: dict[str, str]) -> str:
    # 一次換完：不用 str.format（文章裡有大括號），換進去的內容也不會再被換
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Pick today's Daily Picks from fetched articles.")
    p.add_argument("--articles", required=True, help="fetch_news.py 輸出的 JSON 檔")
    p.add_argument("--data-dir", help="含 brief/ 的 data 資料夾，用來避開前幾天報過的事；省略時不比對")
    p.add_argument("--sources", default=str(DEFAULT_SOURCES), help="精選來源清單路徑")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；預設是目前時間")
    p.add_argument("-o", "--output", help="輸出 JSON 檔（未經內容審查）；省略時印到 stdout")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    now = (dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now
           else dt.datetime.now(dt.timezone.utc))
    recent = fetch_news.load_recent_items(pathlib.Path(args.data_dir), now) if args.data_dir else []
    articles = json.loads(pathlib.Path(args.articles).read_text(encoding="utf-8"))
    result = make_brief(articles, now=now, source_info=load_source_info(pathlib.Path(args.sources)),
                        recent=recent)
    if result is None:
        log.warning("沒有產生每日精選")
        return 1
    text = json.dumps(result.data, ensure_ascii=False, indent=2)
    if args.output:
        pathlib.Path(args.output).write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
