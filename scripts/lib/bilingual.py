"""雙語文字 `{"zh": …, "en": …}` 的共用檢查。"""
from __future__ import annotations


def clean(value) -> dict[str, str] | None:
    """兩種語言都有內容時，回傳去掉前後空白的文字；格式不對就回傳 None。"""
    if not isinstance(value, dict):
        return None
    zh, en = value.get("zh"), value.get("en")
    if not (isinstance(zh, str) and zh.strip() and isinstance(en, str) and en.strip()):
        return None
    return {"zh": zh.strip(), "en": en.strip()}
