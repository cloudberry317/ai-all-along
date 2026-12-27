"""部署時把 config/news-corrections.yaml 的更正套到每日精選、本週焦點和這週要注意。

用法：
    python scripts/apply_news_corrections.py <要發布的 data 資料夾>

content 分支的原始內容不變；id 和 url 都相同的條目才換掉標題、亮點句和摘要。
更正檔不符合 schema 時什麼都不改，並以結束碼 1 結束。
"""
from __future__ import annotations

import json
import pathlib
import sys

import yaml
from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parents[1]
CORRECTIONS = ROOT / "config" / "news-corrections.yaml"
SCHEMA = ROOT / "schemas" / "news-corrections.schema.json"
TEXTS = ("title", "teaser", "summary")


def main(argv: list[str]) -> int:
    data = yaml.safe_load(CORRECTIONS.read_text(encoding="utf-8"))
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    errors = [e.message for e in Draft202012Validator(schema).iter_errors(data)]
    if errors:
        print("::error::config/news-corrections.yaml 不符合 schema，這次不套用更正：" + "；".join(errors[:3]))
        return 1
    fixes = {(c["id"], c["url"]): {k: c[k] for k in TEXTS} for c in data["corrections"]}
    for kind in ("brief", "highlights"):
        for path in sorted((pathlib.Path(argv[0]) / kind).glob("*.json")):
            content = json.loads(path.read_text(encoding="utf-8"))
            changed = 0
            for item in [*content.get("items", []), *content.get("alerts", [])]:
                if fix := fixes.get((item["id"], item["url"])):
                    item.update(fix)
                    changed += 1
            if changed:
                path.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                print(f"{kind}/{path.name}：更正 {changed} 則")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
