"""每週排程的進入點：本週焦點 → 模型排行 → 各家 AI → AI 術語 → 寫檔。

用法：
    python scripts/run_weekly.py --data-dir <資料夾> [--only-missing] [--now 2026-12-13T23:20:00Z]

<資料夾> 是 data 資料夾（排程會指到 content 分支的 data/，見 ADR 0007），會讀寫：
- `highlights/YYYY-Www.json`、`highlights/latest.json`（讀 `brief/` 過去 7 天的每日精選）
- `ranking/YYYY-Www.json`、`ranking/latest.json`
- `tools/latest.json`
- `terms/latest.json`

每一步各自處理：某一步失敗（Gemini 出錯、額度用完、資料異常、不符合 schema）時，
那一塊一個檔案都不寫，保留上次的內容，其他步驟照常。
- 本週焦點一則都沒有（例如還沒有每日精選）時不覆寫，不算失敗。
- 各家 AI、AI 術語在資料夾裡還沒有檔案時從起始內容（data/seed/）產生，網站才不會停在「準備中」。
- 模型排行失敗時，各家 AI 的模型沿用上一次的內容。

同一週可以重跑：
- 模型排行的升降和「上一週」的檔案比，不和這週稍早的結果比；這週剛加入的產品、術語重跑後還是標「新」。
- `--only-missing`（排程用）：這週已經寫好的部分不重做，只補前一次失敗的，省 Gemini 額度。
  排行比各家 AI 新、或還有產品沒寫成時，各家 AI 也會重做，名次才對得上。

日期和 ISO 週次一律用台灣時間（Asia/Taipei）算。
結束碼：0 沒有步驟失敗；1 有步驟失敗、但至少一塊已寫入（排程仍要把它們存起來）；2 有步驟失敗、一塊都沒寫入。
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
import make_highlights  # noqa: E402
import make_ranking  # noqa: E402
import make_terms  # noqa: E402
import make_tools  # noqa: E402
from lib import gemini  # noqa: E402

log = logging.getLogger("run_weekly")

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMAS = ROOT / "schemas"

EXIT_OK, EXIT_PARTIAL, EXIT_ERROR = 0, 1, 2


class _Done(Exception):
    """這一步這週已經寫好（只補缺的時候用）。"""


class _Skip(Exception):
    """這一步沒有新內容可寫（不算失敗）。"""


def run_weekly(
    data_dir,
    now: dt.datetime | None = None,
    *,
    ranking_loader: Callable | None = None,
    tools_path: pathlib.Path = make_tools.DEFAULT_TOOLS,
    terms_path: pathlib.Path = make_terms.DEFAULT_TERMS,
    tools_seed: pathlib.Path = make_tools.DEFAULT_SEED,
    terms_seed: pathlib.Path = make_terms.DEFAULT_SEED,
    only_missing: bool = False,
) -> int:
    """跑一次每週流程；回傳結束碼。"""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    data_dir = pathlib.Path(data_dir)
    week = make_ranking.tw_week(now)
    state: dict = {"ranking": None}

    def done(kind: str) -> dict | None:
        """這一塊這週已經寫好的內容；還沒有就回傳 None。"""
        data = _read(data_dir / kind / "latest.json")
        return data if data and _week_of(data) == week else None

    def skip_if_done(kind: str) -> None:
        if only_missing and done(kind):
            raise _Done

    def highlights():
        skip_if_done("highlights")
        items = make_highlights.load_recent_items(data_dir / "brief", now)
        data = make_highlights.make_highlights(items, now=now)
        if data is None:
            raise _Skip("沒有可用的本週焦點")
        _save(data_dir, "highlights", data, [f"{week}.json", "latest.json"])
        return len(data["items"])

    def ranking():
        skip_if_done("ranking")
        prev = _previous_ranking(data_dir / "ranking", week)
        data = make_ranking.make_ranking(loader=ranking_loader, prev_ranking=prev, now=now)
        _save(data_dir, "ranking", data, [f"{week}.json", "latest.json"])
        state["ranking"] = data
        return len(data["boards"])

    def tools():
        before = done("tools")
        rk = state["ranking"] or done("ranking")
        # 排行比較新（名次會對不上），或清單上還有產品沒寫成時，要重做
        behind = bool(before and rk and before["generated_at"] < rk["generated_at"])
        listed = {a.get("id") for c in make_tools.load_tool_list(tools_path) for a in c.get("apps") or []}
        if not behind and listed <= {a.get("id") for a in _apps(before)}:
            skip_if_done("tools")
        data = make_tools.make_tools(
            make_tools.load_tool_list(tools_path),
            ranking=rk,
            prev=data_dir / "tools" / "latest.json",
            seed_path=tools_seed,
            briefs=make_tools.load_recent_briefs(data_dir / "brief", now),
            now=now,
        )
        if data is None:
            raise ValueError("各家 AI 清單是空的")
        _keep_new_marks(_apps(data), _apps(before))
        _save(data_dir, "tools", data, ["latest.json"])
        return len(data["companies"])

    def terms():
        skip_if_done("terms")
        before = done("terms")
        data = make_terms.make_terms(
            make_terms.load_term_list(terms_path),
            prev_terms=data_dir / "terms" / "latest.json",
            seed_path=terms_seed,
            now=now,
        )
        if data is None:
            raise ValueError("術語清單是空的")
        _keep_new_marks(data["terms"], (before or {}).get("terms") or [])
        data["terms"].sort(key=lambda t: not t["is_new"])  # 新的在最前面，其他順序不變
        _save(data_dir, "terms", data, ["latest.json"])
        return len(data["terms"])

    steps = [("本週焦點", highlights), ("模型排行", ranking), ("各家 AI", tools), ("AI 術語", terms)]
    failed = []
    written = 0
    for name, step in steps:
        try:
            count = step()
            written += 1
            log.info("%s：已寫入（%d 項）", name, count)
        except _Done:
            log.info("%s：這週已經寫好，不重做", name)
        except _Skip as e:
            log.warning("%s：%s，保留上次的內容", name, e)
        except Exception as e:  # 任何失敗都只影響這一塊
            log.error("%s 失敗，保留上次的內容：%s: %s", name, type(e).__name__, e)
            failed.append(name)

    if not failed:
        return EXIT_OK
    if written == 0:
        log.error("沒有任何一塊寫入成功：%s 失敗", "、".join(failed))
        return EXIT_ERROR
    log.warning("這些步驟失敗：%s", "、".join(failed))
    return EXIT_PARTIAL


def _week_of(data: dict) -> str | None:
    """這份內容是哪一週的：有 week 就用它，沒有就從 generated_at 算（台灣時間）。"""
    if isinstance(data.get("week"), str):
        return data["week"]
    try:
        return make_ranking.tw_week(dt.datetime.fromisoformat(data["generated_at"].replace("Z", "+00:00")))
    except (KeyError, ValueError, AttributeError):
        return None


def _previous_ranking(folder: pathlib.Path, week: str) -> dict | None:
    """這週以前最新的一份排行（YYYY-Www.json）；都沒有就回傳 None（全部算新上榜）。"""
    for path in sorted(folder.glob("[0-9]*-W[0-9]*.json"), reverse=True):
        if path.stem < week and (data := _read(path)):
            return data
    return None


def _apps(tools: dict | None) -> list[dict]:
    return [a for c in (tools or {}).get("companies") or [] for a in c.get("apps") or []]


def _keep_new_marks(items: list[dict], before: list[dict]) -> None:
    """同一週重跑時，這週稍早標「新」的項目繼續標「新」。"""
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
    p = argparse.ArgumentParser(description="Run the weekly pipeline: highlights, rankings, AI Makers, AI Terms.")
    p.add_argument("--data-dir", required=True, help="讀寫的 data 資料夾")
    p.add_argument("--ranking-input-dir", help="離線測試用：從本機目錄讀 Arena 各子集 <subset>.json")
    p.add_argument("--only-missing", action="store_true", help="這週已經寫好的部分不重做，只補還沒有的")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；預設是目前時間")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else None
    loader = make_ranking.load_dir_loader(pathlib.Path(args.ranking_input_dir)) if args.ranking_input_dir else None
    code = run_weekly(args.data_dir, now, ranking_loader=loader, only_missing=args.only_missing)
    log.info("Gemini 用量：%s", gemini.usage_summary())
    return code


if __name__ == "__main__":
    sys.exit(main())
