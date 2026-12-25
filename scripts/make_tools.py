"""產生每週更新的各家 AI（data/tools/latest.json）。

用法：
    python scripts/make_tools.py [--tools config/tools.yaml] [--ranking data/ranking/latest.json]
        [--prev data/tools/latest.json] [--brief-dir data/brief] [-o tools.json]

做的事：
- 讀取各家 AI 清單（config/tools.yaml）和這週的模型排行（make_ranking.py 的輸出）。
- 讀取上一次的各家 AI 檔（--prev）；檔案不存在（第一次執行）時改讀起始內容
  （data/seed/tools/latest.json），只補新產品的文字。
- **模型**：從 5 張排行依 `arena_org` 一起挑，最多 5 個，依最好的名次排序。同一模型的
  不同思考模式只算一個：整理後名稱去掉括號後相同就合併，每張排行取最好的名次。
  讀不到排行時，模型沿用上一次的內容。
- **模型介紹**由程式依它上榜的排行寫（擅長聊天、畫圖…），不交給 AI：排行資料只有名稱和名次，
  AI 沒有別的根據，只會照名字亂猜（例如把 Fable 寫成「擅長說故事」）。
- **產品**：type、pricing、platforms、url、compare 從清單照抄；上一次沒有的產品標 is_new。
- **產品文字**只在產品是新的、或過去 7 天的每日精選提到它有重大更新時才重寫，其他沿用。
  需要寫的產品合併成一次 Gemini 呼叫（prompts/tools.md），新寫的文字再送內容審查
  （lib.review.review_items，kind="各家 AI"，check_links=False）。
- Gemini 或內容審查失敗時不中斷：沿用舊文字，還沒有文字的新產品這週先不放，下週再補。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import pathlib
import re
import sys
from zoneinfo import ZoneInfo

import yaml

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import gemini, review  # noqa: E402
from lib.names import name_variants  # noqa: E402

log = logging.getLogger("make_tools")

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROMPT_PATH = ROOT / "prompts" / "tools.md"
DEFAULT_TOOLS = ROOT / "config" / "tools.yaml"
DEFAULT_SEED = ROOT / "data" / "seed" / "tools" / "latest.json"
TW = ZoneInfo("Asia/Taipei")

BOARD_ORDER = ["chat", "agents", "coding", "images", "video"]
MAX_MODELS = 5
RECENT_DAYS = 7
MAX_NEWS_PER_ITEM = 5

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
_PAREN_RE = re.compile(r"\s*[(（][^()（）]*[)）]")
_REVIEW_GUIDANCE = (
    "「各家 AI」給不懂技術的一般人看：blurb 用一句白話介紹這個產品能做什麼；"
    "best_for 寫最適合誰、highlight 寫一個特色，都要簡短；不可誇大、不可寫沒有根據的比較或價格。"
)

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
                    "id": {"type": "string"},
                    "blurb": _TEXT,
                    "best_for": _TEXT,
                    "highlight": _TEXT,
                },
                "required": ["id", "blurb"],
            },
        }
    },
    "required": ["items"],
}


# ---------- 讀檔 ----------

def load_tool_list(path: pathlib.Path = DEFAULT_TOOLS) -> list[dict]:
    """讀取各家 AI 清單，回傳 companies 串列；讀不到時回傳空串列。"""
    try:
        with open(path, encoding="utf-8") as f:
            data = yaml.safe_load(f)
    except (OSError, yaml.YAMLError) as e:
        log.warning("讀不到各家 AI 清單 %s：%s", path, e)
        return []
    companies = data.get("companies") if isinstance(data, dict) else None
    return companies if isinstance(companies, list) else []


def _read_json(path: pathlib.Path | str | None):
    if path is None:
        return None
    p = pathlib.Path(path)
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        log.warning("讀不到 %s：%s", p, e)
        return None


def load_baseline(prev: dict | pathlib.Path | str | None, seed_path: pathlib.Path = DEFAULT_SEED) -> dict:
    """上一次的各家 AI 檔；沒有（第一次執行）時用起始內容。都讀不到時回傳空的。"""
    data = prev if isinstance(prev, dict) else _read_json(prev)
    if not isinstance(data, dict):
        if prev is not None:
            log.info("找不到上一次的各家 AI 檔 %s，改讀起始內容 %s", prev, seed_path)
        data = _read_json(seed_path)
    if not isinstance(data, dict) or not isinstance(data.get("companies"), list):
        return {"companies": []}
    return data


def load_recent_briefs(brief_dir: pathlib.Path | str | None, now: dt.datetime, days: int = RECENT_DAYS) -> list[dict]:
    """過去 days 天（台灣日期，含今天）的每日精選條目；沒有就回傳空串列。"""
    if brief_dir is None:
        return []
    today = now.astimezone(TW).date()
    items: list[dict] = []
    for offset in range(days):
        day = (today - dt.timedelta(days=offset)).isoformat()
        data = _read_json(pathlib.Path(brief_dir) / f"{day}.json")
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            items.extend(i for i in data["items"] if isinstance(i, dict))
    return items


# ---------- 模型 ----------

def base_name(name: str) -> str:
    """去掉括號裡的模式或思考程度：「Claude Opus 5.5 (thinking)」→「Claude Opus 5.5」。"""
    return re.sub(r"\s+", " ", _PAREN_RE.sub("", name)).strip()


def slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "model"


def pick_models(ranking: dict | None, arena_org: list[str]) -> list[dict]:
    """從排行挑這家公司的模型：[{id, name, ranks}]，最多 5 個，依最好的名次排序。"""
    orgs = {o.strip().lower() for o in arena_org or [] if isinstance(o, str)}
    if not orgs or not isinstance(ranking, dict):
        return []
    merged: dict[str, dict] = {}
    for board in ranking.get("boards") or []:
        board_id = board.get("id") if isinstance(board, dict) else None
        if board_id not in BOARD_ORDER:
            continue
        for m in board.get("models") or []:
            if not isinstance(m, dict):
                continue
            org = m.get("organization")
            name = m.get("name")
            rank = m.get("rank")
            if not (isinstance(org, str) and org.strip().lower() in orgs):
                continue
            if not (isinstance(name, str) and name.strip() and isinstance(rank, int) and rank >= 1):
                continue
            display = base_name(name)
            if not display:
                continue
            key = display.lower()
            entry = merged.setdefault(key, {"id": slug(display), "name": display, "best": {}})
            if rank < entry["best"].get(board_id, rank + 1):
                entry["best"][board_id] = rank

    models = []
    for entry in merged.values():
        ranks = [{"board": b, "rank": entry["best"][b]} for b in BOARD_ORDER if b in entry["best"]]
        models.append({"id": entry["id"], "name": entry["name"], "ranks": ranks})
    models.sort(key=lambda m: (min(r["rank"] for r in m["ranks"]), -len(m["ranks"]), m["name"].lower()))

    # 不同名稱剛好得到同一個 id 時，只留名次較好的
    seen: set[str] = set()
    unique = []
    for m in models:
        if m["id"] in seen:
            continue
        seen.add(m["id"])
        unique.append(m)
    return unique[:MAX_MODELS]


# 每張排行比的是什麼，寫模型介紹用。排在前面的（名次最好的）是強項。
_STRENGTHS = {
    "chat": ("聊天和回答問題", "chat and Q&A"),
    "agents": ("自己一步步完成工作", "finishing multi-step tasks on its own"),
    "coding": ("做網頁和小 App", "building web pages and apps"),
    "images": ("用文字產生圖片", "making images from text"),
    "video": ("用文字產生影片", "making videos from text"),
}


def model_blurb(company: str, ranks: list[dict]) -> dict[str, str]:
    """依上榜的排行寫一句模型介紹；名次最好的排前面。"""
    ordered = sorted(ranks, key=lambda r: (r["rank"], BOARD_ORDER.index(r["board"])))
    zh, en = zip(*(_STRENGTHS[r["board"]] for r in ordered))
    if len(zh) == 1:  # 只上一張榜，看不出是不是最強項
        return {"zh": f"{company} 的模型，擅長{zh[0]}。", "en": f"A model from {company}, good at {en[0]}."}
    return {
        "zh": f"{company} 的模型，最擅長{zh[0]}，也擅長{'、'.join(zh[1:])}。",
        "en": f"A model from {company}, strongest at {en[0]}; also good at {', as well as '.join(en[1:])}.",
    }


# ---------- 主流程 ----------

def make_tools(
    tool_list: list[dict] | None = None,
    *,
    ranking: dict | None = None,
    prev: dict | pathlib.Path | str | None = None,
    seed_path: pathlib.Path = DEFAULT_SEED,
    briefs: list[dict] | None = None,
    now: dt.datetime | None = None,
) -> dict | None:
    """產生符合 schemas/tools.schema.json 的 dict；沒有任何公司可放時回傳 None。"""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    companies_cfg = load_tool_list() if tool_list is None else tool_list
    companies_cfg = [c for c in companies_cfg if _valid_company(c)]
    if not companies_cfg:
        log.warning("各家 AI 清單是空的")
        return None

    baseline = load_baseline(prev, seed_path)
    base_by_id = {c.get("id"): c for c in baseline["companies"] if isinstance(c, dict)}

    # 先排出每家公司的骨架，記下哪些項目需要寫文字
    drafts: list[dict] = []
    for cfg in companies_cfg:
        base = base_by_id.get(cfg["id"]) or {}
        old_models = {m.get("id"): m for m in base.get("models") or [] if isinstance(m, dict)}
        old_apps = {a.get("id"): a for a in base.get("apps") or [] if isinstance(a, dict)}

        if ranking is None:
            picked = [
                {"id": m["id"], "name": m["name"], "ranks": m["ranks"]}
                for m in old_models.values() if m.get("ranks")
            ]
        else:
            picked = pick_models(ranking, cfg.get("arena_org") or [])

        models = [
            {"id": m["id"], "name": m["name"], "blurb": model_blurb(cfg["company"], m["ranks"]), "ranks": m["ranks"]}
            for m in picked
        ]

        apps = []
        for a in cfg.get("apps") or []:
            if not _valid_app(a):
                continue
            old = old_apps.get(a["id"])
            app = {
                "id": a["id"],
                "name": a["name"],
                "blurb": _text((old or {}).get("blurb")),
                "is_new": old is None,
                "type": a["type"],
                "pricing": a["pricing"],
                "platforms": list(a["platforms"]),
                "_old": old is not None,
            }
            if _valid_url(a.get("url")):
                app["url"] = a["url"]
            if a.get("compare") is True:
                old_cmp = (old or {}).get("compare") or {}
                app["compare"] = {
                    "best_for": _text(old_cmp.get("best_for")),
                    "highlight": _text(old_cmp.get("highlight")),
                }
            apps.append(app)
        drafts.append({"cfg": cfg, "models": models, "apps": apps})

    texts = _write_texts(drafts, briefs or [])

    out_companies = []
    for d in drafts:
        cfg = d["cfg"]
        apps = []
        for a in d["apps"]:
            new = texts.get(f"app:{a['id']}")
            blurb = new["blurb"] if new else a["blurb"]
            app = {k: v for k, v in a.items() if not k.startswith("_") and k != "compare"}
            app["blurb"] = blurb
            if "compare" in a:
                best_for = (new or {}).get("best_for") or a["compare"]["best_for"]
                highlight = (new or {}).get("highlight") or a["compare"]["highlight"]
                if best_for is not None and highlight is not None:
                    app["compare"] = {"best_for": best_for, "highlight": highlight}
                elif not a["_old"]:
                    blurb = None  # 新產品要等比較文字一起寫好才放
                else:
                    # 舊產品剛加入比較、這週文字沒寫成：介紹照放，比較下週再補
                    log.warning("產品 %s 還沒有比較文字，這週先不放進同類比較", a["id"])
            if blurb is None:
                log.warning("產品 %s 沒有完整的介紹文字，這週先不放", a["id"])
                continue
            apps.append(app)
        out_companies.append({
            "id": cfg["id"],
            "brand": cfg["brand"],
            "company": cfg["company"],
            "models": d["models"],
            "apps": apps,
        })

    return {
        "generated_at": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "companies": out_companies,
    }


def _write_texts(drafts: list[dict], briefs: list[dict]) -> dict[str, dict]:
    """一次 Gemini 呼叫寫新產品和有重大更新的產品，再經內容審查。回傳 {key: 文字}。"""
    new_items: list[dict] = []
    maybe_updated: list[dict] = []
    for d in drafts:
        company = f"{d['cfg']['brand']}（{d['cfg']['company']}）"
        for a in d["apps"]:
            row = {
                "id": f"app:{a['id']}", "name": a["name"], "company": company,
                "type": a["type"], "compare": "compare" in a,
            }
            incomplete = a["blurb"] is None or (
                "compare" in a and None in (a["compare"]["best_for"], a["compare"]["highlight"])
            )
            if not a["_old"] or incomplete:
                new_items.append(row)
            else:
                news = _related_news(a["name"], briefs)
                if news:
                    current = {"blurb": a["blurb"]}
                    if "compare" in a:
                        current.update(a["compare"])
                    maybe_updated.append({**row, "current": current, "news": news})

    if not new_items and not maybe_updated:
        log.info("各家 AI 沒有要重寫的文字，不呼叫 Gemini")
        return {}

    wanted = {r["id"]: r for r in new_items + maybe_updated}
    prompt = _fill(_prompt(), {
        "new_items": json.dumps(new_items, ensure_ascii=False, indent=1),
        "maybe_updated": json.dumps(maybe_updated, ensure_ascii=False, indent=1),
    })
    try:
        reply = gemini.generate_json(prompt, schema=RESPONSE_SCHEMA, temperature=0.3)
    except gemini.GeminiError as e:
        log.warning("各家 AI 的文字沒寫成，沿用上一次的內容：%s", e)
        return {}

    generated: list[dict] = []
    seen: set[str] = set()
    rows = reply.get("items") if isinstance(reply, dict) else None
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        key = row.get("id")
        if key not in wanted or key in seen:
            continue
        item = {"id": key, "name": wanted[key]["name"], "blurb": _text(row.get("blurb"))}
        if item["blurb"] is None:
            log.warning("跳過沒有完整 blurb 的回覆：%s", key)
            continue
        if wanted[key].get("compare"):
            item["best_for"] = _text(row.get("best_for"))
            item["highlight"] = _text(row.get("highlight"))
            if item["best_for"] is None or item["highlight"] is None:
                log.warning("跳過缺少比較文字的回覆：%s", key)
                continue
        seen.add(key)
        generated.append(item)
    if not generated:
        return {}

    # 有更新的產品附上原本的文字和新聞，審查才對照得到根據，不會把新聞寫的新功能當成亂寫
    sources = {
        r["id"]: json.dumps({"current": r["current"], "news": r["news"]}, ensure_ascii=False) for r in maybe_updated
    }
    try:
        result = review.review_items(
            generated, kind="各家 AI", sources=sources, guidance=_REVIEW_GUIDANCE, check_links=False,
        )
    except gemini.GeminiError as e:
        log.warning("各家 AI 的內容審查失敗，新文字這週先不用：%s", e)
        return {}
    for dropped in result.dropped:
        log.warning("略過未通過內容審查的 %s：%s", dropped["id"], "；".join(dropped.get("reasons") or []))
    return {item["id"]: item for item in result.items}


def _related_news(name: str, briefs: list[dict]) -> list[dict]:
    """每日精選裡標題、亮點句或摘要提到這個名稱的條目（只取標題和亮點句給 AI 判斷）。"""
    either = "|".join(re.escape(n) for n in name_variants(name))
    pattern = re.compile(rf"(?<![A-Za-z0-9])(?:{either})(?![A-Za-z0-9])", re.I)
    found = []
    for item in briefs:
        texts = []
        for field in ("title", "teaser", "summary"):
            value = item.get(field)
            if isinstance(value, dict):
                texts.extend(v for v in value.values() if isinstance(v, str))
        if any(pattern.search(t) for t in texts):
            found.append({"title": item.get("title"), "teaser": item.get("teaser")})
            if len(found) >= MAX_NEWS_PER_ITEM:
                break
    return found


def _valid_company(c) -> bool:
    return (isinstance(c, dict) and isinstance(c.get("id"), str) and _ID_RE.match(c["id"])
            and isinstance(c.get("brand"), str) and isinstance(c.get("company"), str))


def _valid_app(a) -> bool:
    return (isinstance(a, dict) and isinstance(a.get("id"), str) and _ID_RE.match(a["id"])
            and isinstance(a.get("name"), str) and a["name"].strip()
            and isinstance(a.get("type"), str) and isinstance(a.get("pricing"), str)
            and isinstance(a.get("platforms"), list) and a["platforms"])


def _valid_url(value) -> bool:
    """官網連結只收 https 網址；不合格就不放，網站不顯示官網按鈕。"""
    return isinstance(value, str) and re.fullmatch(r"https://[^\s/]+(/\S*)?", value) is not None


# 介紹文字會一直沿用，已經上線的錯字要在這裡改掉
_TYPOS = {"代辦事項": "待辦事項", "日常代辦事情": "日常待辦事項"}


def _text(value) -> dict[str, str] | None:
    if not isinstance(value, dict):
        return None
    zh, en = value.get("zh"), value.get("en")
    if not (isinstance(zh, str) and zh.strip() and isinstance(en, str) and en.strip()):
        return None
    for wrong, right in _TYPOS.items():
        zh = zh.replace(wrong, right)
    return {"zh": zh.strip(), "en": en.strip()}


def _prompt() -> str:
    """prompts/tools.md 的「## 撰寫」段落。"""
    text = PROMPT_PATH.read_text(encoding="utf-8")
    match = re.search(r"^## 撰寫\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not match:
        raise RuntimeError(f"{PROMPT_PATH} 沒有「## 撰寫」段落")
    return match.group(1).strip()


_PLACEHOLDER = re.compile(r"\{(new_items|maybe_updated)\}")


def _fill(template: str, values: dict[str, str]) -> str:
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate AI Makers JSON from config/tools.yaml and the rankings.")
    p.add_argument("--tools", default=str(DEFAULT_TOOLS), help="各家 AI 清單 YAML 路徑")
    p.add_argument("--ranking", help="這週的模型排行 JSON（讀不到時模型沿用上一次）")
    p.add_argument("--prev", help="上一次的各家 AI JSON（不存在時改讀起始內容）")
    p.add_argument("--seed", default=str(DEFAULT_SEED), help="起始內容 JSON 路徑")
    p.add_argument("--brief-dir", help="每日精選資料夾（讀過去 7 天的 YYYY-MM-DD.json）")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用")
    p.add_argument("-o", "--output", help="輸出 JSON 檔；省略時印到 stdout")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else dt.datetime.now(dt.timezone.utc)
    ranking = _read_json(args.ranking)
    if args.ranking and not isinstance(ranking, dict):
        log.warning("讀不到模型排行 %s，模型沿用上一次", args.ranking)
        ranking = None
    result = make_tools(
        load_tool_list(pathlib.Path(args.tools)),
        ranking=ranking,
        prev=pathlib.Path(args.prev) if args.prev else None,
        seed_path=pathlib.Path(args.seed),
        briefs=load_recent_briefs(args.brief_dir, now),
        now=now,
    )
    if result is None:
        log.warning("沒有產生各家 AI")
        return 1
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.output:
        out = pathlib.Path(args.output)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
