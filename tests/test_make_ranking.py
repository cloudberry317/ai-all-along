"""scripts/make_ranking.py 的單元測試：使用 tests/fixtures/ranking/ 離線測試，不連網。"""
import copy
import datetime as dt
import json
import pathlib
import sys

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures" / "ranking"
SCHEMA = json.loads((ROOT / "schemas" / "ranking.schema.json").read_text(encoding="utf-8"))

sys.path.insert(0, str(ROOT / "scripts"))
import make_ranking  # noqa: E402

# 台灣時間 2026-12-14 07:30（UTC 前一天 23:30），屬於 2026-W51
NOW = dt.datetime(2026, 12, 13, 23, 30, tzinfo=dt.timezone.utc)

DISPLAY_NAMES = {
    "claude-opus-5-5-thinking": "Claude Opus 5.5 (thinking)",
    "gemini-4-neon": "Gemini 4 Neon",
    "gpt-6": "GPT-6",
    "grok-5": "Grok 5",
    "gemini-4-hydrogen": "Gemini 4 Hydrogen",
    "claude-sonnet-5-5": "Claude Sonnet 5.5",
    "llama-5-instruct": "Llama 5 Instruct",
    "qwen-4-max": "Qwen 4 Max",
    "mistral-large-4": "Mistral Large 4",
    "deepseek-v4": "DeepSeek V4",
    "gpt-6-codex": "GPT-6 Codex",
    "qwen-4-coder": "Qwen 4 Coder",
    "gpt-image-3": "GPT Image 3",
    "imagen-5": "Imagen 5",
    "flux-3-pro": "FLUX 3 Pro",
    "grok-imagine-2": "Grok Imagine 2",
    "seedream-5": "Seedream 5",
    "veo-4": "Veo 4",
    "sora-3": "Sora 3",
    "kling-3": "Kling 3",
    "hailuo-3": "Hailuo 3",
    "wan-3": "Wan 3",
}


def load_fixtures() -> dict[str, list[dict]]:
    return {
        b["subset"]: json.loads((FIXTURES / f"{b['subset']}.json").read_text(encoding="utf-8"))
        for b in make_ranking.BOARDS
    }


def test_output_passes_schema_and_board_order_and_top10():
    subsets = load_fixtures()
    data = make_ranking.make_ranking(subsets, now=NOW)
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(data))
    assert errors == []

    # 週次依台灣時間（UTC+8），generated_at 用 UTC
    assert data["week"] == "2026-W51"
    assert data["generated_at"] == "2026-12-13T23:30:00Z"
    assert data["source"] == {
        "name": "Arena (lmarena.ai)",
        "url": "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
        "license": "CC BY 4.0",
        "note": make_ranking.SOURCE["note"],  # CC BY 要求標明改過：名次重新排過
    }

    # 5 張排行固定順序與 coding 的顯示名稱「網頁製作 / Web Apps」
    assert [b["id"] for b in data["boards"]] == ["chat", "agents", "coding", "images", "video"]
    coding_board = data["boards"][2]
    assert coding_board["name"] == {"zh": "網頁製作", "en": "Web Apps"}

    # 只取 overall 且最多前 10 名；不含其他細項類別
    chat_board = data["boards"][0]
    assert chat_board["published"] == "2026-12-10"
    assert len(chat_board["models"]) == 10
    chat_raws = [m["raw_name"] for m in chat_board["models"]]
    assert "hard-only-model" not in chat_raws
    assert "command-a" not in chat_raws
    assert "phi-5" not in chat_raws
    assert [m["rank"] for m in chat_board["models"]] == list(range(1, 11))
    assert chat_board["models"][0]["name"] == "Claude Opus 5.5 (thinking)"

    agents_raws = [m["raw_name"] for m in data["boards"][1]["models"]]
    assert "agent-subcat-only" not in agents_raws

    # 沒有 category 欄位的 text_to_image 正常取榜
    images_board = data["boards"][3]
    assert images_board["published"] == "2026-12-08"
    assert len(images_board["models"]) == 5


def test_taiwan_week_boundary_before_monday():
    subsets = load_fixtures()

    # UTC 2026-12-13 15:00 = 台灣時間 2026-12-13 23:00（週日，2026-W50）
    sunday_tw = dt.datetime(2026, 12, 13, 15, 0, tzinfo=dt.timezone.utc)
    data = make_ranking.make_ranking(subsets, now=sunday_tw)
    assert data["week"] == "2026-W50"


def test_previous_rank_comparison_and_new_entries():
    subsets = load_fixtures()

    prev_ranking = {
        "boards": [
            {
                "id": "chat",
                "models": [
                    {"raw_name": "claude-opus-5-5-thinking", "rank": 2},
                    {"raw_name": "gemini-4-neon", "rank": 1},
                    {"raw_name": "gpt-6", "rank": 3},
                ],
            },
            {
                "id": "coding",
                "models": [
                    {"raw_name": "claude-opus-5-5-thinking", "rank": 1},
                    {"raw_name": "gpt-6-codex", "rank": 2},
                ],
            },
        ]
    }
    data = make_ranking.make_ranking(subsets, prev_ranking=prev_ranking, now=NOW)
    chat_prev = {m["raw_name"]: m["previous_rank"] for m in data["boards"][0]["models"]}
    assert chat_prev["claude-opus-5-5-thinking"] == 2
    assert chat_prev["gemini-4-neon"] == 1
    assert chat_prev["gpt-6"] == 3
    assert chat_prev["gemini-4-hydrogen"] is None  # 新上榜

    coding_prev = {m["raw_name"]: m["previous_rank"] for m in data["boards"][2]["models"]}
    assert coding_prev["claude-opus-5-5-thinking"] == 1
    assert coding_prev["gpt-6-codex"] == 2
    assert coding_prev["qwen-4-coder"] is None


def test_previous_rank_ignores_name_style_changes():
    prev = {"boards": [{"id": "video", "models": [
        {"rank": 3, "raw_name": "gemini-omni-flash"}, {"rank": 5, "raw_name": "Grok Imagine Video 1.5"}]}]}
    assert make_ranking._prev_rank_map(prev)["video"] == {"gemini-omni-flash": 1, "grok-imagine-video-1-5": 2}
    assert make_ranking.split_effort("Gemini Omni Flash")[0] == "gemini-omni-flash"


@pytest.mark.parametrize("raw, key, effort", [
    ("GPT-6.3 Astra (Max)", "gpt-6-3-astra", 7),
    ("Gemini 4 Neon (xHigh)", "gemini-4-neon", 6),
    ("Gemini 4 Neon (X-High)", "gemini-4-neon", 6),
    ("Gemini 4 Neon (Extra High)", "gemini-4-neon", 6),
    ("gpt-6-x-high", "gpt-6", 6),
    ("GPT-6 (Thinking) (Low)", "gpt-6", 2),  # 方式和等級分成兩個括號
    ("GPT-6 (Extra High) (Reasoning)", "gpt-6", 6),
    ("Claude Opus 5.5 (Thinking) (20261101)", "claude-opus-5-5", make_ranking.THINKING),
    ("Command R+", "command-r-plus", make_ranking.UNLABELLED),
    ("command-r-plus", "command-r-plus", make_ranking.UNLABELLED),
    ("Command R", "command-r", make_ranking.UNLABELLED),
    ("GPT-6 (high effort)", "gpt-6", 5),
    ("Claude Opus 5.5 (thinking, high)", "claude-opus-5-5", 5),
    ("GPT-6 (Thinking, Low)", "gpt-6", 2),  # 有寫等級就看等級
    ("Gemini 3 Flash (thinking-minimal)", "gemini-3-flash", 1),
    ("Grok 4 Fast (Reasoning)", "grok-4-fast", make_ranking.THINKING),
    ("Grok 4 Fast (Non-Reasoning)", "grok-4-fast", make_ranking.OFF),
    ("Grok 4 Fast (non reasoning)", "grok-4-fast", make_ranking.OFF),
    ("Claude Opus 5.5 (thinking off)", "claude-opus-5-5", make_ranking.OFF),
    ("claude-opus-5-5-thinking", "claude-opus-5-5", make_ranking.THINKING),
    ("claude-opus-4-1-20250805-thinking-16k", "claude-opus-4-1-20250805", make_ranking.THINKING),
    ("claude-opus-5-5-thinking-max", "claude-opus-5-5", 7),
    ("gemini-3-flash-thinking-minimal", "gemini-3-flash", 1),
    ("claude-opus-5-5-non-thinking", "claude-opus-5-5", make_ranking.OFF),
    ("grok-4-fast-non-reasoning", "grok-4-fast", make_ranking.OFF),
    ("gpt-6-high", "gpt-6", 5),
    ("gpt-6.1-sol-low", "gpt-6-1-sol", 2),
    ("gpt-6.1-sol-medium", "gpt-6-1-sol", 3),
    ("gemini-4-neon", "gemini-4-neon", make_ranking.UNLABELLED),
    ("Dreamina Seedance 2.5 (720p)", "dreamina-seedance-2-5", make_ranking.UNLABELLED),
    ("Claude Opus 5.5 (20261101)", "claude-opus-5-5", make_ranking.UNLABELLED),
    # 型號的一部分，不是思考程度
    ("qwen-4-max", "qwen-4-max", make_ranking.UNLABELLED),
    ("Qwen 4 Max", "qwen-4-max", make_ranking.UNLABELLED),
    ("mistral-medium", "mistral-medium", make_ranking.UNLABELLED),
    ("Mistral Medium 3.5", "mistral-medium-3-5", make_ranking.UNLABELLED),
    ("GPT-6 mini (High)", "gpt-6-mini", 5),
    ("Gemini 4 Neon (Preview)", "gemini-4-neon-preview", make_ranking.UNLABELLED),
    ("Kling 4.0 (Turbo)", "kling-4-0-turbo", make_ranking.UNLABELLED),
    ("kling-4.0-20261103", "kling-4-0-20261103", make_ranking.UNLABELLED),
])
def test_split_effort(raw, key, effort):
    assert make_ranking.split_effort(raw) == (key, effort)


@pytest.mark.parametrize("names, kept", [
    (["GPT-6 (Medium)", "GPT-6 (Thinking, Low)"], "GPT-6 (Medium)"),
    (["Grok 4 Fast (Non-Reasoning)", "Grok 4 Fast (Reasoning)"], "Grok 4 Fast (Reasoning)"),
    (["GPT-6 (Low)", "GPT-6"], "GPT-6"),
    (["GPT-6", "GPT-6 (Medium)"], "GPT-6 (Medium)"),
])
def test_highest_effort_wins_over_better_rank(names, kept):
    rows = [{"rank": i, "raw_name": n} for i, n in enumerate(names, 1)]
    assert make_ranking.one_per_model(rows) == [{"rank": 1, "raw_name": kept}]


def _rows(*items):
    return [{"rank": rank, "model_name": name, "category": "overall", "organization": "x", "rating": 1600 - rank,
             "leaderboard_publish_date": "2026-12-18"} for rank, name in items]


def test_each_model_once_with_highest_effort_then_top10():
    rows = _rows((1, "A (High)"), (2, "B (Medium)"), (3, "A (Max)"), (3, "C"), (5, "D (720p)"), (6, "D (1080p)"),
                 *((n, f"Model {n}") for n in range(7, 16)))
    _, top = make_ranking._process_board({"subset": "webdev"}, rows, 10)
    # A 只留 Max（雖然 High 名次比較好），先合併再取 10 名，名次重新排、同名次維持同名次
    assert [(m["rank"], m["raw_name"]) for m in top[:4]] == [
        (1, "B (Medium)"), (2, "A (Max)"), (2, "C"), (4, "D (720p)")]
    assert len(top) == 10 and top[-1]["raw_name"] == "Model 12" and top[-1]["rank"] == 10


def test_previous_rank_follows_the_model_across_effort_levels():
    prev = {"boards": [{"id": "chat", "models": [
        {"rank": 1, "raw_name": "Claude Opus 5.5 (Max)"}, {"rank": 2, "raw_name": "Claude Opus 5.5 (High)"},
        {"rank": 3, "raw_name": "Gemini 4 Neon (High)"}]}]}
    # 上週也先合併：Neon 上週是第 2 個模型；這週改成 xHigh 也不算新上榜
    assert make_ranking._prev_rank_map(prev)["chat"][make_ranking.split_effort("Gemini 4 Neon (xHigh)")[0]] == 2


def test_single_non_overall_category_supported():
    subsets = load_fixtures()
    subsets["text_to_video"] = [
        {**row, "category": "video_overall"} for row in subsets["text_to_video"]
    ]

    data = make_ranking.make_ranking(subsets, now=NOW)
    assert len(data["boards"][4]["models"]) == 5


@pytest.mark.parametrize("missing_field", list(make_ranking.REQUIRED_FIELDS))
def test_missing_required_field_raises(missing_field):
    subsets = load_fixtures()
    bad_subsets = copy.deepcopy(subsets)
    del bad_subsets["webdev"][0][missing_field]
    with pytest.raises(make_ranking.RankingError):
        make_ranking.make_ranking(bad_subsets, now=NOW)


def test_empty_dataset_or_ambiguous_categories_raises():
    subsets = load_fixtures()
    empty = copy.deepcopy(subsets)
    empty["agent"] = []
    with pytest.raises(make_ranking.RankingError):
        make_ranking.make_ranking(empty, now=NOW)

    ambiguous = copy.deepcopy(subsets)
    ambiguous["agent"] = [
        {**ambiguous["agent"][0], "category": "agent_coding"},
        {**ambiguous["agent"][1], "category": "agent_search"},
    ]
    with pytest.raises(make_ranking.RankingError):
        make_ranking.make_ranking(ambiguous, now=NOW)


def test_bad_date_or_rank_raises():
    subsets = load_fixtures()
    bad_date = copy.deepcopy(subsets)
    bad_date["webdev"][0]["leaderboard_publish_date"] = "not-a-date"
    with pytest.raises(make_ranking.RankingError):
        make_ranking.make_ranking(bad_date, now=NOW)

    bad_rank = copy.deepcopy(subsets)
    bad_rank["webdev"][0]["rank"] = 0
    with pytest.raises(make_ranking.RankingError):
        make_ranking.make_ranking(bad_rank, now=NOW)


def test_cli_writes_output(tmp_path):
    subsets = load_fixtures()

    prev_path = tmp_path / "prev.json"
    prev_path.write_text(json.dumps({
        "boards": [{"id": "chat", "models": [
                {"raw_name": "gpt-6", "rank": 1}, {"raw_name": "grok-5", "rank": 2},
                {"raw_name": "claude-opus-5-5-thinking", "rank": 3}]}]
    }), encoding="utf-8")
    out_path = tmp_path / "out" / "ranking.json"

    rc = make_ranking.main([
        "--input-dir", str(FIXTURES),
        "--prev", str(prev_path),
        "--now", "2026-12-13T23:30:00Z",
        "-o", str(out_path),
    ])
    assert rc == 0
    written = json.loads(out_path.read_text(encoding="utf-8"))
    errors = list(Draft202012Validator(SCHEMA, format_checker=FormatChecker()).iter_errors(written))
    assert errors == []
    assert written["week"] == "2026-W51"
    assert written["boards"][0]["models"][0]["previous_rank"] == 3


def test_agent_board_uses_score_and_other_boards_round_rating():
    subsets = load_fixtures()
    subsets["text_style_control"][0]["rating"] = 1500.4  # 真實資料的 rating 有小數
    data = make_ranking.make_ranking(subsets, now=NOW)
    agents = next(b for b in data["boards"] if b["id"] == "agents")
    chat = next(b for b in data["boards"] if b["id"] == "chat")
    assert all(isinstance(m["rating"], float) and round(m["rating"], 2) == m["rating"] for m in agents["models"])
    assert all(isinstance(m["rating"], int) for m in chat["models"])


def test_agent_board_missing_score_raises():
    subsets = load_fixtures()
    for row in subsets["agent"]:
        row.pop("score")
        row["rating"] = 1400  # agent 子集要讀 score，有 rating 也不算
    with pytest.raises(make_ranking.RankingError, match="agent 缺少必要欄位 score"):
        make_ranking.make_ranking(subsets, now=NOW)


def test_invalid_score_error_names_the_real_field():
    subsets = load_fixtures()
    for row in subsets["agent"]:
        row["score"] = float("nan")
    with pytest.raises(make_ranking.RankingError, match="agent 的 score 不是有效數字"):
        make_ranking.make_ranking(subsets, now=NOW)


@pytest.mark.parametrize("raw, name", [
    *DISPLAY_NAMES.items(),
    # Arena 已經寫得好讀的照原樣
    ("GPT-6.3 Astra (Max)", "GPT-6.3 Astra (Max)"),
    ("MAI-Image-2.7", "MAI-Image-2.7"),
    ("Dreamina Seedance 2.6 (720p)", "Dreamina Seedance 2.6 (720p)"),
    ("Sora", "Sora"),
    ("o5", "o5"),
    # 代號
    ("kling-4.0-20261103", "Kling 4.0 (20261103)"),
    ("gemini-omni-flash", "Gemini Omni Flash"),
    ("claude-haiku-5-5-20261001-high", "Claude Haiku 5.5 (high) (20261001)"),
    ("seedance-2-5-720p", "Seedance 2.5 (720p)"),
    ("mistral-medium", "Mistral Medium"),
    ("glm-6-thinking-low", "GLM-6 (thinking low)"),
    ("qwen-4-235b", "Qwen 4 235B"),
    ("gpt-6-x-high", "GPT-6 (xhigh)"),
    ("o3-mini", "o3 Mini"),
    ("chatgpt-4o-latest", "ChatGPT-4o Latest"),
])
def test_display_name(raw, name):
    assert make_ranking.display_name(raw) == name
