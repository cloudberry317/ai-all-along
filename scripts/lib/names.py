"""產品名稱的共用處理。"""
from __future__ import annotations

import re

_WITH_OLD_NAME = re.compile(r"(.+?)\s*\(([^()]+)\)")


def name_variants(name: str) -> list[str]:
    """清單裡「新名稱 (舊名稱)」的寫法拆成兩個名稱，新聞用哪個名稱都認得；其他名稱原樣回傳。

    例如 "Gemini Notebook (NotebookLM)" → ["Gemini Notebook", "NotebookLM"]。
    """
    name = name.strip()
    match = _WITH_OLD_NAME.fullmatch(name)
    return [match.group(1), match.group(2).strip()] if match else [name]
