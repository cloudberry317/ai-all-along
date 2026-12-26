"""scripts/lib/gemini.py 的單元測試：不會真的呼叫 API。"""
import json
import pathlib
import sys

import pytest
import requests

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from lib import gemini  # noqa: E402

SECRET = "test-key-should-not-leak"


class FakeResponse:
    def __init__(self, status, payload=None, text=None):
        self.status_code = status
        self._payload = payload
        self._text = text

    def json(self):
        if self._payload is None:
            raise ValueError("no json")
        return self._payload


class FakeSession:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def post(self, url, headers=None, json=None, timeout=None):
        self.calls.append({"url": url, "headers": headers, "json": json})
        r = self.responses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


class FakeClock:
    def __init__(self):
        self.now = 1000.0
        self.sleeps = []

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.now += seconds


def ok(obj, usage=None):
    return FakeResponse(200, {
        "candidates": [{"content": {"parts": [{"text": json.dumps(obj)}]}, "finishReason": "STOP"}],
        "usageMetadata": usage or {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
    })


def quota_error(quota_id, retry="7s"):
    return FakeResponse(429, {"error": {
        "code": 429, "status": "RESOURCE_EXHAUSTED", "message": "Quota exceeded",
        "details": [
            {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
             "violations": [{"quotaId": quota_id}]},
            {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": retry},
        ],
    }})


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", SECRET)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_MIN_INTERVAL", raising=False)
    monkeypatch.delenv("GEMINI_USAGE_LOG", raising=False)
    # 大部分測試只看單一模型的行為；備援模型的測試自己再打開。
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "none")
    clock = FakeClock()
    monkeypatch.setattr(gemini, "_clock", clock.clock)
    monkeypatch.setattr(gemini, "_sleep", clock.sleep)
    gemini._reset_for_tests()

    def use(responses):
        session = FakeSession(responses)
        monkeypatch.setattr(gemini, "_session", session)
        return session

    yield use, clock
    gemini._reset_for_tests()


def test_returns_parsed_json_and_sends_json_request(env):
    use, _ = env
    session = use([ok({"items": [1, 2]})])
    schema = {"type": "OBJECT", "properties": {"items": {"type": "ARRAY"}}}
    result = gemini.generate_json("寫摘要", system="你是編輯", schema=schema)
    assert result == {"items": [1, 2]}
    call = session.calls[0]
    assert call["url"].endswith(f"/models/{gemini.DEFAULT_MODEL}:generateContent")
    assert call["headers"]["x-goog-api-key"] == SECRET
    assert SECRET not in call["url"]
    config = call["json"]["generationConfig"]
    assert config["responseMimeType"] == "application/json"
    assert config["responseSchema"] == schema
    assert call["json"]["systemInstruction"]["parts"][0]["text"] == "你是編輯"


def test_model_from_env(env, monkeypatch):
    use, _ = env
    monkeypatch.setenv("GEMINI_MODEL", "gemini-test")
    session = use([ok({})])
    gemini.generate_json("x")
    assert "/models/gemini-test:" in session.calls[0]["url"]


def test_missing_key_fails_without_calling(env, monkeypatch):
    use, _ = env
    monkeypatch.delenv("GEMINI_API_KEY")
    session = use([])
    with pytest.raises(gemini.GeminiError):
        gemini.generate_json("x")
    assert session.calls == []


def test_rate_limit_waits_between_calls(env):
    use, clock = env
    use([ok({}), ok({})])
    gemini.generate_json("a")
    clock.now += 2
    gemini.generate_json("b")
    assert clock.sleeps == [pytest.approx(gemini.DEFAULT_MIN_INTERVAL - 2)]


def test_per_minute_quota_retries_with_server_delay(env):
    use, clock = env
    session = use([quota_error("GenerateRequestsPerMinutePerProjectPerModel-FreeTier"), ok({"a": 1})])
    assert gemini.generate_json("x") == {"a": 1}
    assert len(session.calls) == 2
    assert 8 in clock.sleeps  # retryDelay 7s + 1


def test_daily_quota_fails_immediately(env):
    use, clock = env
    session = use([quota_error("GenerateRequestsPerDayPerProjectPerModel-FreeTier")])
    with pytest.raises(gemini.QuotaExhaustedError):
        gemini.generate_json("x")
    assert len(session.calls) == 1
    assert clock.sleeps == []


def test_server_and_network_errors_retry(env):
    use, _ = env
    session = use([
        FakeResponse(503, {"error": {"status": "UNAVAILABLE"}}),
        requests.ConnectionError("boom"),
        ok({"done": True}),
    ])
    assert gemini.generate_json("x") == {"done": True}
    assert len(session.calls) == 3


def test_invalid_json_reply_retries(env):
    use, _ = env
    bad = FakeResponse(200, {"candidates": [{"content": {"parts": [{"text": "{not json"}]},
                                             "finishReason": "MAX_TOKENS"}]})
    session = use([bad, ok([1])])
    assert gemini.generate_json("x") == [1]
    assert len(session.calls) == 2


def test_gives_up_after_max_attempts(env):
    use, _ = env
    session = use([FakeResponse(500, {})] * gemini.MAX_ATTEMPTS)
    with pytest.raises(gemini.GeminiError) as info:
        gemini.generate_json("x")
    assert not isinstance(info.value, gemini.QuotaExhaustedError)
    assert len(session.calls) == gemini.MAX_ATTEMPTS


def test_client_error_does_not_retry_or_leak_key(env):
    use, _ = env
    session = use([FakeResponse(400, {"error": {"status": "INVALID_ARGUMENT", "message": "bad schema"}})])
    with pytest.raises(gemini.GeminiError) as info:
        gemini.generate_json("x")
    assert len(session.calls) == 1
    assert SECRET not in str(info.value)


def test_blocked_prompt_does_not_retry(env):
    use, _ = env
    session = use([FakeResponse(200, {"promptFeedback": {"blockReason": "SAFETY"}})])
    with pytest.raises(gemini.GeminiError):
        gemini.generate_json("x")
    assert len(session.calls) == 1


def test_thought_parts_are_ignored(env):
    use, _ = env
    use([FakeResponse(200, {"candidates": [{"content": {"parts": [
        {"text": "thinking...", "thought": True}, {"text": '{"ok": 1}'}]}}]})])
    assert gemini.generate_json("x") == {"ok": 1}


def test_usage_is_recorded(env, monkeypatch, tmp_path):
    use, _ = env
    log_file = tmp_path / "usage.jsonl"
    monkeypatch.setenv("GEMINI_USAGE_LOG", str(log_file))
    use([ok({}), ok({}, {"promptTokenCount": 100, "candidatesTokenCount": 50, "totalTokenCount": 150})])
    gemini.generate_json("a")
    gemini.generate_json("b")
    assert gemini.usage_summary() == {
        "calls": 2, "prompt_tokens": 110, "output_tokens": 55, "total_tokens": 165}
    lines = [json.loads(x) for x in log_file.read_text(encoding="utf-8").splitlines()]
    assert [x["total_tokens"] for x in lines] == [15, 150]
    assert all(SECRET not in x for x in log_file.read_text(encoding="utf-8").splitlines())


DAILY = "GenerateRequestsPerDayPerProjectPerModel-FreeTier"


@pytest.fixture
def with_fallback(env, monkeypatch):
    monkeypatch.delenv("GEMINI_FALLBACK_MODEL")
    return env


def model_of(call):
    return call["url"].rsplit("/models/", 1)[1].split(":")[0]


def test_daily_quota_switches_to_fallback(with_fallback, caplog):
    use, clock = with_fallback
    session = use([quota_error(DAILY), ok({"a": 1})])
    assert gemini.generate_json("x") == {"a": 1}
    assert [model_of(c) for c in session.calls] == [gemini.DEFAULT_MODEL, gemini.DEFAULT_FALLBACK_MODEL]
    warning = next(r.getMessage() for r in caplog.records if "改用備援模型" in r.getMessage())
    assert warning.count(gemini.DEFAULT_MODEL) == 1


def test_exhausted_model_is_skipped_on_later_calls(with_fallback):
    use, _ = with_fallback
    session = use([quota_error(DAILY), ok({}), ok({"b": 2})])
    gemini.generate_json("a")
    assert gemini.generate_json("b") == {"b": 2}
    assert model_of(session.calls[-1]) == gemini.DEFAULT_FALLBACK_MODEL
    assert len(session.calls) == 3


def test_both_models_exhausted_raises_quota_error(with_fallback):
    use, _ = with_fallback
    session = use([quota_error(DAILY), quota_error(DAILY)])
    with pytest.raises(gemini.QuotaExhaustedError):
        gemini.generate_json("a")
    with pytest.raises(gemini.QuotaExhaustedError):
        gemini.generate_json("b")  # 不再呼叫 API
    assert len(session.calls) == 2


def test_repeated_server_errors_switch_to_fallback(with_fallback):
    use, clock = with_fallback
    unavailable = FakeResponse(503, {"error": {"status": "UNAVAILABLE"}})
    session = use([unavailable] * gemini.MAX_ATTEMPTS + [ok({"c": 3})])
    assert gemini.generate_json("x") == {"c": 3}
    assert model_of(session.calls[-1]) == gemini.DEFAULT_FALLBACK_MODEL
    assert len(session.calls) == gemini.MAX_ATTEMPTS + 1
    assert [s for s in clock.sleeps if s >= gemini.BACKOFF_BASE][:3] == [15, 30, 60]


def test_server_errors_on_both_models_is_not_quota_error(with_fallback):
    use, _ = with_fallback
    session = use([FakeResponse(503, {})] * (2 * gemini.MAX_ATTEMPTS))
    with pytest.raises(gemini.GeminiError) as info:
        gemini.generate_json("x")
    assert not isinstance(info.value, gemini.QuotaExhaustedError)
    assert len(session.calls) == 2 * gemini.MAX_ATTEMPTS


def test_missing_model_switches_without_retry(with_fallback):
    use, _ = with_fallback
    session = use([FakeResponse(404, {"error": {"status": "NOT_FOUND"}}), ok({"d": 4})])
    assert gemini.generate_json("x") == {"d": 4}
    assert len(session.calls) == 2


def test_client_error_does_not_use_fallback(with_fallback):
    use, _ = with_fallback
    session = use([FakeResponse(400, {"error": {"status": "INVALID_ARGUMENT"}})])
    with pytest.raises(gemini.GeminiError):
        gemini.generate_json("x")
    assert len(session.calls) == 1


def test_fallback_model_from_env(with_fallback, monkeypatch):
    use, _ = with_fallback
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "gemini-backup")
    session = use([quota_error(DAILY), ok({})])
    gemini.generate_json("x")
    assert model_of(session.calls[-1]) == "gemini-backup"
