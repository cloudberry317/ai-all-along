"""scripts/propose.py 的單元測試：完全離線，Gemini 與 GitHub API 皆使用假回覆。"""
import datetime as dt
import json
import pathlib
import sys

import pytest
import requests

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import propose  # noqa: E402
from lib import gemini  # noqa: E402

# 台灣時間 2026-12-12 07:00（UTC 前一天 23:00，ISO 週次 2026-W50）
NOW = dt.datetime(2026, 12, 11, 23, 0, tzinfo=dt.timezone.utc)
NOW_ISO = "2026-12-11T23:00:00Z"

FORBIDDEN_WORDS = [
    "工具",
    "服務",
    "工具提議",
    "工具清單",
    "工具類別",
    "產品分類",
    "評測",
    "專業術語",
    "日報",
    "廠商",
    "LLM",
]


def _write_brief(brief_dir: pathlib.Path, date_str: str, items: list[dict]) -> None:
    brief_dir.mkdir(parents=True, exist_ok=True)
    payload = {
        "date": date_str,
        "generated_at": f"{date_str}T00:00:00Z",
        "items": items,
    }
    (brief_dir / f"{date_str}.json").write_text(
        json.dumps(payload, ensure_ascii=False), encoding="utf-8"
    )


def _brief_item(item_id: str, title: str, summary: str = "摘要 {x}") -> dict:
    return {
        "id": item_id,
        "category": "products",
        "title": {"zh": title, "en": title},
        "teaser": {"zh": f"{title} 亮點", "en": f"{title} teaser"},
        "summary": {"zh": summary, "en": summary},
        "url": "https://example.com/news",
        "source": "openai",
    }


@pytest.fixture
def fake_gemini(monkeypatch):
    calls = []

    def install(reply):
        def gen(prompt, **kwargs):
            calls.append({"prompt": prompt, **kwargs})
            if isinstance(reply, Exception):
                raise reply
            return reply

        monkeypatch.setattr(gemini, "generate_json", gen)
        return calls

    return install


class FakeResponse:
    def __init__(self, status_code: int, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


@pytest.fixture
def fake_github(monkeypatch):
    posts = []

    def install(response=None, exc=None, existing=None):
        class FakeSession:
            def get(self, url, headers=None, params=None, timeout=None):
                return FakeResponse(200, existing or [])

            def post(self, url, headers=None, json=None, timeout=None):
                posts.append(
                    {
                        "url": url,
                        "headers": headers,
                        "json": json,
                        "timeout": timeout,
                    }
                )
                if exc is not None:
                    raise exc
                return response

        monkeypatch.setattr(propose, "_session", FakeSession())
        return posts

    return install


def test_date_filtering_7d_and_30d_and_skips_unrelated(tmp_path):
    brief_dir = tmp_path / "brief"
    # 台灣今天為 2026-12-12
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-0", "Day0 {placeholder}")])
    _write_brief(brief_dir, "2026-12-06", [_brief_item("i-6", "Day6")])     # delta=6 -> 7d & 30d
    _write_brief(brief_dir, "2026-12-05", [_brief_item("i-7", "Day7")])     # delta=7 -> 30d only
    _write_brief(brief_dir, "2026-11-13", [_brief_item("i-29", "Day29")])   # delta=29 -> 30d only
    _write_brief(brief_dir, "2026-11-12", [_brief_item("i-30", "Day30")])   # delta=30 -> 排除
    _write_brief(brief_dir, "2026-12-13", [_brief_item("i-fut", "Future")]) # 未來 -> 排除

    # 應跳過的檔案
    (brief_dir / "latest.json").write_text(
        json.dumps({"date": "2026-12-12", "items": [_brief_item("i-lat", "Latest")]}),
        encoding="utf-8",
    )
    (brief_dir / "notes.txt").write_text("ignore", encoding="utf-8")
    (brief_dir / "2026-13-99.json").write_text("{}", encoding="utf-8")
    (brief_dir / "2026-12-10.json").write_text("{broken json", encoding="utf-8")
    (brief_dir / "2026-12-09.json").write_text(json.dumps({"items": "bad"}), encoding="utf-8")

    items_7d, items_30d = propose.load_briefs(brief_dir, dt.date(2026, 12, 12))
    assert [x["id"] for x in items_7d] == ["i-0", "i-6"]
    assert [x["id"] for x in items_30d] == ["i-0", "i-6", "i-7", "i-29"]


def test_missing_or_empty_brief_dir_skips_gemini_and_github(
    tmp_path, fake_gemini, fake_github
):
    calls = fake_gemini({"apps": [], "terms": [], "compare": []})
    posts = fake_github(FakeResponse(201, {"number": 1}))

    # 目錄不存在
    rc = propose.main(
        [
            "--brief-dir",
            str(tmp_path / "nonexistent"),
            "--tools",
            str(ROOT / "config" / "tools.yaml"),
            "--terms",
            str(ROOT / "config" / "terms.yaml"),
            "--now",
            NOW_ISO,
        ]
    )
    assert rc == 0
    assert calls == []
    assert posts == []

    # 目錄存在但只有 latest.json 或過期資料
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-10-01", [_brief_item("old-1", "Old")])
    (brief_dir / "latest.json").write_text(
        json.dumps({"items": [_brief_item("lat-1", "Latest")]}), encoding="utf-8"
    )
    rc2 = propose.main(
        [
            "--brief-dir",
            str(brief_dir),
            "--tools",
            str(ROOT / "config" / "tools.yaml"),
            "--terms",
            str(ROOT / "config" / "terms.yaml"),
            "--now",
            NOW_ISO,
        ]
    )
    assert rc2 == 0
    assert calls == []
    assert posts == []


def test_renamed_app_is_known_by_either_name():
    idx = propose._index_tools(propose.load_tools(ROOT / "config" / "tools.yaml"))
    for key in ("existing_names", "compare_names"):
        assert {"notebooklm", "gemini notebook", "claude code"} <= idx[key]


def test_filter_apps_and_terms_dedup_and_validation():
    companies = propose.load_tools(ROOT / "config" / "tools.yaml")
    terms = propose.load_terms(ROOT / "config" / "terms.yaml")

    raw_apps = [
        # 已存在於 config/tools.yaml（id 與 name 不分大小寫）
        {
            "id": "Claude-Code",
            "name": "New Name",
            "company": "Anthropic",
            "type": "coding",
            "pricing": "paid",
            "platforms": ["desktop"],
            "reason": "重複 id",
        },
        {
            "id": "new-id",
            "name": "claude code",
            "company": "Anthropic",
            "type": "coding",
            "pricing": "paid",
            "platforms": ["desktop"],
            "reason": "重複 name",
        },
        # 欄位不合法
        {
            "id": "Bad_ID",
            "name": "Bad",
            "company": "X",
            "type": "coding",
            "pricing": "free",
            "platforms": ["web"],
            "reason": "id 不合格式",
        },
        {
            "id": "bad-type",
            "name": "BadType",
            "company": "X",
            "type": "unknown",
            "pricing": "free",
            "platforms": ["web"],
            "reason": "type 不對",
        },
        {
            "id": "bad-price",
            "name": "BadPrice",
            "company": "X",
            "type": "chat",
            "pricing": "freemium",
            "platforms": ["web"],
            "reason": "pricing 不對",
        },
        {
            "id": "bad-plat",
            "name": "BadPlat",
            "company": "X",
            "type": "chat",
            "pricing": "free",
            "platforms": ["web", "api"],
            "reason": "含不合法 platform",
        },
        {
            "id": "empty-plat",
            "name": "EmptyPlat",
            "company": "X",
            "type": "chat",
            "pricing": "free",
            "platforms": [],
            "reason": "空 platforms",
        },
        {
            "id": "no-reason",
            "name": "NoReason",
            "company": "X",
            "type": "chat",
            "pricing": "free",
            "platforms": ["web"],
            "reason": "   ",
        },
        # 合法（含 platforms 去重）
        {
            "id": "cursor",
            "name": "Cursor",
            "company": "Anysphere",
            "type": "coding",
            "pricing": "paid",
            "platforms": ["desktop", "desktop", "web"],
            "reason": "本週多則新聞提到程式碼編輯體驗更新。",
        },
        # 同批重複
        {
            "id": "cursor",
            "name": "Cursor 2",
            "company": "Anysphere",
            "type": "coding",
            "pricing": "paid",
            "platforms": ["desktop"],
            "reason": "重複",
        },
    ]
    apps = propose.filter_apps(raw_apps, companies)
    assert len(apps) == 1
    assert apps[0]["id"] == "cursor"
    assert apps[0]["platforms"] == ["desktop", "web"]

    raw_terms = [
        # 已存在（id、name、英文前綴不分大小寫）
        {"id": "mcp", "name": "MCP（其他譯名）", "reason": "id 重複"},
        {"id": "model-context", "name": "mcp（模型內容協定）", "reason": "英文前綴重複"},
        {"id": "cw-2", "name": "context window（上下文長度）", "reason": "前綴重複"},
        # 格式不合「英文（中文）」
        {"id": "rag", "name": "RAG (檢索增強生成)", "reason": "用了半形括號"},
        {"id": "rag2", "name": "RAG（）", "reason": "中文空白"},
        {"id": "rag3", "name": "檢索增強生成", "reason": "沒有英文與括號"},
        {"id": "rag4", "name": "RAG（檢索增強生成）", "reason": "  "},
        # 合法
        {"id": "rag", "name": "RAG（檢索增強生成）", "reason": "多則新聞提到企業搜尋架構。"},
        {"id": "rag-dup", "name": "rag（檢索增強生成2）", "reason": "同批前綴重複"},
    ]
    filtered_terms = propose.filter_terms(raw_terms, terms)
    assert len(filtered_terms) == 1
    assert filtered_terms[0]["id"] == "rag"
    assert filtered_terms[0]["name"] == "RAG（檢索增強生成）"


def test_filter_compare_add_and_replace_rules():
    companies = propose.load_tools(ROOT / "config" / "tools.yaml")
    # config/tools.yaml 現況：chat=4 個, coding=4 個, assistant=2 個, research=2 個, work=0 個, creative=0 個
    raw_compare = [
        # chat 已滿 4 個，不可純 add
        {
            "action": "add",
            "type": "chat",
            "app_id": "deepseek-chat",
            "name": "DeepSeek",
            "mentions": 6,
            "reason": "近期常被提到",
        },
        # assistant 的 meta-ai 已是 compare: true，不可重複 add
        {
            "action": "add",
            "type": "assistant",
            "app_id": "meta-ai",
            "name": "Meta AI",
            "mentions": 4,
            "reason": "已在名單內",
        },
        # mentions = 0 不可建議
        {
            "action": "add",
            "type": "creative",
            "app_id": "sora",
            "name": "Sora",
            "mentions": 0,
            "reason": "沒提到",
        },
        # mentions 是 bool 不可接受
        {
            "action": "add",
            "type": "creative",
            "app_id": "sora",
            "name": "Sora",
            "mentions": True,
            "reason": "bool",
        },
        # replace：target_id 不在 compare: true 名單內
        {
            "action": "replace",
            "type": "chat",
            "app_id": "new-chat",
            "name": "New Chat",
            "target_id": "deepseek-chat",
            "mentions": 5,
            "reason": "取代非 compare 產品",
        },
        # replace：target_id 屬於 chat 不是 coding
        {
            "action": "replace",
            "type": "coding",
            "app_id": "cursor",
            "name": "Cursor",
            "target_id": "grok-app",
            "mentions": 5,
            "reason": "跨類型目標",
        },
        # replace：缺理由
        {
            "action": "replace",
            "type": "chat",
            "app_id": "deepseek-chat",
            "name": "DeepSeek",
            "target_id": "grok-app",
            "mentions": 5,
            "reason": "",
        },
        # replace：新產品已是 compare: true
        {
            "action": "replace",
            "type": "chat",
            "app_id": "claude",
            "name": "Claude",
            "target_id": "grok-app",
            "mentions": 5,
            "reason": "新產品已在比較名單",
        },
        # 合法 add（creative 目前 0 個）
        {
            "action": "add",
            "type": "creative",
            "app_id": "sora",
            "name": "Sora",
            "mentions": 3,
            "reason": "過去 30 天多次出現在每日精選。",
        },
        # 合法 replace（chat 已滿 4 個，替換 grok-app）
        {
            "action": "replace",
            "type": "chat",
            "app_id": "deepseek-chat",
            "name": "DeepSeek",
            "target_id": "grok-app",
            "mentions": 8,
            "reason": "過去 30 天被提到 8 次，高於目前名單內的 Grok。",
        },
        # 測試上限：assistant 目前已有 2 個，再加 3 個只能進 2 個
        {
            "action": "add",
            "type": "assistant",
            "app_id": "assist-a",
            "name": "Assist A",
            "mentions": 2,
            "reason": "加入 1",
        },
        {
            "action": "add",
            "type": "assistant",
            "app_id": "assist-b",
            "name": "Assist B",
            "mentions": 2,
            "reason": "加入 2",
        },
        {
            "action": "add",
            "type": "assistant",
            "app_id": "assist-c",
            "name": "Assist C",
            "mentions": 2,
            "reason": "超過 4 個上限",
        },
    ]

    result = propose.filter_compare(raw_compare, companies)
    assert [(r["action"], r["app_id"]) for r in result] == [
        ("add", "sora"),
        ("replace", "deepseek-chat"),
        ("add", "assist-a"),
        ("add", "assist-b"),
    ]
    assert result[1]["target_id"] == "grok-app"
    assert result[1]["target_name"] == "Grok"


def test_opens_github_issue_with_valid_proposals(
    tmp_path, monkeypatch, fake_gemini, fake_github
):
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-1", "Cursor {v2}")])

    fake_gemini(
        {
            "apps": [
                {
                    "id": "cursor",
                    "name": "Cursor",
                    "company": "Anysphere",
                    "type": "coding",
                    "pricing": "paid",
                    "platforms": ["desktop"],
                    "reason": "本週推出新功能。",
                }
            ],
            "terms": [
                {
                    "id": "rag",
                    "name": "RAG（檢索增強生成）",
                    "reason": "多則新聞提到這項做法。",
                }
            ],
            "compare": [
                {
                    "action": "add",
                    "type": "creative",
                    "app_id": "sora",
                    "name": "Sora",
                    "mentions": 4,
                    "reason": "過去 30 天被提到 4 次。",
                },
                {
                    "action": "replace",
                    "type": "chat",
                    "app_id": "deepseek-chat",
                    "name": "DeepSeek",
                    "target_id": "grok-app",
                    "mentions": 7,
                    "reason": "過去 30 天被提到次數更多。",
                },
            ],
        }
    )
    posts = fake_github(
        FakeResponse(
            201,
            {"number": 99, "html_url": "https://github.com/o/r/issues/99"},
        )
    )
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_secret_token_123")
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo-test")

    rc = propose.main(
        [
            "--brief-dir",
            str(brief_dir),
            "--tools",
            str(ROOT / "config" / "tools.yaml"),
            "--terms",
            str(ROOT / "config" / "terms.yaml"),
            "--now",
            NOW_ISO,
        ]
    )
    assert rc == 0
    assert len(posts) == 1
    req = posts[0]
    assert req["url"] == "https://api.github.com/repos/owner/repo-test/issues"
    assert req["headers"]["Authorization"] == "Bearer ghp_secret_token_123"
    assert req["headers"]["Accept"] == "application/vnd.github+json"
    assert req["headers"]["X-GitHub-Api-Version"] == "2022-11-28"

    payload = req["json"]
    assert payload["title"] == "Weekly list proposals (2026-W50)"
    assert payload["labels"] == ["proposal", "needs-owner"]

    body = payload["body"]
    assert "- [ ] **Cursor**（id: `cursor`）" in body
    assert "- [ ] **RAG（檢索增強生成）**（id: `rag`）" in body
    assert "- [ ] **加入比較**" in body
    assert "- [ ] **替換比較**" in body
    assert "產品提議" in body and "術語提議" in body and "同類比較" in body
    for bad in FORBIDDEN_WORDS:
        assert bad not in body


def test_all_filtered_or_empty_reply_does_not_open_issue(
    tmp_path, fake_gemini, fake_github
):
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-1", "News")])

    fake_gemini(
        {
            "apps": [
                {
                    "id": "claude",
                    "name": "Claude",
                    "company": "Anthropic",
                    "type": "chat",
                    "pricing": "free",
                    "platforms": ["web"],
                    "reason": "已存在",
                }
            ],
            "terms": [],
            "compare": [],
        }
    )
    posts = fake_github(FakeResponse(201, {"number": 1}))

    rc = propose.main(
        [
            "--brief-dir",
            str(brief_dir),
            "--tools",
            str(ROOT / "config" / "tools.yaml"),
            "--terms",
            str(ROOT / "config" / "terms.yaml"),
            "--now",
            NOW_ISO,
        ]
    )
    assert rc == 0
    assert posts == []


def test_quota_error_and_gemini_error_propagate(tmp_path, fake_gemini):
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-1", "News")])

    fake_gemini(gemini.QuotaExhaustedError("daily quota"))
    with pytest.raises(gemini.QuotaExhaustedError):
        propose.propose(
            brief_dir=brief_dir,
            tools_path=ROOT / "config" / "tools.yaml",
            terms_path=ROOT / "config" / "terms.yaml",
            now=NOW,
        )

    fake_gemini(["not", "a", "dict"])
    with pytest.raises(gemini.GeminiError):
        propose.propose(
            brief_dir=brief_dir,
            tools_path=ROOT / "config" / "tools.yaml",
            terms_path=ROOT / "config" / "terms.yaml",
            now=NOW,
        )


def test_missing_token_and_github_errors_do_not_leak_secrets(
    tmp_path, monkeypatch, fake_gemini, fake_github
):
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-1", "News")])

    fake_gemini(
        {
            "apps": [],
            "terms": [
                {
                    "id": "rag",
                    "name": "RAG（檢索增強生成）",
                    "reason": "本週新聞提到。",
                }
            ],
            "compare": [],
        }
    )
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    with pytest.raises(RuntimeError, match="GITHUB_TOKEN"):
        propose.main(
            [
                "--brief-dir",
                str(brief_dir),
                "--tools",
                str(ROOT / "config" / "tools.yaml"),
                "--terms",
                str(ROOT / "config" / "terms.yaml"),
                "--now",
                NOW_ISO,
            ]
        )

    secret_gh = "ghp_TOPSECRET_XYZ"
    secret_gem = "AIza_GEMINI_SECRET"
    monkeypatch.setenv("GITHUB_TOKEN", secret_gh)
    monkeypatch.setenv("GEMINI_API_KEY", secret_gem)

    fake_github(
        FakeResponse(403, {"message": f"Bad token {secret_gh} / {secret_gem}"})
    )
    with pytest.raises(RuntimeError) as exc_info:
        propose.main(
            [
                "--brief-dir",
                str(brief_dir),
                "--tools",
                str(ROOT / "config" / "tools.yaml"),
                "--terms",
                str(ROOT / "config" / "terms.yaml"),
                "--now",
                NOW_ISO,
            ]
        )
    assert "403" in str(exc_info.value)
    assert secret_gh not in str(exc_info.value)
    assert secret_gem not in str(exc_info.value)

    fake_github(FakeResponse(500, ValueError("non-json")))
    with pytest.raises(RuntimeError, match="500"):
        propose.create_github_issue("t", "b", repo="o/r")

    fake_github(exc=requests.RequestException("network boom"))
    with pytest.raises(RuntimeError, match="RequestException"):
        propose.create_github_issue("t", "b", repo="o/r")


def test_dry_run_prints_without_calling_github(
    tmp_path, monkeypatch, capsys, fake_gemini, fake_github
):
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-1", "News {braces}")])

    fake_gemini(
        {
            "apps": [],
            "terms": [
                {
                    "id": "rag",
                    "name": "RAG（檢索增強生成）",
                    "reason": "本週新聞提到。",
                }
            ],
            "compare": [],
        }
    )
    posts = fake_github(FakeResponse(201, {"number": 1}))
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)

    rc = propose.main(
        [
            "--brief-dir",
            str(brief_dir),
            "--tools",
            str(ROOT / "config" / "tools.yaml"),
            "--terms",
            str(ROOT / "config" / "terms.yaml"),
            "--now",
            NOW_ISO,
            "--dry-run",
        ]
    )
    assert rc == 0
    assert posts == []
    out = capsys.readouterr().out
    assert "Weekly list proposals (2026-W50)" in out
    assert "- [ ] **RAG（檢索增強生成）**（id: `rag`）" in out


def test_prompt_section_placeholders_and_safe_fill():
    prompt_text = propose._prompt()
    for key in ("date", "briefs_7d", "briefs_30d", "existing_tools", "existing_terms"):
        assert f"{{{key}}}" in prompt_text
    for bad in FORBIDDEN_WORDS:
        assert bad not in prompt_text

    filled = propose._fill(
        prompt_text,
        {
            "date": "2026-12-12",
            "briefs_7d": '{"title": "Test {date} {briefs_30d}"}',
            "briefs_30d": "[]",
            "existing_tools": "{}",
            "existing_terms": "[]",
        },
    )
    assert "Test {date} {briefs_30d}" in filled
    assert "{existing_tools}" not in filled


def test_same_week_issue_already_exists_does_not_open_another(
    tmp_path, monkeypatch, fake_gemini, fake_github
):
    brief_dir = tmp_path / "brief"
    _write_brief(brief_dir, "2026-12-12", [_brief_item("i-1", "Cursor {v2}")])
    fake_gemini({"apps": [{"id": "cursor", "name": "Cursor", "company": "Anysphere", "type": "coding",
                           "pricing": "paid", "platforms": ["desktop"], "reason": "本週推出新功能。"}],
                 "terms": [], "compare": []})
    posts = fake_github(FakeResponse(201, {"number": 2}),
                        existing=[{"number": 1, "title": "Weekly list proposals (2026-W50)"}])
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_x")
    rc = propose.main(["--brief-dir", str(brief_dir), "--tools", str(ROOT / "config" / "tools.yaml"),
                       "--terms", str(ROOT / "config" / "terms.yaml"), "--now", NOW_ISO])
    assert rc == 0
    assert posts == []


def test_compare_add_not_in_list_is_marked():
    item = {"action": "add", "type": "coding", "app_id": "cursor", "name": "Cursor",
            "mentions": 3, "reason": "常被提到。", "in_list": False}
    body = propose.format_issue_body(week="2026-W50", apps=[], terms=[], compare=[item])
    assert "尚未在各家 AI 清單" in body
    body = propose.format_issue_body(week="2026-W50", apps=[], terms=[], compare=[{**item, "in_list": True}])
    assert "尚未在各家 AI 清單" not in body
