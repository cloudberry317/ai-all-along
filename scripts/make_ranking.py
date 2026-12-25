"""從 Arena (LMArena) 資料集產生每週的模型排行（ADR 0005）。

用法：
    python scripts/make_ranking.py [--prev data/ranking/latest.json] [--now 2026-12-13T23:30:00Z] [-o ranking.json]

做的事：
- 從 Hugging Face `lmarena-ai/leaderboard-dataset`（split="latest"）讀取 5 個子集：
  chat (`text_style_control`)、agents (`agent`)、coding (`webdev`；顯示名稱為「做網頁 / Web Apps」)、
  images (`text_to_image`)、video (`text_to_video`)。
- 只取 `overall` 總榜類別（沒有 `category` 欄位或只有單一總榜類別時直接取該總榜），檢查必要欄位。
- **同一個模型只留一筆**：Arena 把同一個模型的不同思考程度分開排（Max、High…），這裡只留思考程度最高的，
  一樣高時留名次最好的；沒標思考程度的當作介於 low 和 medium。先合併再取前 10 名，名次照留下的模型重新排（1、2、3…）。
- 與上一週排行依同張排行與同一個模型比對名次，填入 `previous_rank`（新上榜為 `null`）；
  上週的檔案也先照同樣的方法合併，換了思考程度不算新上榜。
  Arena 有時會改名稱的寫法（例如 `gemini-omni-flash` → `Gemini Omni Flash`），比對時不分大小寫、空格和連字號。
- 收集所有上榜不重複的 `raw_name`，用一次 Gemini 呼叫整理成好懂的顯示名稱 `name`
  （模式或思考程度放括號、保留英文原樣不翻譯），再經 `lib.review.review_items` 做內容審查。
- 週次用台灣時間（UTC+8）的 ISO 週（`YYYY-Www`），`generated_at` 用 UTC ISO 8601。
- 任何子集為空、缺少必要欄位或格式異常時拋出 RankingError，讓呼叫端保留上週資料不覆寫。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import math
import pathlib
import re
import sys
from collections.abc import Callable, Iterable, Mapping
from typing import Any

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import gemini, review  # noqa: E402

log = logging.getLogger("make_ranking")

TW = dt.timezone(dt.timedelta(hours=8))
DATASET_NAME = "lmarena-ai/leaderboard-dataset"
DATASET_SPLIT = "latest"
MAX_MODELS = 10

SOURCE = {
    "name": "Arena (lmarena.ai)",
    "url": "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
    "license": "CC BY 4.0",
}

# 5 張排行的固定顯示順序與對應 Arena 子集（GLOSSARY.md、ADR 0005）
# coding 的 id 沿用舊名不改，但網站與資料的顯示名稱固定為「做網頁 / Web Apps」。
BOARDS = [
    {"id": "chat", "name": {"zh": "聊天", "en": "Chat"}, "subset": "text_style_control"},
    {"id": "agents", "name": {"zh": "AI 代理", "en": "Agents"}, "subset": "agent"},
    {"id": "coding", "name": {"zh": "做網頁", "en": "Web Apps"}, "subset": "webdev"},
    {"id": "images", "name": {"zh": "畫圖", "en": "Images"}, "subset": "text_to_image"},
    {"id": "video", "name": {"zh": "影片", "en": "Video"}, "subset": "text_to_video"},
]

# 分數欄位：大部分子集是 Elo 的 rating（取整數）；agent 子集沒有 rating，
# 改用 score（Arena Agent 的 IPS 分數，不是 Elo，保留兩位小數）。
SCORE_FIELDS = {"agent": ("score", 2)}
DEFAULT_SCORE_FIELD = ("rating", 0)

REQUIRED_FIELDS = (
    "rank",
    "model_name",
    "organization",
    "rating",
    "leaderboard_publish_date",
)

NAME_SCHEMA = {
    "type": "object",
    "properties": {
        "models": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "raw_name": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["raw_name", "name"],
            },
        }
    },
    "required": ["models"],
}

NAME_PROMPT_TEMPLATE = """你是「AI All Along」網站的編輯。請把下面 Arena 排行榜的原始模型代號（`raw_name`）整理成一般人好懂的顯示名稱（`name`）。

規則：
1. 保留英文原樣，不要翻譯成中文，也不要加上原本沒有的文字、形容詞或版本號。
2. 品牌與系列名用常見、好讀的寫法（例如 `claude-opus-5-5-thinking` -> `Claude Opus 5.5 (thinking)`、`gpt-6` -> `GPT-6`、`gemini-4-neon` -> `Gemini 4 Neon`、`flux-3-pro` -> `FLUX.3 Pro`）。
3. 模式、思考程度或變體（如 `thinking`、`high`、`low`、`fast`）放進括號裡，例如 `(thinking)`。
4. `raw_name` 必須原封不動照抄，`name` 不可空白。

模型清單（JSON）：
{models}
"""

REVIEW_GUIDANCE = (
    "整理後的模型顯示名稱（name）必須忠於原始 raw_name（不可改換成別的模型、不可亂加沒有的版本號或宣傳詞）；"
    "版本數字寫清楚、模式或思考程度放進括號（例如 claude-opus-5-5-thinking -> Claude Opus 5.5 (thinking)）；"
    "保留英文原樣不翻譯成中文；不可空白。"
)


# Gemini 漏回的整理名稱超過這個比例時，整份排行失敗（保留上週）
MAX_MISSING_NAME_RATIO = 0.5


class RankingError(ValueError):
    """Arena 資料集缺失、欄位異常或格式錯誤。"""


def tw_week(now: dt.datetime) -> str:
    """依台灣時間（UTC+8）回傳 ISO 週格式 YYYY-Www。"""
    iso_year, iso_week, _ = now.astimezone(TW).isocalendar()
    return f"{iso_year}-W{iso_week:02d}"


def load_arena_subset(subset: str) -> list[dict]:
    """從 Hugging Face 延遲匯入並讀取 Arena 排行子集（split='latest'）。"""
    from datasets import load_dataset

    ds = load_dataset(DATASET_NAME, subset, split=DATASET_SPLIT)
    return [dict(row) for row in ds]


def _select_overall_rows(rows: list[Mapping[str, Any]], subset: str) -> list[Mapping[str, Any]]:
    """依 ADR 0005 取總榜資料列：
    - 優先取 `category == "overall"`。
    - 若該子集沒有 `category` 欄位（或值皆為空），代表整張子集就是總榜，安全取全部資料列。
    - 若有 `category` 欄位卻沒有 `"overall"`，僅在全子集只有單一類別時視為總榜；若有多個非 `overall` 類別則拋錯，避免誤取細項。
    """
    categories = [
        str(r["category"]).strip()
        for r in rows
        if r.get("category") is not None and str(r.get("category")).strip()
    ]
    if not categories:
        return rows

    overall = [
        r for r in rows
        if r.get("category") is not None and str(r["category"]).strip().lower() == "overall"
    ]
    if overall:
        return overall

    distinct = set(categories)
    if len(distinct) == 1:
        log.info("子集 %s 沒有 overall 類別，採用唯一總榜類別 %r", subset, next(iter(distinct)))
        return rows

    raise RankingError(f"子集 {subset} 找不到 overall 類別（現有類別：{sorted(distinct)}）")


def _parse_rank(value: Any, subset: str) -> int:
    if isinstance(value, bool):
        raise RankingError(f"子集 {subset} 的 rank 格式異常：{value!r}")
    if isinstance(value, int):
        rank = value
    elif isinstance(value, float) and math.isfinite(value) and value.is_integer():
        rank = int(value)
    else:
        raise RankingError(f"子集 {subset} 的 rank 不是有效整數：{value!r}")
    if rank < 1:
        raise RankingError(f"子集 {subset} 的 rank 必須 >= 1：{rank}")
    return rank


def _parse_rating(value: Any, subset: str) -> int | float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise RankingError(f"子集 {subset} 的 rating 不是有效數字：{value!r}")
    return value


def _round_score(value: int | float, digits: int) -> int | float:
    return int(round(value)) if digits == 0 else round(float(value), digits)


def _parse_publish_date(value: Any, subset: str) -> str:
    if isinstance(value, dt.datetime):
        return value.date().isoformat()
    if isinstance(value, dt.date):
        return value.isoformat()
    if isinstance(value, str):
        raw = value.strip()
        if re.match(r"^\d{4}-\d{2}-\d{2}$", raw):
            try:
                dt.date.fromisoformat(raw)
                return raw
            except ValueError:
                pass
        m = re.match(r"^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}:\d{2}", raw)
        if m:
            try:
                dt.date.fromisoformat(m.group(1))
                return m.group(1)
            except ValueError:
                pass
    raise RankingError(f"子集 {subset} 的 leaderboard_publish_date 格式異常：{value!r}")


def _parse_row(row: Mapping[str, Any], subset: str) -> dict[str, Any]:
    if not isinstance(row, Mapping):
        raise RankingError(f"子集 {subset} 的資料列格式異常")
    score_field, digits = SCORE_FIELDS.get(subset, DEFAULT_SCORE_FIELD)
    required = tuple(score_field if f == "rating" else f for f in REQUIRED_FIELDS)
    for field in required:
        if field not in row or row[field] is None:
            raise RankingError(f"子集 {subset} 缺少必要欄位 {field}")

    raw_name = row["model_name"]
    if not isinstance(raw_name, str) or not raw_name.strip():
        raise RankingError(f"子集 {subset} 的 model_name 格式異常：{raw_name!r}")

    org = row["organization"]
    if not isinstance(org, str):
        raise RankingError(f"子集 {subset} 的 organization 格式異常：{org!r}")

    return {
        "rank": _parse_rank(row["rank"], subset),
        "raw_name": raw_name.strip(),
        "organization": org.strip(),
        "rating": _round_score(_parse_rating(row[score_field], subset), digits),
        "published": _parse_publish_date(row["leaderboard_publish_date"], subset),
    }


def _process_board(board: dict, raw_rows: Iterable[Mapping[str, Any]]) -> tuple[str, list[dict]]:
    subset = board["subset"]
    rows = list(raw_rows)
    if not rows:
        raise RankingError(f"子集 {subset} 沒有資料")

    overall = _select_overall_rows(rows, subset)
    if not overall:
        raise RankingError(f"子集 {subset} 沒有 overall 類別資料")

    parsed = [_parse_row(row, subset) for row in overall]
    published = max(r["published"] for r in parsed)
    parsed.sort(key=lambda r: (r["rank"], -r["rating"], r["raw_name"]))
    top = one_per_model(parsed)[:MAX_MODELS]
    return published, top


# 思考程度由低到高。只寫 thinking、沒寫等級的算 THINKING；完全沒標的算 UNLABELLED；關掉思考的算 OFF。
_LEVELS = {"minimal": 1.0, "low": 2.0, "medium": 3.0, "high": 5.0, "xhigh": 6.0, "max": 7.0}
OFF, UNLABELLED, THINKING = 0.0, 2.5, 4.0
_OFF_RE = re.compile(r"(?:^|-)(?:(?:non|no)-(?:thinking|reasoning)|(?:thinking|reasoning)-off|none)(?:-|$)")
_EFFORT_WORDS = {*_LEVELS, "thinking", "reasoning", "effort", "mode", "non", "no", "none", "off"}
_BUDGET_RE = re.compile(r"\d+k")  # thinking-32k 這種思考額度
_PAREN_RE = re.compile(r"[(（]([^()（）]*)[)）]")
_RESOLUTION_OR_DATE_RE = re.compile(r"\d{3,4}p|[248]k|\d{8}|\d{4}-\d{2}-\d{2}")
# 沒有括號的舊寫法，例如 claude-opus-5-5-thinking、gpt-6-high。單獨的 -max 可能是型號的一部分
# （qwen-4-max），不算；-medium 前面要有數字才算（mistral-medium 是型號）。
_SUFFIX_RE = re.compile(
    r"-((?:non|no)-(?:thinking|reasoning)"
    r"|(?:thinking|reasoning)(?:-(?:max|xhigh|high|medium|low|minimal|off|\d+k))?"
    r"|xhigh|high|medium|low|minimal)$"
)


def _norm(text: str) -> str:
    """大小寫、空格、底線、點、連字號的差別不算不同（5.5 和 5-5 一樣）。"""
    return re.sub(r"[^\w]+|_+", "-", text.casefold()).strip("-").replace("x-high", "xhigh")


def _effort(label: str) -> float | None:
    """整理過的標籤是哪個思考程度；不是在講思考程度就回傳 None。"""
    words = label.split("-")
    if not all(w in _EFFORT_WORDS or _BUDGET_RE.fullmatch(w) for w in words):
        return None
    if _OFF_RE.search(label):
        return OFF
    levels = [_LEVELS[w] for w in words if w in _LEVELS]
    if levels:  # 有寫等級就只看等級：(thinking, low) 是 low
        return max(levels)
    return THINKING if "thinking" in words or "reasoning" in words else None


def split_effort(raw_name: str) -> tuple[str, float]:
    """把 Arena 的名稱拆成（同一個模型的比對用名稱, 思考程度）。

    括號裡是思考程度、解析度或日期的，算同一個模型；其他括號內容（例如 Preview）留在名稱裡，算不同模型。
    """
    found: list[float] = []

    def bracket(match: re.Match) -> str:
        label = _norm(match[1])
        effort = _effort(label)
        if effort is not None:
            found.append(effort)
        elif not _RESOLUTION_OR_DATE_RE.fullmatch(label):
            return f" {match[1]} "
        return " "

    key = _norm(_PAREN_RE.sub(bracket, raw_name))
    match = _SUFFIX_RE.search(key)
    if match and not (match[1] == "medium" and not re.search(r"\d", key[:match.start()])):
        found.append(_effort(match[1]))
        key = key[:match.start()]
    return key, max(found, default=UNLABELLED)


def one_per_model(rows: list[dict]) -> list[dict]:
    """同一個模型只留思考程度最高的一筆（一樣高時留名次最好的），名次重新排。

    rows 要已照名次排好。原本同名次的，重新排之後也同名次。
    """
    best: dict[str, tuple[float, int]] = {}
    for index, row in enumerate(rows):
        key, effort = split_effort(row["raw_name"])
        if key not in best or effort > best[key][0]:
            best[key] = (effort, index)
    kept = [rows[i] for i in sorted(index for _, index in best.values())]
    ranks = [r["rank"] for r in kept]
    return [{**r, "rank": ranks.index(r["rank"]) + 1} for r in kept]


def _prev_rank_map(prev_ranking: dict | None) -> dict[str, dict[str, int]]:
    out: dict[str, dict[str, int]] = {}
    if not isinstance(prev_ranking, dict):
        return out
    for board in prev_ranking.get("boards") or []:
        if not isinstance(board, dict):
            continue
        board_id = board.get("id")
        if not isinstance(board_id, str):
            continue
        rows: list[dict] = []
        for m in board.get("models") or []:
            if not isinstance(m, dict):
                continue
            raw = m.get("raw_name")
            rank = m.get("rank")
            if (
                isinstance(raw, str)
                and raw
                and isinstance(rank, int)
                and not isinstance(rank, bool)
                and rank >= 1
            ):
                rows.append({"raw_name": raw, "rank": rank})
        rows.sort(key=lambda r: r["rank"])
        out[board_id] = {split_effort(r["raw_name"])[0]: r["rank"] for r in one_per_model(rows)}
    return out


def _format_model_names(
    unique_raw_names: list[str],
    org_by_raw: dict[str, str],
) -> dict[str, str]:
    """用一次 Gemini 呼叫把所有不重複的 raw_name 整理成好懂的顯示名稱。"""
    payload = [
        {"raw_name": raw, "organization": org_by_raw.get(raw, "")}
        for raw in unique_raw_names
    ]
    prompt = NAME_PROMPT_TEMPLATE.format(
        models=json.dumps(payload, ensure_ascii=False, indent=1)
    )
    reply = gemini.generate_json(prompt, schema=NAME_SCHEMA, temperature=0.2)
    rows = reply.get("models") if isinstance(reply, dict) else None
    if not isinstance(rows, list):
        raise gemini.GeminiError("模型名稱整理的回覆沒有 models")

    cleaned: dict[str, str] = {}
    allowed = set(unique_raw_names)
    for row in rows:
        if not isinstance(row, dict):
            continue
        raw = row.get("raw_name")
        name = row.get("name")
        if raw in allowed and isinstance(name, str) and name.strip():
            cleaned[raw] = name.strip()

    missing = [raw for raw in unique_raw_names if raw not in cleaned]
    if unique_raw_names and len(missing) > len(unique_raw_names) * MAX_MISSING_NAME_RATIO:
        # 漏太多就整份失敗、保留上週，免得網站顯示一堆原始代號
        raise gemini.GeminiError(
            f"Gemini 漏回 {len(missing)}/{len(unique_raw_names)} 個模型名稱，這週不更新排行"
        )
    for raw in missing:
        log.warning("Gemini 未回傳 %s 的整理名稱，暫用原名", raw)
        cleaned[raw] = raw
    return cleaned


def _review_model_names(
    formatted: dict[str, str],
    org_by_raw: dict[str, str],
) -> dict[str, str]:
    """用 lib.review.review_items 審查整理後的模型顯示名稱；單筆被拿掉時退回 raw_name。"""
    review_inputs = [
        {"id": raw, "raw_name": raw, "name": name}
        for raw, name in formatted.items()
    ]
    sources = {
        raw: f"Arena model_name: {raw} (organization: {org_by_raw.get(raw, '')})"
        for raw in formatted
    }
    res = review.review_items(
        review_inputs,
        kind="模型排行",
        sources=sources,
        guidance=REVIEW_GUIDANCE,
        check_links=False,
        text_fields=("name",),
    )

    final: dict[str, str] = {item["id"]: item["name"] for item in res.items}
    for dropped in res.dropped:
        raw = dropped["id"]
        log.warning("模型名稱 %s 內容審查未通過，退回原始名稱", raw)
        final[raw] = raw
    return final


def make_ranking(
    subsets: Mapping[str, Iterable[Mapping[str, Any]]] | None = None,
    *,
    loader: Callable[[str], Iterable[Mapping[str, Any]]] | None = None,
    prev_ranking: dict | None = None,
    now: dt.datetime | None = None,
) -> dict:
    """從 Arena 各子集產生符合 schemas/ranking.schema.json 的每週模型排行。

    QuotaExhaustedError、GeminiError 與 RankingError 直接往外丟，
    讓呼叫端保留上一週的資料，不產生錯誤內容。
    """
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)

    active_loader = loader or (load_arena_subset if subsets is None else None)
    prev_ranks = _prev_rank_map(prev_ranking)

    board_entries: list[tuple[dict, str, list[dict]]] = []
    unique_raw_names: list[str] = []
    seen_raw: set[str] = set()
    org_by_raw: dict[str, str] = {}

    for board in BOARDS:
        subset = board["subset"]
        if subsets is not None and subset in subsets:
            raw_rows = subsets[subset]
        elif active_loader is not None:
            raw_rows = active_loader(subset)
        else:
            raise RankingError(f"缺少子集資料：{subset}")

        published, top_models = _process_board(board, raw_rows)
        board_entries.append((board, published, top_models))
        for m in top_models:
            raw = m["raw_name"]
            if raw not in seen_raw:
                seen_raw.add(raw)
                unique_raw_names.append(raw)
                org_by_raw[raw] = m["organization"]

    formatted = _format_model_names(unique_raw_names, org_by_raw)
    reviewed_names = _review_model_names(formatted, org_by_raw)

    boards_out = []
    for board, published, top_models in board_entries:
        board_id = board["id"]
        board_prev = prev_ranks.get(board_id, {})
        models_out = []
        for m in top_models:
            raw = m["raw_name"]
            models_out.append({
                "rank": m["rank"],
                "name": reviewed_names[raw],
                "raw_name": raw,
                "organization": m["organization"],
                "rating": m["rating"],
                "previous_rank": board_prev.get(split_effort(raw)[0]),
            })
        boards_out.append({
            "id": board_id,
            "name": dict(board["name"]),
            "published": published,
            "models": models_out,
        })

    week = tw_week(now)
    generated_at = now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    log.info("模型排行 %s：%d 張榜單、%d 個不重複模型", week, len(boards_out), len(unique_raw_names))
    return {
        "week": week,
        "generated_at": generated_at,
        "source": dict(SOURCE),
        "boards": boards_out,
    }


def load_dir_loader(input_dir: pathlib.Path) -> Callable[[str], list[dict]]:
    def _load(subset: str) -> list[dict]:
        path = input_dir / f"{subset}.json"
        if not path.exists():
            raise RankingError(f"找不到子集檔案：{path}")
        return json.loads(path.read_text(encoding="utf-8"))

    return _load


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate weekly AI model rankings from Arena dataset.")
    p.add_argument("--prev", help="上一週排行 JSON 檔路徑（用來比對 previous_rank）")
    p.add_argument("--input-dir", help="離線測試用：從本機目錄讀取各子集 <subset>.json")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；沒寫時區時當成 UTC；預設是目前時間")
    p.add_argument("-o", "--output", help="輸出 JSON 檔；省略時印到 stdout")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else None
    prev_ranking = None
    if args.prev:
        prev_path = pathlib.Path(args.prev)
        if prev_path.exists():
            prev_ranking = json.loads(prev_path.read_text(encoding="utf-8"))
        else:
            log.warning("找不到上週排行檔 %s，視為首次產生", prev_path)

    loader = load_dir_loader(pathlib.Path(args.input_dir)) if args.input_dir else None
    data = make_ranking(loader=loader, prev_ranking=prev_ranking, now=now)
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        out_path = pathlib.Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding="utf-8")
    else:
        print(text, end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
