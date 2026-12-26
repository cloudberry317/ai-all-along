"""排行更新的進入點：模型排行 → 公司與產品 → 名詞解釋 → 寫檔。每天跑一次。

用法：
    python scripts/run_weekly.py --data-dir <資料夾> [--now 2026-12-13T23:20:00Z]

（檔名沿用舊名：2026-12-26 以前每週跑一次。）
<資料夾> 是 data 資料夾（排程會指到 content 分支的 data/，見 ADR 0007），會讀寫：
- `ranking/YYYY-MM-DD.json`、`ranking/latest.json`
- `tools/latest.json`
- `terms/latest.json`

每一步都重新算一次，和現在的 latest.json 比（不看產生時間和週次），有變動才寫檔；沒有變動就不寫，也就不會重新部署。
某一步失敗（資料異常、不符合 schema）時，那一塊一個檔案都不寫，保留上次的內容，其他步驟照常。
- 都不呼叫 AI：產品和術語的文字讀 `main` 的 data/seed/，由 Claude 寫、擁有者同意後才放進去；
  這裡只套上最新的排行和「新」標記。
- 本週焦點不在這裡做，由每日排程（run_daily.py）每天重挑。
- 模型排行失敗時，公司與產品的模型沿用上一次的內容。

雖然每天跑，下面兩件事仍以一週為單位：
- 模型排行的升降和 7 天前的名次比（7 天前或更早的最新一份排行檔），不是和昨天比。
- 剛加入的產品、術語，到那一週（週一到週日）結束前都標「新」。

日期和 ISO 週次一律用台灣時間（Asia/Taipei）算。
結束碼：0 沒有步驟失敗（包含沒有變動）；1 有步驟失敗、其他步驟正常（排程仍要把寫好的存起來）；2 全部失敗。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import pathlib
import sys
from collections.abc import Callable

from jsonschema import Draft202012Validator, FormatChecker

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import make_ranking  # noqa: E402
import make_terms  # noqa: E402
import make_tools  # noqa: E402

log = logging.getLogger("run_weekly")

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMAS = ROOT / "schemas"

EXIT_OK, EXIT_PARTIAL, EXIT_ERROR = 0, 1, 2


def run_weekly(
    data_dir,
    now: dt.datetime | None = None,
    *,
    ranking_loader: Callable | None = None,
    tools_path: pathlib.Path = make_tools.DEFAULT_TOOLS,
    terms_path: pathlib.Path = make_terms.DEFAULT_TERMS,
    tools_seed: pathlib.Path = make_tools.DEFAULT_SEED,
    terms_seed: pathlib.Path = make_terms.DEFAULT_SEED,
) -> int:
    """跑一次排行更新；回傳結束碼。"""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    data_dir = pathlib.Path(data_dir)
    week = make_ranking.tw_week(now)
    today = now.astimezone(make_ranking.TW).date()
    state: dict = {"ranking": None}

    def this_week(kind: str) -> dict | None:
        """這一塊這週寫的內容；最後一次變動在上週以前就回傳 None。"""
        data = _read(data_dir / kind / "latest.json")
        return data if data and _week_of(data) == week else None

    def ranking() -> bool:
        prev = _ranking_a_week_ago(data_dir / "ranking", today)
        full = make_ranking.make_ranking(loader=ranking_loader, prev_ranking=prev, now=now, limit=None)
        saved = _save_if_changed(data_dir, "ranking", make_ranking.top_models(full), [f"{today}.json", "latest.json"])
        state["ranking"] = full  # 排行頁沒寫成時，公司與產品也不換新的，兩頁才對得上
        return saved

    def tools() -> bool:
        data = make_tools.make_tools(
            make_tools.load_tool_list(tools_path),
            ranking=state["ranking"],
            prev=data_dir / "tools" / "latest.json",
            seed_path=tools_seed,
            now=now,
        )
        if data is None:
            raise ValueError("公司與產品清單是空的")
        _keep_new_marks(_apps(data), _apps(this_week("tools")))
        return _save_if_changed(data_dir, "tools", data, ["latest.json"])

    def terms() -> bool:
        data = make_terms.make_terms(
            make_terms.load_term_list(terms_path),
            prev_terms=data_dir / "terms" / "latest.json",
            seed_path=terms_seed,
            now=now,
        )
        if data is None:
            raise ValueError("術語清單是空的")
        _keep_new_marks(data["terms"], (this_week("terms") or {}).get("terms") or [])
        data["terms"].sort(key=lambda t: (not t["is_new"], t["name"].lower()))  # 新的在最前面，其餘照字母
        return _save_if_changed(data_dir, "terms", data, ["latest.json"])

    steps = [("模型排行", ranking), ("公司與產品", tools), ("名詞解釋", terms)]
    failed = []
    for name, step in steps:
        try:
            log.info("%s：%s", name, "已更新" if step() else "沒有變動")
        except Exception as e:  # 任何失敗都只影響這一塊
            log.error("%s 失敗，保留上次的內容：%s: %s", name, type(e).__name__, e)
            failed.append(name)

    if not failed:
        return EXIT_OK
    log.warning("這些步驟失敗：%s", "、".join(failed))
    return EXIT_ERROR if len(failed) == len(steps) else EXIT_PARTIAL


def _week_of(data: dict) -> str | None:
    """這份內容是哪一週的：有 week 就用它，沒有就從 generated_at 算（台灣時間）。"""
    if isinstance(data.get("week"), str):
        return data["week"]
    try:
        return make_ranking.tw_week(dt.datetime.fromisoformat(data["generated_at"].replace("Z", "+00:00")))
    except (KeyError, ValueError, AttributeError):
        return None


def _ranking_a_week_ago(folder: pathlib.Path, today: dt.date) -> dict | None:
    """7 天前網站上的排行：7 天前或更早的檔案裡最新的一份；沒有就回傳 None（全部算新上榜）。

    看 generated_at，不看檔名：2026-12-26 以前的檔名是週次（YYYY-Www.json）。
    """
    limit = today - dt.timedelta(days=7)
    best: tuple[dt.datetime, dict] | None = None
    for path in folder.glob("[0-9]*.json"):
        data = _read(path)
        try:
            made = dt.datetime.fromisoformat(data["generated_at"].replace("Z", "+00:00"))
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
        if made.astimezone(make_ranking.TW).date() <= limit and (best is None or made > best[0]):
            best = (made, data)
    return best[1] if best else None


def _apps(tools: dict | None) -> list[dict]:
    return [a for c in (tools or {}).get("companies") or [] for a in c.get("apps") or []]


def _keep_new_marks(items: list[dict], before: list[dict]) -> None:
    """這週稍早標「新」的項目繼續標「新」。"""
    new_ids = {i.get("id") for i in before if i.get("is_new") is True}
    for item in items:
        item["is_new"] = item["is_new"] or item["id"] in new_ids


def _read(path: pathlib.Path) -> dict | None:
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        log.warning("讀不到 %s：%s", path, e)
        return None
    return data if isinstance(data, dict) else None


def _save_if_changed(data_dir: pathlib.Path, kind: str, data: dict, names: list[str]) -> bool:
    """內容和現在的 latest.json 不同才寫檔；回傳有沒有寫。"""
    before = _read(data_dir / kind / "latest.json")
    ignore = {"generated_at": "", "week": ""}
    if before and {**before, **ignore} == {**data, **ignore}:
        return False
    _save(data_dir, kind, data, names)
    return True


def _save(data_dir: pathlib.Path, kind: str, data: dict, names: list[str]) -> None:
    """先檢查 schema，再用暫存檔換名寫入；latest.json 最後寫。"""
    schema = json.loads((SCHEMAS / f"{kind}.schema.json").read_text(encoding="utf-8"))
    errors = [e.message for e in Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(data)]
    if errors:
        raise ValueError(f"{kind} 不符合 schema：" + "；".join(errors[:3]))
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    folder = data_dir / kind
    folder.mkdir(parents=True, exist_ok=True)
    for name in names:
        tmp = folder / f".{name}.tmp"
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, folder / name)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Update rankings, Companies and Glossary (runs daily).")
    p.add_argument("--data-dir", required=True, help="讀寫的 data 資料夾")
    p.add_argument("--ranking-input-dir", help="離線測試用：從本機目錄讀 Arena 各子集 <subset>.json")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；預設是目前時間")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else None
    loader = make_ranking.load_dir_loader(pathlib.Path(args.ranking_input_dir)) if args.ranking_input_dir else None
    return run_weekly(args.data_dir, now, ranking_loader=loader)


if __name__ == "__main__":
    sys.exit(main())
