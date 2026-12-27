"""部署時把 config/notices.yaml（擁有者同意的期限提醒）寫成網站讀的 data/notices/latest.json。

用法：
    python scripts/apply_notices.py <要發布的 data 資料夾>

過期的不放；還沒到開始日期的照放，由網站依當天日期決定顯不顯示（部署不一定每天都有）。
不符合 schema 時不寫檔，並以結束碼 1 結束：網站只是少了這種提醒，不擋部署。
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
NOTICES = ROOT / "config" / "notices.yaml"
SCHEMA = ROOT / "schemas" / "notices.schema.json"
TW = dt.timezone(dt.timedelta(hours=8))


def main(argv: list[str], now: dt.datetime | None = None) -> int:
    data = yaml.safe_load(NOTICES.read_text(encoding="utf-8"))
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    errors = [e.message for e in Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(data)]
    if errors:
        print("::error::config/notices.yaml 不符合 schema，這次不放期限提醒：" + "；".join(errors[:3]))
        return 1
    today = (now or dt.datetime.now(dt.timezone.utc)).astimezone(TW).date().isoformat()
    rows = sorted((n for n in data["notices"] if n["until"] >= today), key=lambda n: n["until"])
    out = pathlib.Path(argv[0]) / "notices" / "latest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"notices": rows}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
