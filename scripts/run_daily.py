"""每日排程的進入點：抓新聞 → 產生每日精選 → 讀原文重寫 → 內容審查 → 寫檔 → 重挑本週焦點。

用法：
    python scripts/run_daily.py --data-dir <資料夾> [--now 2026-12-11T23:00:00Z]

<資料夾> 是含 brief/ 的 data 資料夾（排程會指到 content 分支的 data/，見 ADR 0007）。
通過內容審查的每日精選寫成 <資料夾>/brief/YYYY-MM-DD.json 和 <資料夾>/brief/latest.json。
接著從過去 7 天（含今天）的每日精選重挑本週焦點，寫成 <資料夾>/highlights/YYYY-Www.json 和 latest.json。
本週焦點這一步失敗時只保留上一次的本週焦點，今天的每日精選照常發布，結束碼仍是 0。

日期一律用台灣時間（Asia/Taipei）算，不用系統或 UTC 的日期。

失敗或沒有可發布的內容時一個檔案都不寫（latest.json 維持上一次的內容和日期，網站照舊顯示）：
- 沒有新聞、AI 沒挑出條目、或審查和網址檢查後一則都沒留下
- Gemini 失敗（含每日額度用完）、抓新聞或寫檔出錯
結束碼：0 每日精選已寫檔；3 沒有可發布的內容（沒寫檔）；2 出錯（沒寫檔）。
不用 1：Python 自己中斷時（例如套件讀不到）結束碼就是 1，不能和「今天沒有新聞」混在一起。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import pathlib
import re
import sys

from jsonschema import Draft202012Validator, FormatChecker

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import fetch_news  # noqa: E402
import make_brief  # noqa: E402
import make_highlights  # noqa: E402
from lib import gemini, review  # noqa: E402

log = logging.getLogger("run_daily")

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMAS = ROOT / "schemas"
GUIDANCE = (
    "亮點句不可誇大或下結論；摘要只寫原文有的事實；類別要符合內容。"
    "標題和亮點句要讓不懂技術的人看得懂：有一般人看不懂又沒有解釋的術語或縮寫"
    "（例如「全雙工」「代理式作業系統」「LLM」）就不通過，並寫出是哪個詞；"
    "改寫時用它能做什麼來說，不可以因此加上原文沒有的事。"
    "公司名、產品名，以及 AI、App、AI 模型、AI 代理、開源、晶片、資料中心這種常見的詞不算術語，不要因此判不通過。"
    "文字要短：標題 24–30 個中文字，事情簡單時 16 個字以內（英文字母、數字和空格算半個字），亮點句約 25 個字，摘要 2 句短句。長度不是不通過的理由，但重寫時太長的要縮短；縮短時「疑似」「計畫」這種拿掉意思就會變的字要留著。"
)

EXIT_OK, EXIT_ERROR, EXIT_NOTHING = 0, 2, 3

# 文字裡的網址：有 https:// 或 www. 開頭、網域後面接路徑、或單獨一個小寫的常見網域。
# 大寫開頭的當作公司名（例如 Booking.com），.ai 不接路徑時當作產品名（例如 character.ai），不算網址。
_TLD = "com|net|org|io|app|xyz|top|site|online|shop|info|link|click|tw|cn"
_WEB_ADDRESS = re.compile(
    rf"(?i:https?://|(?<![a-z0-9.-])www\.)"
    rf"|(?i:(?<![a-z0-9.-])[a-z0-9][a-z0-9.-]*\.(?!(?:js|py|cpp|md)/)[a-z]{{2,}}/[a-z0-9])"
    rf"|(?<![A-Za-z0-9.-])[a-z0-9][A-Za-z0-9.-]*\.(?:{_TLD})(?![A-Za-z0-9-])"
)


def run_daily(data_dir, now: dt.datetime | None = None, *,
              sources_path: pathlib.Path = fetch_news.DEFAULT_SOURCES) -> int:
    """跑一次每日流程；回傳結束碼。只有全部成功才寫檔。"""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    data_dir = pathlib.Path(data_dir)
    date = make_brief.tw_date(now)  # 台灣日期，和 make_brief 用同一個算法
    try:
        articles = fetch_news.fetch_recent(data_dir, now=now, sources_path=sources_path)
        if not articles:
            log.warning("沒有新聞，保留上一次的每日精選")
            return EXIT_NOTHING
        result = make_brief.make_brief(
            articles, now=now, source_info=make_brief.load_source_info(sources_path),
            recent=fetch_news.load_recent_items(data_dir, now))
        if result is None:
            log.warning("沒有可用的每日精選，保留上一次的內容")
            return EXIT_NOTHING
        make_brief.write_from_articles(result)
        reviewed = review.review_items(
            result.data["items"], kind="每日精選", sources=result.sources, guidance=GUIDANCE,
            polish=make_brief.length_note)
        items = [i for i in reviewed.items if not _has_web_address(i)]
        if not items:
            log.warning("內容審查和網址檢查後沒有條目留下，保留上一次的內容")
            return EXIT_NOTHING
        brief = {**result.data, "items": items}
        _save(data_dir, "brief", date, brief)
    except gemini.QuotaExhaustedError as e:
        log.error("Gemini 每日額度用完，保留上一次的內容：%s", e)
        return EXIT_ERROR
    except Exception as e:  # 任何失敗都不能動到 latest.json
        log.error("每日精選失敗，保留上一次的內容：%s: %s", type(e).__name__, e)
        return EXIT_ERROR
    log.info("每日精選 %s 已寫入 %s（%d 則）", date, data_dir / "brief", len(brief["items"]))
    _refresh_highlights(data_dir, now)
    return EXIT_OK


def _has_web_address(item: dict) -> bool:
    """標題、亮點句或摘要出現網址就不刊登：讀者只該從「閱讀原文」連出去。"""
    for key in ("title", "teaser", "summary"):
        for text in item[key].values():
            if _WEB_ADDRESS.search(text):
                log.warning("拿掉 %s：%s 裡有網址", item["id"], key)
                return True
    return False


def _refresh_highlights(data_dir: pathlib.Path, now: dt.datetime) -> None:
    """重挑本週焦點。任何失敗都只記錄並保留上一次的，不影響已經寫好的每日精選。"""
    try:
        items = make_highlights.load_recent_items(data_dir / "brief", now)
        data = make_highlights.make_highlights(items, now=now)
        if data is None:
            _warn_highlights("沒有可用的本週焦點，保留上一次的")
            return
        _save(data_dir, "highlights", data["week"], data)
        log.info("本週焦點 %s 已寫入（%d 則）", data["week"], len(data["items"]))
    except Exception as e:
        _warn_highlights(f"本週焦點失敗，保留上一次的：{type(e).__name__}: {e}")


def _warn_highlights(message: str) -> None:
    """結束碼仍是 0，所以另外在 GitHub 的執行頁面標出警告，連續失敗才容易發現。"""
    log.warning(message)
    print("::warning::" + " ".join(message.split()), flush=True)


def _save(data_dir: pathlib.Path, kind: str, name: str, data: dict) -> None:
    """檢查 schema 後寫入 <kind>/<name>.json，最後寫 latest.json；用暫存檔換名，不會留下寫到一半的檔案。"""
    schema = json.loads((SCHEMAS / f"{kind}.schema.json").read_text(encoding="utf-8"))
    errors = [e.message for e in Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(data)]
    if errors:
        raise ValueError(f"{kind} 不符合 schema：" + "；".join(errors[:3]))
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    folder = data_dir / kind
    folder.mkdir(parents=True, exist_ok=True)
    for filename in (f"{name}.json", "latest.json"):
        tmp = folder / f".{filename}.tmp"
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, folder / filename)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Run the daily pipeline: fetch, pick, review, write.")
    p.add_argument("--data-dir", required=True, help="寫入的 data 資料夾（含 brief/）")
    p.add_argument("--sources", default=str(fetch_news.DEFAULT_SOURCES), help="精選來源清單路徑")
    p.add_argument("--now", help="現在時間（ISO 8601），測試用；預設是目前時間")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else None
    code = run_daily(args.data_dir, now, sources_path=pathlib.Path(args.sources))
    log.info("Gemini 用量：%s", gemini.usage_summary())
    return code


if __name__ == "__main__":
    sys.exit(main())
