"""從過去的每日精選產生每週清單提議，並開出一張 GitHub issue 讓擁有者勾選。

用法：
    python scripts/propose.py [--brief-dir data/brief] [--now 2026-12-12T01:00:00Z] [--dry-run]

做的事：
- 讀取過去 7 天（產品提議、術語提議）與過去 30 天（同類比較名單建議）的每日精選。
- 讀取各家 AI 清單（config/tools.yaml）與術語清單（config/terms.yaml），不修改清單檔案。
- 若過去 30 天沒有任何新聞條目，直接結束（不呼叫 Gemini、不開 issue）。
- 一次 Gemini 呼叫（prompts/propose.md）產生提議後，程式端嚴格檢查格式與去重。
- 有至少一項有效提議時，透過 GitHub API 開出標記 proposal 與 needs-owner 的 issue。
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
from dataclasses import dataclass

import requests
import yaml

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from lib import gemini  # noqa: E402
from lib.names import name_variants  # noqa: E402

log = logging.getLogger("propose")

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROMPT_PATH = ROOT / "prompts" / "propose.md"
DEFAULT_BRIEF_DIR = ROOT / "data" / "brief"
DEFAULT_TOOLS = ROOT / "config" / "tools.yaml"
DEFAULT_TERMS = ROOT / "config" / "terms.yaml"
DEFAULT_REPO = "cloudberry317/ai-all-along"
GITHUB_API_BASE = "https://api.github.com"
TW = dt.timezone(dt.timedelta(hours=8))
TIMEOUT = 30

APP_TYPES = ["chat", "assistant", "coding", "work", "research", "creative"]
PRICINGS = ["free", "paid"]
PLATFORMS = ["web", "mobile", "desktop", "terminal", "in-app"]
MAX_COMPARE_PER_TYPE = 4

APP_TYPE_LABELS = {
    "chat": "聊天助理",
    "assistant": "個人助理",
    "coding": "寫程式",
    "work": "辦公助手",
    "research": "搜尋研究",
    "creative": "畫圖影片",
}
PRICING_LABELS = {
    "free": "可免費用",
    "paid": "需付費",
}
PLATFORM_LABELS = {
    "web": "網頁",
    "mobile": "手機 App",
    "desktop": "電腦程式",
    "terminal": "終端機",
    "in-app": "其他 App 裡",
}

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
_DATE_FILE_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\.json$")
_TERM_NAME_RE = re.compile(r"^([^（）]+)（([^（）]+)）$")
_PLACEHOLDER = re.compile(
    r"\{(date|briefs_7d|briefs_30d|existing_tools|existing_terms)\}"
)

RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "apps": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "name": {"type": "string"},
                    "company": {"type": "string"},
                    "type": {"type": "string", "enum": APP_TYPES},
                    "pricing": {"type": "string", "enum": PRICINGS},
                    "platforms": {
                        "type": "array",
                        "items": {"type": "string", "enum": PLATFORMS},
                    },
                    "reason": {"type": "string"},
                },
                "required": [
                    "id",
                    "name",
                    "company",
                    "type",
                    "pricing",
                    "platforms",
                    "reason",
                ],
            },
        },
        "terms": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "name": {"type": "string"},
                    "reason": {"type": "string"},
                },
                "required": ["id", "name", "reason"],
            },
        },
        "compare": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["add", "replace"]},
                    "type": {"type": "string", "enum": APP_TYPES},
                    "app_id": {"type": "string"},
                    "name": {"type": "string"},
                    "target_id": {"type": "string"},
                    "mentions": {"type": "integer"},
                    "reason": {"type": "string"},
                },
                "required": ["action", "type", "app_id", "name", "mentions", "reason"],
            },
        },
    },
    "required": ["apps", "terms", "compare"],
}

# 測試時可以換掉
_session = requests.Session()


@dataclass
class ProposalResult:
    week: str
    title: str
    body: str
    apps: list[dict]
    terms: list[dict]
    compare: list[dict]


def iso_week(date: dt.date) -> str:
    cal = date.isocalendar()
    return f"{cal.year}-W{cal.week:02d}"


def load_briefs(
    brief_dir: pathlib.Path, today_tw: dt.date
) -> tuple[list[dict], list[dict]]:
    """讀取過去 7 天與過去 30 天的每日精選新聞條目（跳過 latest.json 與損壞檔案）。"""
    if not brief_dir.is_dir():
        return [], []

    dated_files: list[tuple[dt.date, pathlib.Path]] = []
    for path in sorted(brief_dir.iterdir()):
        if not path.is_file():
            continue
        match = _DATE_FILE_RE.fullmatch(path.name)
        if not match:
            continue
        try:
            file_date = dt.date.fromisoformat(match.group(1))
        except ValueError:
            log.warning("跳過日期無效的每日精選檔 %s", path.name)
            continue
        delta = (today_tw - file_date).days
        if 0 <= delta < 30:
            dated_files.append((file_date, path))

    dated_files.sort(key=lambda pair: pair[0], reverse=True)
    items_7d: list[dict] = []
    items_30d: list[dict] = []

    for file_date, path in dated_files:
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, ValueError) as e:
            log.warning("跳過無法讀取的每日精選檔 %s：%s", path.name, e)
            continue
        if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
            log.warning("跳過格式不對的每日精選檔 %s", path.name)
            continue

        delta = (today_tw - file_date).days
        for item in raw["items"]:
            if not isinstance(item, dict):
                continue
            entry = {
                "date": file_date.isoformat(),
                "id": item.get("id", ""),
                "category": item.get("category", ""),
                "title": item.get("title") or {},
                "teaser": item.get("teaser") or {},
                "summary": item.get("summary") or {},
            }
            items_30d.append(entry)
            if delta < 7:
                items_7d.append(entry)

    return items_7d, items_30d


def load_tools(path: pathlib.Path = DEFAULT_TOOLS) -> list[dict]:
    """讀取各家 AI 清單的 companies 列表。"""
    if not path.is_file():
        return []
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    companies = data.get("companies")
    return companies if isinstance(companies, list) else []


def load_terms(path: pathlib.Path = DEFAULT_TERMS) -> list[dict]:
    """讀取術語清單的 terms 列表。"""
    if not path.is_file():
        return []
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    terms = data.get("terms")
    return terms if isinstance(terms, list) else []


def _index_tools(companies: list[dict]) -> dict:
    existing_ids: set[str] = set()
    existing_names: set[str] = set()
    apps_by_id: dict[str, dict] = {}
    compare_ids: set[str] = set()
    compare_names: set[str] = set()
    compare_by_type: dict[str, dict[str, dict]] = {t: {} for t in APP_TYPES}

    for company in companies:
        if not isinstance(company, dict):
            continue
        for app in company.get("apps") or []:
            if not isinstance(app, dict):
                continue
            app_id = str(app.get("id") or "").strip()
            app_name = str(app.get("name") or "").strip()
            app_type = app.get("type")
            is_compare = bool(app.get("compare"))
            if not app_id or not app_name:
                continue
            id_key = app_id.lower()
            name_key = app_name.lower()
            existing_ids.add(id_key)
            name_keys = {name_key, *(n.lower() for n in name_variants(app_name))}
            existing_names.update(name_keys)
            apps_by_id[id_key] = {
                "id": app_id,
                "name": app_name,
                "type": app_type,
                "compare": is_compare,
            }
            if is_compare:
                compare_ids.add(id_key)
                compare_names.update(name_keys)
                if app_type in compare_by_type:
                    compare_by_type[app_type][id_key] = {
                        "id": app_id,
                        "name": app_name,
                    }

    return {
        "existing_ids": existing_ids,
        "existing_names": existing_names,
        "apps_by_id": apps_by_id,
        "compare_ids": compare_ids,
        "compare_names": compare_names,
        "compare_by_type": compare_by_type,
    }


def _term_prefix(name: str) -> str:
    return re.split(r"[（(]", name, maxsplit=1)[0].strip().lower()


def _index_terms(terms: list[dict]) -> tuple[set[str], set[str], set[str]]:
    ids: set[str] = set()
    names: set[str] = set()
    prefixes: set[str] = set()
    for term in terms:
        if not isinstance(term, dict):
            continue
        term_id = str(term.get("id") or "").strip().lower()
        term_name = str(term.get("name") or "").strip()
        if term_id:
            ids.add(term_id)
        if term_name:
            names.add(term_name.lower())
            prefix = _term_prefix(term_name)
            if prefix:
                prefixes.add(prefix)
    return ids, names, prefixes


def filter_apps(rows: object, companies: list[dict]) -> list[dict]:
    """檢查並過濾產品提議，略過不合格式或已存在於清單的產品。"""
    if not isinstance(rows, list):
        return []
    idx = _index_tools(companies)
    seen_ids = set(idx["existing_ids"])
    seen_names = set(idx["existing_names"])
    accepted: list[dict] = []

    for row in rows:
        if not isinstance(row, dict):
            continue
        app_id = row.get("id")
        name = row.get("name")
        company = row.get("company")
        app_type = row.get("type")
        pricing = row.get("pricing")
        platforms_raw = row.get("platforms")
        reason = row.get("reason")

        if not (isinstance(app_id, str) and _ID_RE.fullmatch(app_id.strip())):
            continue
        app_id = app_id.strip()
        if not (isinstance(name, str) and name.strip()):
            continue
        name = name.strip()
        if not (isinstance(company, str) and company.strip()):
            continue
        company = company.strip()
        if app_type not in APP_TYPES:
            continue
        if pricing not in PRICINGS:
            continue
        if not isinstance(platforms_raw, list):
            continue
        platforms = list(dict.fromkeys(p for p in platforms_raw if isinstance(p, str)))
        if not platforms or any(p not in PLATFORMS for p in platforms):
            continue
        if not (isinstance(reason, str) and reason.strip()):
            continue
        reason = reason.strip()

        if app_id.lower() in seen_ids or name.lower() in seen_names:
            continue
        seen_ids.add(app_id.lower())
        seen_names.add(name.lower())
        accepted.append(
            {
                "id": app_id,
                "name": name,
                "company": company,
                "type": app_type,
                "pricing": pricing,
                "platforms": platforms,
                "reason": reason,
            }
        )
    return accepted


def filter_terms(rows: object, terms: list[dict]) -> list[dict]:
    """檢查並過濾術語提議，略過不合格式或已存在於術語清單的名詞。"""
    if not isinstance(rows, list):
        return []
    seen_ids, seen_names, seen_prefixes = _index_terms(terms)
    accepted: list[dict] = []

    for row in rows:
        if not isinstance(row, dict):
            continue
        term_id = row.get("id")
        name = row.get("name")
        reason = row.get("reason")

        if not (isinstance(term_id, str) and _ID_RE.fullmatch(term_id.strip())):
            continue
        term_id = term_id.strip()
        if not (isinstance(name, str) and name.strip()):
            continue
        name = name.strip()
        match = _TERM_NAME_RE.fullmatch(name)
        if not match:
            continue
        en_part = match.group(1).strip()
        zh_part = match.group(2).strip()
        if not (en_part and zh_part and re.search(r"[A-Za-z0-9]", en_part)):
            continue
        if not (isinstance(reason, str) and reason.strip()):
            continue
        reason = reason.strip()

        en_prefix = en_part.lower()
        if (
            term_id.lower() in seen_ids
            or name.lower() in seen_names
            or en_prefix in seen_prefixes
        ):
            continue
        seen_ids.add(term_id.lower())
        seen_names.add(name.lower())
        seen_prefixes.add(en_prefix)
        accepted.append(
            {
                "id": term_id,
                "name": name,
                "reason": reason,
            }
        )
    return accepted


def filter_compare(rows: object, companies: list[dict]) -> list[dict]:
    """檢查並過濾同類比較名單建議。"""
    if not isinstance(rows, list):
        return []
    idx = _index_tools(companies)
    apps_by_id = idx["apps_by_id"]
    compare_ids = idx["compare_ids"]
    compare_names = idx["compare_names"]
    compare_by_type = idx["compare_by_type"]
    compare_counts = {t: len(apps) for t, apps in compare_by_type.items()}

    used_app_ids: set[str] = set()
    used_target_ids: set[str] = set()
    accepted: list[dict] = []

    for row in rows:
        if not isinstance(row, dict):
            continue
        action = row.get("action")
        app_type = row.get("type")
        app_id = row.get("app_id")
        name = row.get("name")
        target_id = row.get("target_id")
        mentions = row.get("mentions")
        reason = row.get("reason")

        if action not in ("add", "replace"):
            continue
        if app_type not in APP_TYPES:
            continue
        if not (isinstance(app_id, str) and _ID_RE.fullmatch(app_id.strip())):
            continue
        app_id = app_id.strip()
        if not (isinstance(name, str) and name.strip()):
            continue
        name = name.strip()
        if not (
            isinstance(mentions, int)
            and not isinstance(mentions, bool)
            and mentions >= 1
        ):
            continue
        if not (isinstance(reason, str) and reason.strip()):
            continue
        reason = reason.strip()

        app_id_key = app_id.lower()
        if app_id_key in used_app_ids:
            continue
        if app_id_key in compare_ids:
            continue
        if app_id_key in apps_by_id:
            if apps_by_id[app_id_key]["type"] != app_type:
                continue
            name = apps_by_id[app_id_key]["name"]
        elif name.lower() in compare_names:
            continue

        if action == "add":
            if compare_counts[app_type] >= MAX_COMPARE_PER_TYPE:
                continue
            compare_counts[app_type] += 1
            used_app_ids.add(app_id_key)
            accepted.append(
                {
                    "action": "add",
                    "type": app_type,
                    "app_id": app_id,
                    "name": name,
                    "mentions": mentions,
                    "reason": reason,
                    "in_list": app_id_key in apps_by_id,
                }
            )
        else:  # replace
            if not (isinstance(target_id, str) and target_id.strip()):
                continue
            target_id = target_id.strip()
            target_key = target_id.lower()
            if target_key == app_id_key or target_key in used_target_ids:
                continue
            target_info = compare_by_type[app_type].get(target_key)
            if not target_info:
                continue
            used_app_ids.add(app_id_key)
            used_target_ids.add(target_key)
            accepted.append(
                {
                    "action": "replace",
                    "type": app_type,
                    "app_id": app_id,
                    "name": name,
                    "target_id": target_info["id"],
                    "target_name": target_info["name"],
                    "mentions": mentions,
                    "reason": reason,
                }
            )
    return accepted


def _tools_payload(companies: list[dict]) -> str:
    idx = _index_tools(companies)
    summary = {
        "compare_count_by_type": {
            t: len(apps) for t, apps in idx["compare_by_type"].items()
        },
        "companies": [
            {
                "id": c.get("id"),
                "brand": c.get("brand"),
                "company": c.get("company"),
                "apps": [
                    {
                        "id": a.get("id"),
                        "name": a.get("name"),
                        "type": a.get("type"),
                        "compare": bool(a.get("compare")),
                    }
                    for a in (c.get("apps") or [])
                    if isinstance(a, dict)
                ],
            }
            for c in companies
            if isinstance(c, dict)
        ],
    }
    return json.dumps(summary, ensure_ascii=False, indent=1)


def _terms_payload(terms: list[dict]) -> str:
    rows = [
        {"id": t.get("id"), "name": t.get("name")}
        for t in terms
        if isinstance(t, dict)
    ]
    return json.dumps(rows, ensure_ascii=False, indent=1)


def _prompt() -> str:
    """讀取 prompts/propose.md 的「## 提議」段落。"""
    text = PROMPT_PATH.read_text(encoding="utf-8")
    match = re.search(r"^## 提議\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not match:
        raise RuntimeError(f"{PROMPT_PATH} 沒有「## 提議」段落")
    return match.group(1).strip()


def _fill(template: str, values: dict[str, str]) -> str:
    return _PLACEHOLDER.sub(lambda m: values[m.group(1)], template)


def format_issue_body(
    week: str,
    apps: list[dict],
    terms: list[dict],
    compare: list[dict],
) -> str:
    """產生給擁有者勾選與後續開 PR 用的繁體中文 Markdown issue 內文。"""
    sections: list[str] = [
        f"從 {week} 過去的每日精選整理出以下清單提議。請勾選要採納的提議，完成後移除 `needs-owner` 標記，後續將依勾選結果開 PR 更新清單。"
    ]

    if apps:
        lines = [
            "## 產品提議（`config/tools.yaml`）",
            "",
            "從過去 7 天的每日精選找到以下新產品：",
            "",
        ]
        for app in apps:
            type_label = APP_TYPE_LABELS[app["type"]]
            pricing_label = PRICING_LABELS[app["pricing"]]
            platforms_label = "、".join(
                f"{PLATFORM_LABELS[p]}（`{p}`）" for p in app["platforms"]
            )
            lines.extend(
                [
                    f"- [ ] **{app['name']}**（id: `{app['id']}`）",
                    f"  - 公司：{app['company']}",
                    f"  - 產品類型：{type_label}（`{app['type']}`）",
                    f"  - 價格：{pricing_label}（`{app['pricing']}`）",
                    f"  - 在哪裡用：{platforms_label}",
                    f"  - 理由：{app['reason']}",
                ]
            )
        sections.append("\n".join(lines))

    if terms:
        lines = [
            "## 術語提議（`config/terms.yaml`）",
            "",
            "從過去 7 天的每日精選找到以下值得解釋的新名詞：",
            "",
        ]
        for term in terms:
            lines.extend(
                [
                    f"- [ ] **{term['name']}**（id: `{term['id']}`）",
                    f"  - 理由：{term['reason']}",
                ]
            )
        sections.append("\n".join(lines))

    if compare:
        lines = [
            "## 同類比較名單建議（`config/tools.yaml` `compare`）",
            "",
            "依過去 30 天每日精選被提到的次數整理：",
            "",
        ]
        for item in compare:
            type_label = APP_TYPE_LABELS[item["type"]]
            if item["action"] == "add":
                lines.append(
                    f"- [ ] **加入比較**｜{type_label}（`{item['type']}`）："
                    f"**{item['name']}**（id: `{item['app_id']}`，過去 30 天提到 {item['mentions']} 次）"
                    + ("" if item.get("in_list", True) else "（尚未在各家 AI 清單，要和產品一起加入）")
                )
            else:
                lines.append(
                    f"- [ ] **替換比較**｜{type_label}（`{item['type']}`）："
                    f"以 **{item['name']}**（id: `{item['app_id']}`，過去 30 天提到 {item['mentions']} 次）"
                    f"替換 **{item['target_name']}**（id: `{item['target_id']}`）"
                )
            lines.append(f"  - 理由：{item['reason']}")
        sections.append("\n".join(lines))

    return "\n\n".join(sections) + "\n"


def propose(
    *,
    brief_dir: pathlib.Path = DEFAULT_BRIEF_DIR,
    tools_path: pathlib.Path = DEFAULT_TOOLS,
    terms_path: pathlib.Path = DEFAULT_TERMS,
    now: dt.datetime | None = None,
) -> ProposalResult | None:
    """從每日精選與現有清單產生每週提議；沒有資料或沒有有效提議時回傳 None。"""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    today_tw = now.astimezone(TW).date()
    week = iso_week(today_tw)

    items_7d, items_30d = load_briefs(brief_dir, today_tw)
    if not items_30d:
        log.info("過去 30 天沒有每日精選新聞條目，結束")
        return None

    companies = load_tools(tools_path)
    terms_list = load_terms(terms_path)

    prompt = _fill(
        _prompt(),
        {
            "date": today_tw.isoformat(),
            "existing_tools": _tools_payload(companies),
            "existing_terms": _terms_payload(terms_list),
            "briefs_7d": json.dumps(items_7d, ensure_ascii=False, indent=1),
            "briefs_30d": json.dumps(items_30d, ensure_ascii=False, indent=1),
        },
    )
    reply = gemini.generate_json(prompt, schema=RESPONSE_SCHEMA, temperature=0.2)
    if not isinstance(reply, dict):
        raise gemini.GeminiError("每週提議的回覆格式不對")

    apps = filter_apps(reply.get("apps"), companies) if items_7d else []
    terms = filter_terms(reply.get("terms"), terms_list) if items_7d else []
    compare = filter_compare(reply.get("compare"), companies)

    if not apps and not terms and not compare:
        log.info("過濾後沒有有效的清單提議")
        return None

    title = f"Weekly list proposals ({week})"
    body = format_issue_body(week, apps, terms, compare)
    log.info(
        "產生 %s 清單提議：產品 %d、術語 %d、同類比較 %d",
        week,
        len(apps),
        len(terms),
        len(compare),
    )
    return ProposalResult(
        week=week,
        title=title,
        body=body,
        apps=apps,
        terms=terms,
        compare=compare,
    )


def _github_headers(token: str) -> dict:
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }


def find_existing_issue(title: str, *, repo: str = DEFAULT_REPO) -> dict | None:
    """找標題完全相同的清單提議 issue（開著或已關都算），避免同一週重跑時再開一張。"""
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        raise RuntimeError("沒有設定環境變數 GITHUB_TOKEN")
    url = f"{GITHUB_API_BASE}/repos/{repo}/issues"
    params = {"state": "all", "labels": "proposal", "per_page": 100}
    try:
        resp = _session.get(url, headers=_github_headers(token), params=params, timeout=TIMEOUT)
    except requests.RequestException as e:
        raise RuntimeError(f"呼叫 GitHub API 失敗（{type(e).__name__}）") from None
    if resp.status_code != 200:
        raise RuntimeError(f"GitHub API 回覆錯誤 {resp.status_code}")
    try:
        rows = resp.json()
    except ValueError:
        return None
    for row in rows if isinstance(rows, list) else []:
        if isinstance(row, dict) and row.get("title") == title and "pull_request" not in row:
            return row
    return None


def create_github_issue(
    title: str,
    body: str,
    *,
    repo: str = DEFAULT_REPO,
    labels: list[str] | None = None,
) -> dict:
    """呼叫 GitHub REST API 建立清單提議 issue。"""
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        raise RuntimeError("沒有設定環境變數 GITHUB_TOKEN")

    url = f"{GITHUB_API_BASE}/repos/{repo}/issues"
    headers = _github_headers(token)
    payload = {
        "title": title,
        "body": body,
        "labels": labels if labels is not None else ["proposal", "needs-owner"],
    }
    try:
        resp = _session.post(url, headers=headers, json=payload, timeout=TIMEOUT)
    except requests.RequestException as e:
        raise RuntimeError(f"呼叫 GitHub API 失敗（{type(e).__name__}）") from None

    if resp.status_code not in (200, 201):
        msg = ""
        try:
            err = resp.json()
            if isinstance(err, dict):
                msg = str(err.get("message", ""))[:300]
        except ValueError:
            msg = ""
        msg = msg.replace(token, "***")
        gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if gemini_key:
            msg = msg.replace(gemini_key, "***")
        raise RuntimeError(f"GitHub API 回覆錯誤 {resp.status_code}：{msg}")

    try:
        data = resp.json()
        return data if isinstance(data, dict) else {}
    except ValueError:
        return {}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        description="Propose weekly additions to Maker List and Term List."
    )
    p.add_argument(
        "--brief-dir", default=str(DEFAULT_BRIEF_DIR), help="每日精選資料夾路徑"
    )
    p.add_argument(
        "--tools", default=str(DEFAULT_TOOLS), help="各家 AI 清單路徑"
    )
    p.add_argument(
        "--terms", default=str(DEFAULT_TERMS), help="術語清單路徑"
    )
    p.add_argument(
        "--now", help="現在時間（ISO 8601），測試用；預設是目前時間"
    )
    p.add_argument(
        "--repo",
        help=f"GitHub repo（owner/name）；預設讀 GITHUB_REPOSITORY 或 {DEFAULT_REPO}",
    )
    p.add_argument(
        "--dry-run",
        action="store_true",
        help="印出擬開出的標題與內文，不呼叫 GitHub API",
    )
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    now = dt.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else None
    repo = (args.repo or os.environ.get("GITHUB_REPOSITORY", "")).strip() or DEFAULT_REPO

    result = propose(
        brief_dir=pathlib.Path(args.brief_dir),
        tools_path=pathlib.Path(args.tools),
        terms_path=pathlib.Path(args.terms),
        now=now,
    )
    if result is None:
        return 0

    if args.dry_run:
        print(f"# {result.title}\n\n{result.body}", end="")
        return 0

    existing = find_existing_issue(result.title, repo=repo)
    if existing:
        log.info("這週的清單提議已經有 issue #%s，不再開新的", existing.get("number"))
        return 0
    issue = create_github_issue(result.title, result.body, repo=repo)
    log.info(
        "已建立清單提議 issue #%s：%s",
        issue.get("number", "?"),
        issue.get("html_url", ""),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
