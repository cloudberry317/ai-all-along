"""產生每週更新的 AI 術語（data/terms/latest.json）。

用法：
    python scripts/make_terms.py [--terms config/terms.yaml] [--prev data/terms/latest.json] [-o terms.json]

做的事：
- 讀取術語清單（config/terms.yaml）和術語解釋（data/seed/terms/latest.json）。解釋由 Claude 寫、擁有者同意後
  才進 `main`，這裡不呼叫 AI、不改寫；清單上有但還沒有完整解釋的名詞先不放，並記錄警告。
- 讀取上一次的術語檔（--prev），只用來判斷哪些名詞是新的（is_new）；第一次執行時沒有這個檔，都不算新。
- 排序：is_new 在前，其餘依 name 英文字母（不分大小寫）；最終為空則回傳 None。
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

log = logging.getLogger("make_terms")

ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_TERMS = ROOT / "config" / "terms.yaml"
DEFAULT_SEED = ROOT / "data" / "seed" / "terms" / "latest.json"

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")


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
    return _normalize_term_list(raw_terms)


def load_entries(path: pathlib.Path | str | None) -> dict[str, dict] | None:
    """讀一份術語檔，回傳 {id: 條目}；沒有檔案或讀不了時回傳 None。"""
    if path is None or not pathlib.Path(path).exists():
        return None
    try:
        data = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        log.warning("讀不到術語檔 %s：%s", path, e)
        return None
    rows = data.get("terms") if isinstance(data, dict) else None
    return {t["id"]: t for t in rows or [] if isinstance(t, dict) and isinstance(t.get("id"), str)}


def make_terms(
    term_list: list[dict] | None = None,
    *,
    prev_terms: pathlib.Path | str | None = None,
    seed_path: pathlib.Path = DEFAULT_SEED,
    now: dt.datetime | None = None,
) -> dict | None:
    """產生符合 schemas/terms.schema.json 的 dict；沒有任何可用術語時回傳 None。"""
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

    texts = load_entries(seed_path) or {}
    before = load_entries(prev_terms)
    all_terms: list[dict] = []
    for entry in configured:
        text = texts.get(entry["id"]) or {}
        parts = {k: _text(text.get(k)) for k in ("what", "who", "example")}
        if None in parts.values():
            log.warning("術語 %s 還沒有完整的解釋（data/seed/terms/latest.json），先不放", entry["id"])
            continue
        all_terms.append({**entry, **parts, "is_new": before is not None and entry["id"] not in before})
    if not all_terms:
        log.warning("沒有可用的 AI 術語")
        return None

    all_terms.sort(key=lambda t: (not t["is_new"], t["name"].lower()))
    return {
        "generated_at": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "terms": all_terms,
    }


def _normalize_term_list(raw_terms: list[dict]) -> list[dict]:
    """檢查術語清單的每一列：id 合法、有名稱、不重複；不合格的略過並記錄警告。"""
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


def _text(value) -> dict[str, str] | None:
    if not isinstance(value, dict):
        return None
    zh, en = value.get("zh"), value.get("en")
    if not (isinstance(zh, str) and zh.strip() and isinstance(en, str) and en.strip()):
        return None
    return {"zh": zh.strip(), "en": en.strip()}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate AI Terms JSON from config/terms.yaml.")
    p.add_argument("--terms", default=str(DEFAULT_TERMS), help="術語清單 YAML 路徑")
    p.add_argument("--prev", help="上一次的 AI 術語 JSON 檔路徑（只用來判斷哪些名詞是新的）")
    p.add_argument("--seed", default=str(DEFAULT_SEED), help="術語解釋 JSON 檔路徑")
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
