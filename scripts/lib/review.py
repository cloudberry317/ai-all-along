"""內容審查（Content Review）共用模組（ADR 0002）。

每日精選、本週焦點、各家 AI、AI 術語都用這個模組：

    from lib import review

    result = review.review_items(
        items,                      # list[dict]，每則都要有唯一的 "id"
        kind="每日精選",             # 給 AI 看的內容種類
        sources={"id": "原文…"},     # 選用：每則對照用的原文或資料
        guidance="亮點句不可誇大…",  # 選用：這種內容額外要檢查的地方
        polish=length_note,         # 選用：可以更好、但不該因此拿掉的地方（回傳要改什麼，沒有就空字串）
        text_fields=("name",),      # 選用：可以重寫的單一字串欄位（例如模型排行的模型名稱）
    )
    result.items     # 通過的條目（含重寫後通過的），照原本的順序
    result.dropped   # 拿掉的條目：[{"id", "reasons"}]

流程：
1. 條目有 "url" 時先檢查連結打不打得開。打不開的直接拿掉（重寫也修不好連結）。
2. 一次 Gemini 呼叫審完整批：對照原文檢查事實、語氣、雙語是否一致、亮點句有沒有誇大。
3. 不通過的條目一次呼叫重寫（只改雙語文字欄位和 text_fields 指定的欄位），再一次呼叫審查重寫後的版本。
4. 仍不通過就拿掉。一批最多 3 次 Gemini 呼叫。
5. 有給 polish 時，通過但還能更好的條目（例如太長）跟著第 3 步一起重寫；改不好就用原本通過的版本，不會拿掉。

AI 回覆裡沒有提到的條目一律當作不通過。每日額度用完（gemini.QuotaExhaustedError）
直接往外丟，讓呼叫端保留上一次的內容；只剩潤飾還沒做時例外，照原本通過的版本發布。
"""
from __future__ import annotations

import copy
import json
import logging
import pathlib
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field

import requests

from lib import gemini

log = logging.getLogger("review")

PROMPT_PATH = pathlib.Path(__file__).resolve().parents[2] / "prompts" / "review.md"
LINK_TIMEOUT = 15  # 秒
USER_AGENT = "Mozilla/5.0 (compatible; ai-all-along-link-check)"
# 這些狀態碼代表網頁確定不存在；403、429、5xx 常是網站擋機器人或暫時故障，不算打不開。
DEAD_STATUS = {404, 410}

REVIEW_SCHEMA = {
    "type": "object",
    "properties": {
        "results": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "pass": {"type": "boolean"},
                    "problems": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["id", "pass", "problems"],
            },
        }
    },
    "required": ["results"],
}

# 測試時可以換掉
_session = requests.Session()


@dataclass
class ReviewResult:
    items: list[dict] = field(default_factory=list)
    dropped: list[dict] = field(default_factory=list)
    rewritten: list[str] = field(default_factory=list)  # 重寫後通過的 id


def review_items(
    items: list[dict],
    *,
    kind: str,
    sources: dict[str, str] | None = None,
    guidance: str = "",
    check_links: bool = True,
    text_fields: Iterable[str] = (),
    polish: Callable[[dict], str] | None = None,
) -> ReviewResult:
    """審查一批條目；回傳通過的條目和拿掉的條目。不會改到傳進來的 items。"""
    ids = [item["id"] for item in items]
    if len(set(ids)) != len(ids):
        raise ValueError("條目的 id 必須唯一")
    sources = sources or {}
    text_fields = tuple(text_fields)
    result = ReviewResult()
    if not items:
        return result

    by_id = {item["id"]: copy.deepcopy(item) for item in items}
    dropped: dict[str, list[str]] = {}

    if check_links:
        for item_id, item in by_id.items():
            url = item.get("url")
            if url and not link_ok(url):
                dropped[item_id] = [f"連結打不開：{url}"]

    pending = [by_id[i] for i in ids if i not in dropped]
    problems = _review(pending, kind, sources, guidance) if pending else {}

    notes = {i["id"]: note for i in pending if polish and (note := polish(i))}
    to_fix = [i for i in pending if i["id"] in problems or i["id"] in notes]
    if to_fix:
        todo = {i["id"]: problems.get(i["id"], []) + ([notes[i["id"]]] if i["id"] in notes else [])
                for i in to_fix}
        candidates = None
        try:
            rewrites = _rewrite(to_fix, todo, kind, sources, guidance, text_fields)
            candidates = [rewrites[i["id"]] for i in to_fix if i["id"] in rewrites]
            second = _review(candidates, kind, sources, guidance) if candidates else {}
        except gemini.GeminiError as e:
            # 沒通過的條目還等著這次的結果，才往外丟；只是想改得更好的，改不成就照原本的發布
            if problems and (candidates is None or any(c["id"] in problems for c in candidates)):
                raise
            log.warning("潤飾失敗，用原本通過的版本：%s", e)
            candidates, second = [], {}
        # 潤飾後反而更長的不採用
        candidates = [c for c in candidates
                      if c["id"] in problems or _text_size(c) < _text_size(by_id[c["id"]])]
        rewritten_ids = {c["id"] for c in candidates}
        for item_id in problems:
            if item_id not in rewritten_ids:
                dropped[item_id] = problems[item_id] + ["重寫失敗"]
        for new in candidates:
            if new["id"] in second:
                if new["id"] in problems:
                    dropped[new["id"]] = second[new["id"]]
            else:
                by_id[new["id"]] = new
                result.rewritten.append(new["id"])

    for item_id in ids:
        if item_id in dropped:
            log.warning("內容審查拿掉 %s：%s", item_id, "；".join(dropped[item_id]))
            result.dropped.append({"id": item_id, "reasons": dropped[item_id]})
        else:
            result.items.append(by_id[item_id])
    log.info(
        "內容審查（%s）：%d 則通過（%d 則重寫後通過），%d 則拿掉",
        kind, len(result.items), len(result.rewritten), len(result.dropped),
    )
    return result


def link_ok(url: str) -> bool:
    """連結打得開就回傳 True。只有確定不存在（404、410）或連不上才算打不開。"""
    headers = {"User-Agent": USER_AGENT}
    for attempt in range(2):
        try:
            resp = _session.get(url, headers=headers, timeout=LINK_TIMEOUT,
                                allow_redirects=True, stream=True)
            resp.close()
        except requests.RequestException as e:
            log.info("連結第 %d 次連不上 %s（%s）", attempt + 1, url, type(e).__name__)
            continue
        if resp.status_code in DEAD_STATUS:
            return False
        if resp.status_code >= 400:
            log.info("連結 %s 回應 %d，當作打得開", url, resp.status_code)
        return True
    return False


def _prompts() -> dict[str, str]:
    """prompts/review.md 用「## 審查」「## 重寫」兩個標題分成兩段。"""
    text = PROMPT_PATH.read_text(encoding="utf-8")
    parts: dict[str, str] = {}
    current = None
    for line in text.splitlines():
        if line.startswith("## "):
            current = line[3:].strip()
            parts[current] = ""
        elif current:
            parts[current] += line + "\n"
    return {k: v.strip() for k, v in parts.items()}


def _payload(items: list[dict], sources: dict[str, str]) -> str:
    rows = [{"item": item, "source": sources.get(item["id"], "")} for item in items]
    return json.dumps(rows, ensure_ascii=False, indent=1)


_PLACEHOLDER = re.compile(r"\{(kind|guidance|problems|items)\}")


def _fill(template: str, kind: str, guidance: str, data: str, problems: str = "") -> str:
    # 一次換完所有佔位字：不用 str.format（內容裡有大括號），也不逐一 replace
    # （免得換進去的內容裡剛好有 {items} 之類的字又被換掉）
    values = {"kind": kind, "guidance": guidance or "（無）", "problems": problems, "items": data}
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def _review(items: list[dict], kind: str, sources: dict[str, str], guidance: str) -> dict[str, list[str]]:
    """回傳不通過的條目：{id: [問題…]}。AI 沒回到的條目也算不通過。"""
    prompt = _fill(_prompts()["審查"], kind, guidance, _payload(items, sources))
    reply = gemini.generate_json(prompt, schema=REVIEW_SCHEMA, temperature=0.0)
    verdicts = {}
    for row in (reply or {}).get("results", []) if isinstance(reply, dict) else []:
        if isinstance(row, dict) and isinstance(row.get("id"), str):
            verdicts[row["id"]] = row
    failed = {}
    for item in items:
        row = verdicts.get(item["id"])
        if row is None:
            failed[item["id"]] = ["內容審查沒有回覆這則"]
        elif row.get("pass") is not True:
            failed[item["id"]] = [str(p) for p in row.get("problems") or []] or ["未通過內容審查"]
    return failed


def _rewrite(items, problems, kind, sources, guidance, text_fields=()) -> dict[str, dict]:
    """一次呼叫重寫所有不通過的條目；只接受雙語文字欄位和 text_fields 的修改。"""
    listing = "\n".join(f"- {i['id']}：{'；'.join(problems[i['id']])}" for i in items)
    prompt = _fill(_prompts()["重寫"], kind, guidance, _payload(items, sources), listing)
    try:
        reply = gemini.generate_json(prompt, temperature=0.4)
    except gemini.QuotaExhaustedError:
        raise
    except gemini.GeminiError as e:
        log.warning("重寫失敗：%s", e)
        return {}
    rows = reply.get("items") if isinstance(reply, dict) else reply
    out = {}
    originals = {i["id"]: i for i in items}
    for row in rows if isinstance(rows, list) else []:
        # 輸入是 {"item": …, "source": …}，AI 有時照同樣的外殼回覆
        if isinstance(row, dict) and isinstance(row.get("item"), dict):
            row = row["item"]
        if not isinstance(row, dict) or row.get("id") not in originals:
            log.warning("重寫的回覆對不上條目，略過：%.200s", json.dumps(row, ensure_ascii=False))
            continue
        merged = _merge_text(originals[row["id"]], row, text_fields)
        if merged is not None:
            out[row["id"]] = merged
    return out


def _text_size(item: dict) -> int:
    """雙語文字的總長度。"""
    return sum(len(v["zh"]) + len(v["en"]) for v in item.values() if _is_bilingual(v))


def _is_bilingual(value) -> bool:
    return (isinstance(value, dict) and set(value) == {"zh", "en"}
            and all(isinstance(v, str) and v.strip() for v in value.values()))


def _merge_text(original: dict, new: dict, text_fields=()) -> dict | None:
    """把重寫結果的文字套回原條目；其他欄位（id、網址、日期…）一律沿用原本的。

    可以改的是最上層的雙語欄位，以及 text_fields 指定的單一字串欄位。
    重寫結果裡這些欄位格式不對（雙語缺一種語言、字串是空的）就回傳 None（當作重寫失敗）。
    """
    merged = copy.deepcopy(original)
    for key, value in original.items():
        if key not in new:
            continue
        if _is_bilingual(value):
            if not _is_bilingual(new[key]):
                return None
            merged[key] = {"zh": new[key]["zh"].strip(), "en": new[key]["en"].strip()}
        elif key in text_fields and isinstance(value, str):
            if not isinstance(new[key], str) or not new[key].strip():
                return None
            merged[key] = new[key].strip()
    return merged
