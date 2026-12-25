"""scripts/make_terms.py 的單元測試：不連網。"""
import datetime as dt
import json
import pathlib
import sys

from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_terms  # noqa: E402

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


def validate_schema(data):
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(data))
    assert errors == []


def write_terms(path, *entries):
    path.write_text(json.dumps({"generated_at": "2026-12-06T23:50:00Z", "terms": list(entries)}), encoding="utf-8")
    return path


def test_first_run_uses_approved_texts(tmp_path):
    configured = make_terms.load_term_list(TERMS_YAML)
    data = make_terms.make_terms(configured, prev_terms=tmp_path / "missing.json", seed_path=SEED_PATH, now=NOW)
    validate_schema(data)
    assert data["generated_at"] == "2026-12-13T23:50:00Z"
    assert {t["id"] for t in data["terms"]} == {t["id"] for t in configured}  # 清單上每個名詞都有解釋
    assert all(t["is_new"] is False for t in data["terms"])
    names = [t["name"] for t in data["terms"]]
    assert names == sorted(names, key=str.lower)


def test_new_term_is_marked_and_texts_come_from_the_approved_file(tmp_path):
    prev = write_terms(tmp_path / "prev.json", term_entry("mcp", "MCP", is_new=True, label="old"),
                       term_entry("api", "API", label="old"))
    seed = write_terms(tmp_path / "seed.json", term_entry("mcp", "x"), term_entry("api", "x"), term_entry("rag", "x"),
                       {"id": "half", "name": "x", "what": text("only what")})
    configured = [{"id": i, "name": n} for i, n in (
        ("api", "API（應用程式介面）"), ("rag", "RAG（檢索增強生成）"), ("mcp", "MCP（模型上下文協定）"),
        ("half", "Half（只有一半）"), ("none", "None（沒有解釋）"))]
    data = make_terms.make_terms(configured, prev_terms=prev, seed_path=seed, now=NOW)
    validate_schema(data)
    # 新的在最前面；沒有完整解釋的先不放；名稱照清單、解釋照同意過的檔案
    assert [(t["id"], t["is_new"]) for t in data["terms"]] == [("rag", True), ("api", False), ("mcp", False)]
    assert data["terms"][1]["name"] == "API（應用程式介面）"
    assert data["terms"][1]["what"] == text("api what")


def test_removed_terms_are_excluded_and_empty_returns_none(tmp_path):
    prev = write_terms(tmp_path / "prev.json", term_entry("api", "API"), term_entry("old-term", "Old"))
    api = [{"id": "api", "name": "API（應用程式介面）"}]
    data = make_terms.make_terms(api, prev_terms=prev, seed_path=prev, now=NOW)
    assert [t["id"] for t in data["terms"]] == ["api"]
    assert make_terms.make_terms([], prev_terms=prev, seed_path=prev, now=NOW) is None
    assert make_terms.make_terms(api, prev_terms=prev, seed_path=tmp_path / "missing.json", now=NOW) is None


def test_cli_writes_output(tmp_path):
    out = tmp_path / "out" / "latest.json"
    code = make_terms.main(["--prev", str(tmp_path / "missing.json"), "--now", "2026-12-13T23:50:00Z", "-o", str(out)])
    assert code == 0
    validate_schema(json.loads(out.read_text(encoding="utf-8")))
