"""部署時把config/ 裡的產品資料套到 data/tools/latest.json（只改要發布的那一份，不寫回 content 分支）。

用法：
    python scripts/apply_tool_list.py <要發布的 data 資料夾>/tools/latest.json

公司與產品每天才產生一次；產品資料的更正和「最近更新」不必等到隔天，merge 到 main 後重新部署就上線，
也不用再呼叫 Gemini。套用的內容：
- config/tools.yaml：品牌、公司名，以及產品的名稱、類型、價格、支援平台、官網連結、是否還沒開放台灣使用；
  以及哪些公司合在「其他產品」（grouped）、公司區塊放哪些模型（featured）。
- config/app-updates.yaml：每個產品的「最近更新」，新的在前面。
- config/model-positioning.yaml：每個模型的「定位」；還沒寫定位的模型沒有這個欄位。
- 清單上已經拿掉的公司、產品不再顯示，拿掉 compare 的產品不再放進比較。新加入的要等下一次排行更新才會出現。

結果不符合 schema 時不改檔案，並以結束碼 1 結束。
"""
from __future__ import annotations

import json
import pathlib
import sys

import yaml
from jsonschema import Draft202012Validator, FormatChecker

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from make_tools import load_series, split_version  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[1]
TOOLS = ROOT / "config" / "tools.yaml"
UPDATES = ROOT / "config" / "app-updates.yaml"
POSITIONING = ROOT / "config" / "model-positioning.yaml"
SCHEMA = ROOT / "schemas" / "tools.schema.json"

APP_FIELDS = ("name", "type", "pricing", "platforms", "url", "taiwan")


def featured_ids(featured: dict, models: list[dict], names: dict | None = None) -> list[str]:
    """公司區塊放的模型 id：主推在前、最新在後。

    用系列比對，不比版本：清單寫 Claude Opus 5.6，排行出了 5.7 就自動換成 5.7。
    """
    if not featured:
        return []
    current = {split_version(m["name"], names)[0]: m["id"] for m in models if not m.get("previous")}
    picks = [featured[k]["name"] for k in ("main", "newest") if k in featured]
    ids = [current.get(split_version(name, names)[0]) for name in picks]
    return list(dict.fromkeys(i for i in ids if i))


def apply(data: dict, companies: list[dict], updates: dict[str, list[dict]],
          positioning: dict[str, dict], names: dict | None = None) -> dict:
    listed = {c["id"]: c for c in companies}
    out = []
    for company in data["companies"]:
        cfg = listed.get(company["id"])
        if cfg is None:
            continue
        cfg_apps = {a["id"]: a for a in cfg.get("apps") or []}
        apps = []
        for app in company["apps"]:
            facts = cfg_apps.get(app["id"])
            if facts is None:
                continue
            app = {k: v for k, v in app.items() if k not in ("updates", "url", "taiwan")}
            app.update({k: facts[k] for k in APP_FIELDS if k in facts})
            recent = sorted(updates.get(app["id"]) or [], key=lambda u: u["date"], reverse=True)
            if recent:
                app["updates"] = recent
            if not facts.get("compare"):
                app.pop("compare", None)
            apps.append(app)
        models = []
        for model in company["models"]:
            model = {k: v for k, v in model.items() if k != "positioning"}
            line = positioning.get(model["id"])
            if line:
                model["positioning"] = {"zh": line["zh"], "en": line["en"]}
            models.append(model)
        company = {k: v for k, v in company.items() if k not in ("grouped", "featured")}
        if cfg.get("grouped"):
            company["grouped"] = True
        featured = featured_ids(cfg.get("featured") or {}, models, names)
        if featured:
            company["featured"] = featured
        out.append({**company, "brand": cfg["brand"], "company": cfg["company"], "models": models, "apps": apps})
    return {**data, "companies": out}


def _yaml(path: pathlib.Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def main(argv: list[str]) -> int:
    path = pathlib.Path(argv[0])
    data = json.loads(path.read_text(encoding="utf-8"))
    result = apply(data, _yaml(TOOLS)["companies"], _yaml(UPDATES)["updates"],
                   _yaml(POSITIONING)["positioning"], load_series().get("names"))
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    errors = [e.message for e in Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(result)]
    if errors:
        print("::error::套用公司與產品清單後不符合 schema，沿用原本的內容：" + "；".join(errors[:3]))
        return 1
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
