"""產生每週更新的 AI 術語（data/terms/latest.json）。

用法：
    python scripts/make_terms.py [--terms config/terms.yaml] [--prev data/terms/latest.json] [-o terms.json]

做的事：
- 讀取術語清單（config/terms.yaml）。
- 讀取上一次的術語檔（--prev）；若檔案不存在（第一次執行），改讀起始內容（data/seed/terms/latest.json）。
- 照術語清單保留有效項目：
  - 基準裡已有完整雙語 what / who / example 的名詞：沿用既有解釋，照清單寫入 name，設 is_new: false。
  - 還沒有解釋的新名詞：用一次 Gemini 呼叫（prompts/terms.md）寫中英白話解釋，設 is_new: true，
    name 嚴格沿用清單上的「英文（中文）」。沒有新名詞時不呼叫 Gemini。
- 只把新產生的條目送進內容審查（lib.review.review_items，kind="AI 術語"，check_links=False）。
  通過或重寫後通過的保留；仍不通過的略過並記錄警告。
- 排序（is_new: true 在前，其餘依 name 英文字母不分大小寫排序）；若最終為空則回傳 None。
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

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import gemini, review  # noqa: E402

log = logging.getLogger("make_terms")

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROMPT_PATH = ROOT / "prompts" / "terms.md"
DEFAULT_TERMS = ROOT / "config" / "terms.yaml"
DEFAULT_SEED = ROOT / "data" / "seed" / "terms" / "latest.json"

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
_REVIEW_GUIDANCE = (
    "「AI 術語」給不懂技術的一般人看，what、who、example 都要用白話寫，"
    "不可用艱澀名詞解釋名詞；name 維持「英文（中文）」格式不要改。"
)

_TEXT = {
    "type": "object",
    "properties": {"zh": {"type": "string"}, "en": {"type": "string"}},
    "required": ["zh", "en"],
}
RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "terms": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "what": _TEXT,
                    "who": _TEXT,
                    "example": _TEXT,
                },
                "required": ["id", "what", "who", "example"],
            },
        }
    },
    "required": ["terms"],
}


def load_term_list(path: pathlib.Path = DEFAULT_TERMS) -> list[dict]:
    """讀取術語清單 YAML，回傳 [{id, name}, ...]；讀不到時回傳空串列。"""
    try:
        with open(path, encoding="utf-8") as f:
            data = yaml.safe_load(f)
    except (OSError, yaml.YAMLError) as e:
        log.warning("讀不到術語清單 %s：%s", path, e)
        return []
    raw_terms = data.get("terms") if isinstance(data, dict) else None
    if not isinstance(raw_terms, list):
        log.warning("術語清單格式不對：%s", path)
        return []
    terms: list[dict] = []
    seen: set[str] = set()
    for row in raw_terms:
        if not isinstance(row, dict):
            continue
        term_id = row.get("id")
        name = row.get("name")
        if not isinstance(term_id, str) or not _ID_RE.match(term_id):
            log.warning("略過不合法的術語 id：%r", term_id)
            continue
        if not isinstance(name, str) or not name.strip():
            log.warning("略過沒有名稱的術語：%s", term_id)
            continue
        if term_id in seen:
            log.warning("略過重複的術語 id：%s", term_id)
            continue
        seen.add(term_id)
        terms.append({"id": term_id, "name": name.strip()})
    return terms


def load_baseline(
    prev_terms: dict | list[dict] | pathlib.Path | str | None = None,
    seed_path: pathlib.Path = DEFAULT_SEED,
) -> dict[str, dict]:
    """取得既有術語基準 {id: term_dict}。

    prev_terms 可以是已解析的 dict / list，或是上一次輸出的檔案路徑；
    路徑不存在或 prev_terms 為 None 時，改讀起始內容 seed_path。
    """
    raw_list: list | None = None
    if isinstance(prev_terms, dict):
        maybe = prev_terms.get("terms")
        raw_list = maybe if isinstance(maybe, list) else []
    elif isinstance(prev_terms, list):
        raw_list = prev_terms
    else:
        source_path: pathlib.Path | None = None
        if prev_terms is not None:
            candidate = pathlib.Path(prev_terms)
            if candidate.exists():
                source_path = candidate
            else:
                log.info("找不到上一次的術語檔 %s，改讀起始內容 %s", candidate, seed_path)
        if source_path is None and seed_path.exists():
            source_path = seed_path
        if source_path is not None:
            try:
                loaded = json.loads(source_path.read_text(encoding="utf-8"))
                maybe = loaded.get("terms") if isinstance(loaded, dict) else loaded
                raw_list = maybe if isinstance(maybe, list) else []
            except (OSError, ValueError) as e:
                log.warning("讀不到基準術語檔 %s：%s", source_path, e)
                raw_list = []

    baseline: dict[str, dict] = {}
    for entry in raw_list or []:
        if not isinstance(entry, dict):
            continue
        term_id = entry.get("id")
        if isinstance(term_id, str) and _ID_RE.match(term_id):
            baseline[term_id] = entry
    return baseline


def make_terms(
    term_list: list[dict] | None = None,
    *,
    prev_terms: dict | list[dict] | pathlib.Path | str | None = None,
    seed_path: pathlib.Path = DEFAULT_SEED,
    now: dt.datetime | None = None,
) -> dict | None:
    """產生符合 schemas/terms.schema.json 的 dict；沒有任何可用術語時回傳 None。

    每日額度用完（gemini.QuotaExhaustedError）和其他 GeminiError 直接往外丟，
    讓呼叫端保留上一次的內容。
    """
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)

    if term_list is None:
        configured = load_term_list()
    else:
        configured = _normalize_term_list(term_list)

    if not configured:
        log.info("術語清單是空的")
        return None

    baseline = load_baseline(prev_terms=prev_terms, seed_path=seed_path)

    existing_items: list[dict] = []
    missing_terms: list[dict] = []
    for entry in configured:
        prev = baseline.get(entry["id"])
        reused = _reuse_if_complete(entry, prev)
        if reused is not None:
            existing_items.append(reused)
        else:
            missing_terms.append(entry)

    reviewed_new: list[dict] = []
    if missing_terms:
        generated = _generate_new_terms(missing_terms)
        if generated:
            review_res = review.review_items(
                generated,
                kind="AI 術語",
                guidance=_REVIEW_GUIDANCE,
                check_links=False,
            )
            for dropped in review_res.dropped:
                log.warning(
                    "略過未通過內容審查的術語 %s：%s",
                    dropped["id"],
                    "；".join(dropped.get("reasons") or []),
                )
            reviewed_new = review_res.items

    all_terms = existing_items + reviewed_new
    if not all_terms:
        log.warning("沒有可用的 AI 術語")
        return None

    all_terms.sort(key=lambda t: (not t["is_new"], t["name"].lower()))
    return {
        "generated_at": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "terms": all_terms,
    }


def _normalize_term_list(raw_terms: list[dict]) -> list[dict]:
    terms: list[dict] = []
    seen: set[str] = set()
    for row in raw_terms:
        if not isinstance(row, dict):
            continue
        term_id = row.get("id")
        name = row.get("name")
        if not isinstance(term_id, str) or not _ID_RE.match(term_id):
            continue
        if not isinstance(name, str) or not name.strip():
            continue
        if term_id in seen:
            continue
        seen.add(term_id)
        terms.append({"id": term_id, "name": name.strip()})
    return terms


def _reuse_if_complete(entry: dict, prev: dict | None) -> dict | None:
    if not isinstance(prev, dict):
        return None
    what = _text(prev.get("what"))
    who = _text(prev.get("who"))
    example = _text(prev.get("example"))
    if what is None or who is None or example is None:
        return None
    return {
        "id": entry["id"],
        "name": entry["name"],
        "what": what,
        "who": who,
        "example": example,
        "is_new": False,
    }


def _generate_new_terms(missing_terms: list[dict]) -> list[dict]:
    payload = json.dumps(missing_terms, ensure_ascii=False, indent=1)
    prompt = _fill(_prompt(), {"terms": payload})
    reply = gemini.generate_json(prompt, schema=RESPONSE_SCHEMA, temperature=0.3)
    rows = reply.get("terms") if isinstance(reply, dict) else None
    if not isinstance(rows, list):
        raise gemini.GeminiError("AI 術語的回覆沒有 terms")

    by_id = {t["id"]: t for t in missing_terms}
    generated_by_id: dict[str, dict] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        term_id = row.get("id")
        if not isinstance(term_id, str) or term_id not in by_id or term_id in generated_by_id:
            continue
        what = _text(row.get("what"))
        who = _text(row.get("who"))
        example = _text(row.get("example"))
        if what is None or who is None or example is None:
            log.warning("跳過欄位不完整的 AI 術語回覆：%s", term_id)
            continue
        generated_by_id[term_id] = {
            "id": term_id,
            "name": by_id[term_id]["name"],
            "what": what,
            "who": who,
            "example": example,
            "is_new": True,
        }

    for t in missing_terms:
        if t["id"] not in generated_by_id:
            log.warning("Gemini 沒有產生術語 %s 的解釋，已略過", t["id"])

    return [generated_by_id[t["id"]] for t in missing_terms if t["id"] in generated_by_id]


def _text(value) -> dict[str, str] | None:
    if not isinstance(value, dict):
        return None
    zh, en = value.get("zh"), value.get("en")
    if not (isinstance(zh, str) and zh.strip() and isinstance(en, str) and en.strip()):
        return None
    return {"zh": zh.strip(), "en": en.strip()}


def _prompt() -> str:
    """prompts/terms.md 的「## 撰寫」段落。"""
    text = PROMPT_PATH.read_text(encoding="utf-8")
    match = re.search(r"^## 撰寫\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not match:
        raise RuntimeError(f"{PROMPT_PATH} 沒有「## 撰寫」段落")
    return match.group(1).strip()


_PLACEHOLDER = re.compile(r"\{(terms)\}")


def _fill(template: str, values: dict[str, str]) -> str:
    # 一次換完：不用 str.format（術語裡可能有大括號），換進去的內容也不會再被換
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate AI Terms JSON from config/terms.yaml.")
    p.add_argument("--terms", default=str(DEFAULT_TERMS), help="術語清單 YAML 路徑")
    p.add_argument("--prev", help="上一次的 AI 術語 JSON 檔路徑（不存在時改讀起始內容）")
    p.add_argument("--seed", default=str(DEFAULT_SEED), help="起始內容 JSON 檔路徑")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；預設是目前時間")
    p.add_argument("-o", "--output", help="輸出 JSON 檔；省略時印到 stdout")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else None
    term_list = load_term_list(pathlib.Path(args.terms))
    prev_path = pathlib.Path(args.prev) if args.prev else None
    result = make_terms(
        term_list,
        prev_terms=prev_path,
        seed_path=pathlib.Path(args.seed),
        now=now,
    )
    if result is None:
        log.warning("沒有產生 AI 術語")
        return 1
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.output:
        out_path = pathlib.Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
