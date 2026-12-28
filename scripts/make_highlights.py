"""從過去 7 天的每日精選挑出本週焦點（data/highlights/*.json）。

用法：
    python scripts/make_highlights.py --brief-dir data/brief [--now 2026-12-13T23:20:00Z] [-o highlights.json]

做的事：
- 讀取過去 7 天（台灣日期，含今天）的每日精選 `<brief-dir>/YYYY-MM-DD.json`；不夠 7 天就有多少讀多少。
- 一次 Gemini 呼叫（prompts/highlights.md）挑 3–5 則，照重要性排序。能挑的條目只有 1–2 則時
  不呼叫 Gemini，直接全部放進去。
- 同一次呼叫也挑最多 2 則「本週提醒」（詐騙、假 App、個資等一般人要小心的事），放在 `alerts`；沒有就不放。
- 只能挑每日精選裡已有的條目：`id`、`date`、`category`、`url`、`source` 從原條目帶入，
  標題、亮點句和摘要一字不改。
- 不再審查一次：這些文字在每日精選那時已經對照原文審過。這裡只剩摘要可以對照，再審、再重寫，
  會把已經審過的條件（例如「預計」「疑似」）改掉。
- 一則都沒有時回傳 None（呼叫端不覆寫上一次的本週焦點）。
- 週次用台灣時間的 ISO 週（和模型排行同一個算法），generated_at 用 UTC。

Gemini 失敗（含每日額度用完）直接往外丟，讓呼叫端保留上一次的內容。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import gemini  # noqa: E402
from make_ranking import tw_week  # noqa: E402  和模型排行同一個週次算法

log = logging.getLogger("make_highlights")

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROMPT_PATH = ROOT / "prompts" / "highlights.md"
TW = dt.timezone(dt.timedelta(hours=8))

DAYS = 7
MIN_ITEMS = 3
MAX_ITEMS = 5
MAX_ALERTS = 2

RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {k: {"type": "array", "items": {"type": "string"}} for k in ("ids", "alert_ids")},
    "required": ["ids", "alert_ids"],
}
_FIELDS = ("id", "date", "category", "title", "teaser", "url", "source")


def load_recent_items(brief_dir: pathlib.Path | str, now: dt.datetime, days: int = DAYS) -> list[dict]:
    """過去 days 天每日精選的條目（每則加上 date），新的日子在前；同一 id 只留一次。"""
    today = now.astimezone(TW).date()
    items: list[dict] = []
    seen: set[str] = set()
    for offset in range(days):
        day = (today - dt.timedelta(days=offset)).isoformat()
        path = pathlib.Path(brief_dir) / f"{day}.json"
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            log.warning("讀不到每日精選 %s：%s", path, e)
            continue
        for item in data.get("items") or [] if isinstance(data, dict) else []:
            if not _complete(item) or item["id"] in seen:
                continue
            seen.add(item["id"])
            items.append({**item, "date": data.get("date") or day})
    return items


def make_highlights(items: list[dict], *, now: dt.datetime | None = None) -> dict | None:
    """產生符合 schemas/highlights.schema.json 的 dict；一則都沒有時回傳 None。"""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    items = [i for i in items if _complete(i)]
    if not items:
        log.warning("過去 7 天沒有每日精選，不產生本週焦點")
        return None

    if len(items) < MIN_ITEMS:
        picked, alerts = items, []
    else:
        picked, alerts = _pick(items, tw_week(now))
    if not picked:
        log.warning("Gemini 沒有挑出可用的條目")
        return None

    data = {
        "week": tw_week(now),
        "generated_at": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "items": [_row(i) for i in picked[:MAX_ITEMS]],
    }
    if alerts:
        data["alerts"] = [_row(i) for i in alerts]
    return data


def _row(item: dict) -> dict:
    """照抄原條目，帶上摘要（網站點開時顯示）；舊條目沒有完整的摘要就不放。"""
    row = {k: item[k] for k in _FIELDS}
    if _bilingual(summary := item.get("summary")):
        row["summary"] = {l: summary[l] for l in ("zh", "en")}
    return row


def _pick(items: list[dict], week: str) -> tuple[list[dict], list[dict]]:
    """回傳（本週焦點, 本週提醒）；同一則只會出現在其中一邊。"""
    payload = [
        {k: item.get(k) for k in ("id", "date", "category", "title", "teaser", "summary")}
        for item in items
    ]
    prompt = _fill(_prompt(), {
        "week": week,
        "max_items": str(MAX_ITEMS),
        "max_alerts": str(MAX_ALERTS),
        "items": json.dumps(payload, ensure_ascii=False, indent=1),
    })
    reply = gemini.generate_json(prompt, schema=RESPONSE_SCHEMA, temperature=0.2)
    ids = reply.get("ids") if isinstance(reply, dict) else None
    if not isinstance(ids, list):
        raise gemini.GeminiError("本週焦點的回覆沒有 ids")
    by_id = {item["id"]: item for item in items}
    alert_ids = reply.get("alert_ids")
    alerts = _known(alert_ids if isinstance(alert_ids, list) else [], by_id, MAX_ALERTS)
    rest = {k: v for k, v in by_id.items() if v not in alerts}
    return _known(ids, rest, MAX_ITEMS), alerts


def _known(ids: list, by_id: dict[str, dict], limit: int) -> list[dict]:
    """照順序取出認得的條目，不重複。"""
    known = dict.fromkeys(i for i in ids if isinstance(i, str) and i in by_id)
    return [by_id[i] for i in known][:limit]


def _complete(item) -> bool:
    if not isinstance(item, dict):
        return False
    for key in ("id", "category", "url", "source"):
        if not isinstance(item.get(key), str) or not item[key]:
            return False
    for key in ("title", "teaser"):
        if not _bilingual(item.get(key)):
            return False
    return True


def _bilingual(value) -> bool:
    return isinstance(value, dict) and all(isinstance(value.get(l), str) and value[l].strip() for l in ("zh", "en"))


def _prompt() -> str:
    text = PROMPT_PATH.read_text(encoding="utf-8")
    match = re.search(r"^## 挑選\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not match:
        raise RuntimeError(f"{PROMPT_PATH} 沒有「## 挑選」段落")
    return match.group(1).strip()


_PLACEHOLDER = re.compile(r"\{(week|max_items|max_alerts|items)\}")


def _fill(template: str, values: dict[str, str]) -> str:
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Pick this week's Highlights from the last 7 days of Daily Picks.")
    p.add_argument("--brief-dir", required=True, help="每日精選資料夾（含 YYYY-MM-DD.json）")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用")
    p.add_argument("-o", "--output", help="輸出 JSON 檔；省略時印到 stdout")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else dt.datetime.now(dt.timezone.utc)
    result = make_highlights(load_recent_items(args.brief_dir, now), now=now)
    if result is None:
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
