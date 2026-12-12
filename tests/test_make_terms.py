"""scripts/make_terms.py 的單元測試：不連網，Gemini 用假的回覆。"""
import datetime as dt
import json
import pathlib
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_terms  # noqa: E402
from lib import gemini  # noqa: E402

NOW = dt.datetime(2026, 12, 13, 23, 50, tzinfo=dt.timezone.utc)
SCHEMA = json.loads((ROOT / "schemas" / "terms.schema.json").read_text(encoding="utf-8"))
SEED_PATH = ROOT / "data" / "seed" / "terms" / "latest.json"
TERMS_YAML = ROOT / "config" / "terms.yaml"


def text(s):
    return {"zh": f"{s} 中文", "en": f"{s} English"}


def term_entry(term_id, name, *, is_new=False, label=None):
    lbl = label or term_id
    return {
        "id": term_id,
        "name": name,
        "what": text(f"{lbl} what"),
        "who": text(f"{lbl} who"),
        "example": text(f"{lbl} example"),
        "is_new": is_new,
    }


def gen_row(term_id, label=None):
    lbl = label or term_id
    return {
        "id": term_id,
        "what": text(f"{lbl} what"),
        "who": text(f"{lbl} who"),
        "example": text(f"{lbl} example"),
    }


@pytest.fixture
def fake_gemini(monkeypatch):
    calls = []

    def install(replies):
        queue = list(replies) if isinstance(replies, list) else [replies]

        def gen(prompt, **kwargs):
            calls.append({"prompt": prompt, **kwargs})
            reply = queue.pop(0) if len(queue) > 1 else queue[0]
            if isinstance(reply, Exception):
                raise reply
            return reply

        monkeypatch.setattr(gemini, "generate_json", gen)
        return calls

    return install


def validate_schema(data):
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(data))
    assert errors == []


def test_first_run_reads_seed_with_zero_gemini_calls(fake_gemini, tmp_path):
    calls = fake_gemini([])
    configured = make_terms.load_term_list(TERMS_YAML)
    missing_prev = tmp_path / "does_not_exist.json"

    data = make_terms.make_terms(configured, prev_terms=missing_prev, seed_path=SEED_PATH, now=NOW)
    assert data is not None
    validate_schema(data)
    assert calls == []
    assert data["generated_at"] == "2026-12-13T23:50:00Z"
    assert len(data["terms"]) == len(configured)
    assert all(t["is_new"] is False for t in data["terms"])
    names = [t["name"] for t in data["terms"]]
    assert names == sorted(names, key=str.lower)


def test_new_term_calls_gemini_once_and_runs_content_review(fake_gemini, tmp_path):
    prev_file = tmp_path / "prev.json"
    prev_file.write_text(json.dumps({
        "generated_at": "2026-12-06T23:50:00Z",
        "terms": [
            term_entry("mcp", "MCP（模型上下文協定）", is_new=True, label="old-mcp"),
            term_entry("api", "API（應用程式介面）", is_new=False, label="old-api"),
        ],
    }, ensure_ascii=False), encoding="utf-8")

    # 1st call: generate_json for new term; 2nd call: review_items._review (pass)
    calls = fake_gemini([
        {"terms": [{"id": "rag", "name": "AI 亂改的名稱", **gen_row("rag", "new-rag")}]},
        {"results": [{"id": "rag", "pass": True, "problems": []}]},
    ])

    configured = [
        {"id": "api", "name": "API（應用程式介面）"},
        {"id": "rag", "name": "RAG（檢索增強生成）"},
        {"id": "mcp", "name": "MCP（模型上下文協定）"},
    ]
    data = make_terms.make_terms(configured, prev_terms=prev_file, seed_path=SEED_PATH, now=NOW)
    assert data is not None
    validate_schema(data)

    # 1 次產生 + 1 次審查（只審查新的 rag，不審查舊的 api / mcp）
    assert len(calls) == 2
    gen_prompt = calls[0]["prompt"]
    assert "RAG（檢索增強生成）" in gen_prompt
    assert "{terms}" not in gen_prompt
    assert calls[0]["schema"] is make_terms.RESPONSE_SCHEMA

    review_prompt = calls[1]["prompt"]
    assert "AI 術語" in review_prompt
    assert '"rag"' in review_prompt
    assert '"api"' not in review_prompt
    assert '"mcp"' not in review_prompt

    # 新名詞排在最前 (is_new: True)，舊名詞照 name 英文字母排序 (is_new: False)
    assert [t["id"] for t in data["terms"]] == ["rag", "api", "mcp"]
    by_id = {t["id"]: t for t in data["terms"]}
    assert by_id["rag"]["is_new"] is True
    assert by_id["rag"]["name"] == "RAG（檢索增強生成）"  # 不讓 AI 改寫 name
    assert by_id["api"]["is_new"] is False
    assert by_id["api"]["what"]["zh"] == "old-api what 中文"
    assert by_id["mcp"]["is_new"] is False  # 上週是 true，這週沿用變 false
    assert by_id["mcp"]["what"]["zh"] == "old-mcp what 中文"


def test_review_rewrite_passes_and_failed_term_is_dropped(fake_gemini, caplog):
    prev_data = {
        "generated_at": "2026-12-06T23:50:00Z",
        "terms": [term_entry("api", "API（應用程式介面）", label="existing-api")],
    }
    configured = [
        {"id": "api", "name": "API（應用程式介面）"},
        {"id": "rag", "name": "RAG（檢索增強生成）"},
        {"id": "vibe-coding", "name": "Vibe Coding（氛圍寫程式）"},
    ]
    calls = fake_gemini([
        # 1. 產生兩個新術語
        {"terms": [gen_row("rag", "draft-rag"), gen_row("vibe-coding", "draft-vibe")]},
        # 2. 初審：兩個都沒過
        {"results": [
            {"id": "rag", "pass": False, "problems": ["不夠白話"]},
            {"id": "vibe-coding", "pass": False, "problems": ["中英文不一致"]},
        ]},
        # 3. 重寫：rag 改好了（就算 AI 試圖塞 name 也不該蓋掉），vibe-coding 還是有問題
        {"items": [
            {"id": "rag", "name": "被亂改的 RAG", **gen_row("rag", "rewritten-rag"), "is_new": False},
            {"id": "vibe-coding", **gen_row("vibe-coding", "rewritten-vibe"), "is_new": True},
        ]},
        # 4. 再審：rag 通過，vibe-coding 仍不通過
        {"results": [
            {"id": "rag", "pass": True, "problems": []},
            {"id": "vibe-coding", "pass": False, "problems": ["仍有問題"]},
        ]},
    ])

    data = make_terms.make_terms(configured, prev_terms=prev_data, seed_path=SEED_PATH, now=NOW)
    assert data is not None
    validate_schema(data)
    assert len(calls) == 4
    assert [t["id"] for t in data["terms"]] == ["rag", "api"]
    assert data["terms"][0]["name"] == "RAG（檢索增強生成）"
    assert data["terms"][0]["what"]["zh"] == "rewritten-rag what 中文"
    assert data["terms"][0]["is_new"] is True
    assert "vibe-coding" in caplog.text


def test_quota_exhausted_propagates(fake_gemini):
    prev_data = {"generated_at": "2026-12-06T23:50:00Z", "terms": []}
    configured = [{"id": "rag", "name": "RAG（檢索增強生成）"}]

    fake_gemini(gemini.QuotaExhaustedError("daily quota"))
    with pytest.raises(gemini.QuotaExhaustedError):
        make_terms.make_terms(configured, prev_terms=prev_data, seed_path=SEED_PATH, now=NOW)

    # 內容審查階段遇到 QuotaExhaustedError 也要往外丟
    fake_gemini([
        {"terms": [gen_row("rag")]},
        gemini.QuotaExhaustedError("daily quota in review"),
    ])
    with pytest.raises(gemini.QuotaExhaustedError):
        make_terms.make_terms(configured, prev_terms=prev_data, seed_path=SEED_PATH, now=NOW)


def test_removed_terms_are_excluded_and_empty_returns_none(fake_gemini, tmp_path):
    calls = fake_gemini([])
    prev_data = {
        "generated_at": "2026-12-06T23:50:00Z",
        "terms": [
            term_entry("api", "API（應用程式介面）"),
            term_entry("old-term", "Old Term（舊名詞）"),
        ],
    }
    data = make_terms.make_terms(
        [{"id": "api", "name": "API（應用程式介面）"}],
        prev_terms=prev_data,
        seed_path=SEED_PATH,
        now=NOW,
    )
    assert data is not None
    assert [t["id"] for t in data["terms"]] == ["api"]
    assert calls == []

    # 清單為空或新術語全被拿掉時回傳 None
    assert make_terms.make_terms([], prev_terms=prev_data, seed_path=SEED_PATH, now=NOW) is None
    fake_gemini([
        {"terms": [gen_row("bad")]},
        {"results": [{"id": "bad", "pass": False, "problems": ["錯"]}]},
        {"items": []},
    ])
    assert make_terms.make_terms(
        [{"id": "bad", "name": "Bad（壞名詞）"}],
        prev_terms={"terms": []},
        seed_path=tmp_path / "no_seed.json",
        now=NOW,
    ) is None


def test_cli_writes_output(fake_gemini, tmp_path):
    fake_gemini([
        {"terms": [gen_row("rag", "cli-rag")]},
        {"results": [{"id": "rag", "pass": True, "problems": []}]},
    ])
    terms_yaml = tmp_path / "terms.yaml"
    terms_yaml.write_text(
        'terms:\n  - {id: api, name: "API（應用程式介面）"}\n  - {id: rag, name: "RAG（檢索增強生成）"}\n',
        encoding="utf-8",
    )
    out = tmp_path / "out" / "latest.json"
    code = make_terms.main([
        "--terms", str(terms_yaml),
        "--prev", str(tmp_path / "missing_prev.json"),
        "--seed", str(SEED_PATH),
        "--now", "2026-12-13T23:50:00Z",
        "-o", str(out),
    ])
    assert code == 0
    data = json.loads(out.read_text(encoding="utf-8"))
    validate_schema(data)
    assert [t["id"] for t in data["terms"]] == ["rag", "api"]
    assert data["terms"][0]["is_new"] is True
    assert data["terms"][1]["is_new"] is False


def test_prompt_section_exists():
    assert "{terms}" in make_terms._prompt()
