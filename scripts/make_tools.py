"""產生每週更新的各家 AI（data/tools/latest.json）。

用法：
    python scripts/make_tools.py [--tools config/tools.yaml] [--ranking data/ranking/latest.json]
        [--prev data/tools/latest.json] [-o tools.json]

做的事：
- 讀取各家 AI 清單（config/tools.yaml）和這週的模型排行（make_ranking.py 的輸出）。
- **產品文字**（介紹、比較）一律讀 `data/seed/tools/latest.json`：由 Claude 寫、擁有者同意後才進 `main`，
  這裡不呼叫 AI、不改寫。清單上有但還沒有介紹文字的產品先不放。
- 讀取上一次的各家 AI 檔（--prev），用來判斷哪些產品是新的；第一次執行時沒有這個檔，都不算新。
- **模型**：從 5 張排行的完整名單依 `arena_org` 挑，每個系列（Claude Opus、GPT Sol…）只把最新版當現行模型，
  緊接的上一版標 `previous`（網站放在「前一代」）。只挑名次夠前面的系列（LISTED_RANKS），太舊的不列。
  名稱看不出來的例外寫在 config/model-series.yaml。同一模型的不同思考模式只算一個。
  讀不到排行時，模型沿用上一次的內容。
- **模型介紹**由程式依它上榜的排行寫（擅長聊天、畫圖…），不交給 AI：排行資料只有名稱和名次，
  AI 沒有別的根據，只會照名字亂猜（例如把 Fable 寫成「擅長說故事」）。
- **產品**：type、pricing、platforms、url、compare 從清單照抄；上一次沒有的產品標 is_new。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import pathlib
import re
import sys

import yaml

log = logging.getLogger("make_tools")

ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_TOOLS = ROOT / "config" / "tools.yaml"
DEFAULT_SERIES = ROOT / "config" / "model-series.yaml"
DEFAULT_SEED = ROOT / "data" / "seed" / "tools" / "latest.json"

BOARD_ORDER = ["chat", "agents", "coding", "images", "video"]
MAIN_BOARD = "agents"
MAX_MODELS = 30
# 一個系列在任一張排行進到這個名次，才列在公司與產品；AI 代理排行只收較新的模型，所以整張都算。
LISTED_RANKS = {"agents": 1000, "coding": 60, "chat": 20, "images": 20, "video": 15}
KINDS = {"chat": "language", "agents": "language", "coding": "language", "images": "image", "video": "video"}

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
_PAREN_RE = re.compile(r"\s*[(（][^()（）]*[)）]")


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


def load_texts(seed_path: pathlib.Path | str = DEFAULT_SEED) -> dict[str, dict]:
    """擁有者同意過的產品文字：{產品 id: {"blurb": …, "compare": …}}。"""
    texts = {a["id"]: a for a in _apps(_read_json(seed_path)) if a.get("id")}
    if not texts:  # 寧可這一步失敗、保留上次的內容，也不要發布沒有產品的頁面
        raise ValueError(f"讀不到產品文字：{seed_path}")
    return texts


def _apps(data) -> list[dict]:
    companies = data.get("companies") if isinstance(data, dict) else None
    return [a for c in companies or [] if isinstance(c, dict) for a in c.get("apps") or [] if isinstance(a, dict)]


# ---------- 模型 ----------

def base_name(name: str) -> str:
    """去掉括號裡的模式或思考程度，以及結尾的日期：「Claude Opus 5.5 (thinking)」→「Claude Opus 5.5」。"""
    return re.sub(r"-\d{8}$", "", re.sub(r"\s+", " ", _PAREN_RE.sub("", name)).strip())


# 版本當小數比：Grok 4.20 就是 4.2。哪天出現 5.10 這種第十版，寫進 config/model-series.yaml 的 names。
_VERSION_RE = re.compile(r"(?<![\w.])v?(\d+(?:\.\d+)?)(?![\w.])", re.I)

_PREVIEW_RE = re.compile(r"\b(?:preview|beta)\b", re.I)


def split_version(name: str, names: dict | None = None) -> tuple[str, float | None]:
    """把模型名稱拆成（系列, 版本）：「GPT-6.2 Sol」→（gpt sol, 6.2）；沒有版本號時版本是 None。"""
    fixed = (names or {}).get(name)
    if fixed:
        return fixed["series"].lower(), float(fixed["version"])
    text = name.replace("-", " ")
    match = _VERSION_RE.search(text)
    if match:
        text = text[:match.start()] + text[match.end():]
    series = _PREVIEW_RE.sub("", text.lower())
    return " ".join(series.split()), float(match[1]) if match else None


def load_series(path: pathlib.Path = DEFAULT_SERIES) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "model"


def pick_models(ranking: dict | None, arena_org: list[str], series: dict | None = None) -> list[dict]:
    """從排行的完整名單挑這家公司的模型：[{id, name, kind, ranks, previous?}]。

    現行模型在前，前一代在後；各自先排上了主要排行（AI 代理）的，依名次，再排其他排行的最好名次
    （2026-12-25 擁有者決定）。
    """
    orgs = {o.strip().lower() for o in arena_org or [] if isinstance(o, str)}
    if not orgs or not isinstance(ranking, dict):
        return []
    series = series or {}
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
            # 名稱寫法不同但 id 相同的算同一個模型
            entry = merged.setdefault(slug(display), {"name": display, "kind": KINDS[board_id], "best": {}})
            if rank < entry["best"].get(board_id, rank + 1):
                entry["best"][board_id] = rank

    groups: dict[tuple[str, str], list[dict]] = {}  # （種類, 系列）→ 新到舊
    newest_major: dict[tuple[str, str], int] = {}  # （種類, 名稱第一個字）→ 最新的大版本
    for model_id, entry in merged.items():
        name, version = split_version(entry["name"], series.get("names"))
        family = (entry["kind"], name.split(" ")[0])
        newest_major[family] = max(newest_major.get(family, 0), int(version or 0))
        groups.setdefault((entry["kind"], name), []).append({
            "id": model_id, "name": entry["name"], "kind": entry["kind"], "version": version, "family": family,
            "ranks": [{"board": b, "rank": entry["best"][b]} for b in BOARD_ORDER if b in entry["best"]],
        })

    def listed(m: dict) -> bool:
        return any(r["rank"] <= LISTED_RANKS[r["board"]] for r in m["ranks"])

    current, previous = [], []
    for models in groups.values():
        # 同一版有正式版和預覽版時只留正式版
        models.sort(key=lambda m: (m["version"] or 0, not _PREVIEW_RE.search(m["name"])), reverse=True)
        newest = models[0]
        older = [m for m in models if m["version"] != newest["version"]][:1]
        if newest["version"] is not None and newest_major[newest["family"]] - int(newest["version"]) >= 2:
            continue  # 整個系列落後兩個大版本以上，太舊了
        if newest["name"] in (series.get("replaced") or []):
            previous += [newest] if listed(newest) else []
        elif any(listed(m) for m in [newest, *older]):
            current.append(newest)
            previous += [m for m in older if listed(m)]

    def sort_key(m: dict) -> tuple:
        main = next((r["rank"] for r in m["ranks"] if r["board"] == MAIN_BOARD), None)
        best = main if main is not None else min(r["rank"] for r in m["ranks"])
        return (main is None, best, -len(m["ranks"]), m["name"].lower())

    picked = [(m, {}) for m in sorted(current, key=sort_key)]
    picked += [(m, {"previous": True}) for m in sorted(previous, key=sort_key)]
    return [{k: m[k] for k in ("id", "name", "kind", "ranks")} | mark for m, mark in picked][:MAX_MODELS]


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

    before = prev if isinstance(prev, dict) else _read_json(prev)
    before = before if isinstance(before, dict) else None  # None：第一次執行，沒有「新」產品
    base_by_id = {c.get("id"): c for c in (before or {}).get("companies") or [] if isinstance(c, dict)}
    known = {a.get("id") for a in _apps(before)}
    texts = load_texts(seed_path)
    series = load_series()

    out_companies = []
    for cfg in companies_cfg:
        if ranking is None:
            old_models = (base_by_id.get(cfg["id"]) or {}).get("models") or []
            picked = [m for m in old_models if isinstance(m, dict) and m.get("ranks")]
        else:
            picked = pick_models(ranking, cfg.get("arena_org") or [], series)
        models = [{**m, "blurb": model_blurb(cfg["company"], m["ranks"])} for m in picked]

        apps = []
        for a in cfg.get("apps") or []:
            if not _valid_app(a):
                continue
            text = texts.get(a["id"]) or {}
            blurb = _text(text.get("blurb"))
            if blurb is None:
                log.warning("產品 %s 還沒有介紹文字（data/seed/tools/latest.json），先不放", a["id"])
                continue
            app = {
                "id": a["id"],
                "name": a["name"],
                "blurb": blurb,
                "is_new": before is not None and a["id"] not in known,
                "type": a["type"],
                "pricing": a["pricing"],
                "platforms": list(a["platforms"]),
            }
            if _valid_url(a.get("url")):
                app["url"] = a["url"]
            if a.get("compare") is True:
                compare = text.get("compare") or {}
                best_for, highlight = _text(compare.get("best_for")), _text(compare.get("highlight"))
                if best_for and highlight:
                    app["compare"] = {"best_for": best_for, "highlight": highlight}
                else:
                    log.warning("產品 %s 還沒有比較文字，先不放進同類比較", a["id"])
            apps.append(app)
        out_companies.append({
            "id": cfg["id"],
            "brand": cfg["brand"],
            "company": cfg["company"],
            "models": models,
            "apps": apps,
        })

    return {
        "generated_at": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "companies": out_companies,
    }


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


def _text(value) -> dict[str, str] | None:
    if not isinstance(value, dict):
        return None
    zh, en = value.get("zh"), value.get("en")
    if not (isinstance(zh, str) and zh.strip() and isinstance(en, str) and en.strip()):
        return None
    return {"zh": zh.strip(), "en": en.strip()}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate AI Makers JSON from config/tools.yaml and the rankings.")
    p.add_argument("--tools", default=str(DEFAULT_TOOLS), help="各家 AI 清單 YAML 路徑")
    p.add_argument("--ranking", help="模型排行 JSON，要用完整名單才挑得到前 10 名以外的模型（讀不到時模型沿用上一次）")
    p.add_argument("--prev", help="上一次的各家 AI JSON（判斷哪些產品是新的；讀不到排行時沿用裡面的模型）")
    p.add_argument("--seed", default=str(DEFAULT_SEED), help="產品文字 JSON 路徑")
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
