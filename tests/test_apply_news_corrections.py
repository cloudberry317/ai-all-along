"""scripts/apply_news_corrections.py 的單元測試。"""
import json
import pathlib
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import apply_news_corrections  # noqa: E402

OLD = {"zh": "舊", "en": "old"}
NEW = {"zh": "新", "en": "new"}
URL = "https://example.com/a"


def run(tmp_path, monkeypatch, corrections):
    config = tmp_path / "news-corrections.yaml"
    config.write_text(yaml.safe_dump({"corrections": corrections}), encoding="utf-8")
    monkeypatch.setattr(apply_news_corrections, "CORRECTIONS", config)
    items = [{"id": "a-1", "url": URL, "title": OLD, "teaser": OLD, "summary": OLD, "source": "a"},
             {"id": "a-1", "url": "https://example.com/other", "title": OLD, "teaser": OLD, "summary": OLD}]
    for kind in ("brief", "highlights"):
        (tmp_path / kind).mkdir()
        (tmp_path / kind / "latest.json").write_text(json.dumps({"items": items, "alerts": items[:1]}), encoding="utf-8")
    code = apply_news_corrections.main([str(tmp_path)])
    return code, [json.loads((tmp_path / k / "latest.json").read_text(encoding="utf-8"))
                  for k in ("brief", "highlights")]


def test_only_the_same_article_is_corrected(tmp_path, monkeypatch):
    fix = {"id": "a-1", "url": URL, "reason": "錯", "checked": URL, "title": NEW, "teaser": NEW, "summary": NEW}
    code, kinds = run(tmp_path, monkeypatch, [fix])
    assert code == 0
    for data in kinds:
        assert data["alerts"][0]["title"] == NEW
        same, other = data["items"]
        assert [same[k] for k in ("title", "teaser", "summary", "source")] == [NEW, NEW, NEW, "a"]
        assert other["title"] == OLD  # 重跑後同一個 id 可能換成別篇，不可以套錯


def test_bad_file_changes_nothing(tmp_path, monkeypatch):
    code, kinds = run(tmp_path, monkeypatch, [{"id": "a-1", "url": URL}])
    assert code == 1 and all(data["items"][0]["title"] == OLD for data in kinds)
