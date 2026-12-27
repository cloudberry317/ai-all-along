"""檢查 data/ 和 config/ 的檔案是否符合 schemas/（見 docs/data-format.md）。

用法：python scripts/ci/validate_data.py
"""
import json
import pathlib
import sys

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[2]

# 檔案位置 → schema 名稱
# data/ 在 content 分支是正式內容；data/sample/ 是開發用的範例（ADR 0007），格式相同。
KINDS = [("brief", "brief"), ("highlights", "highlights"), ("ranking", "ranking"),
         ("tools", "tools"), ("terms", "terms")]
RULES = [
    *[(f"data/{d}/*.json", n) for d, n in KINDS],
    *[(f"data/sample/{d}/*.json", n) for d, n in KINDS],
    ("data/seed/tools/*.json", "tools"),
    ("data/seed/terms/*.json", "terms"),
    ("config/sources.yaml", "sources"),
    ("config/tools.yaml", "tool-list"),
    ("config/app-updates.yaml", "app-updates"),
    ("config/model-positioning.yaml", "model-positioning"),
    ("config/model-series.yaml", "model-series"),
    ("config/terms.yaml", "term-list"),
    ("config/news-corrections.yaml", "news-corrections"),
    ("config/notices.yaml", "notices"),
]


def load(path: pathlib.Path):
    text = path.read_text(encoding="utf-8")
    return yaml.safe_load(text) if path.suffix in (".yaml", ".yml") else json.loads(text)


def main() -> int:
    errors = 0
    checked = 0
    for pattern, name in RULES:
        schema = json.loads((ROOT / "schemas" / f"{name}.schema.json").read_text(encoding="utf-8"))
        validator = Draft202012Validator(schema, format_checker=FormatChecker())
        for path in sorted(ROOT.glob(pattern)):
            checked += 1
            rel = path.relative_to(ROOT)
            try:
                data = load(path)
            except Exception as exc:  # 讀不了就算錯
                print(f"::error file={rel}::cannot parse: {exc}")
                errors += 1
                continue
            for err in validator.iter_errors(data):
                where = "/".join(str(p) for p in err.absolute_path) or "(root)"
                print(f"::error file={rel}::{where}: {err.message}")
                errors += 1
    # data/ 底下不認得的 JSON 也算錯，避免放錯位置
    known = {p for pattern, _ in RULES for p in ROOT.glob(pattern)}
    for path in ROOT.glob("data/**/*.json"):
        if path not in known:
            print(f"::error file={path.relative_to(ROOT)}::no schema for this path (see docs/data-format.md)")
            errors += 1
    print(f"checked {checked} file(s), {errors} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
