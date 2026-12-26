"""呼叫 Google Gemini API 免費層的共用模組（ADR 0003）。

所有產生內容、內容審查的腳本都用這個模組，不要自己直接呼叫 API。

用法（在 scripts/ 底下的腳本裡）：

    from lib import gemini

    data = gemini.generate_json(prompt, system="你是……", schema={...})

做的事：
- API key 只從環境變數 GEMINI_API_KEY 讀，不寫進任何檔案，錯誤訊息也不會帶出 key。
- 限速：兩次呼叫之間至少間隔 GEMINI_MIN_INTERVAL 秒（預設 6 秒，約每分鐘 10 次以內）。
- 要求固定 JSON 回覆（responseMimeType = application/json，可再給 schema），回傳解析好的 JSON。
- 重試：每分鐘額度、伺服器錯誤、網路錯誤、回覆不是 JSON 時，等一下再試，最多 MAX_ATTEMPTS 次。
- 每日額度用完（429 且是「每日」的額度）不再重試同一個模型。
- 備援模型：主要模型每日額度用完、重試後仍失敗（例如一直過載 503），或模型不存在（404）時，
  同一個請求改用備援模型（GEMINI_FALLBACK_MODEL）再試一輪。免費額度是每個模型分開算的。
  某個模型這次執行已經用完每日額度，之後的請求就直接用另一個，不再浪費時間。
  兩個模型都用完才丟 QuotaExhaustedError。
- 記錄每次用量（token 數），可用 usage_summary() 取得總計；
  設了 GEMINI_USAGE_LOG 時，每次呼叫另外寫一行 JSON 到那個檔案。

環境變數：
- GEMINI_API_KEY（必要）：放在 GitHub Secrets。
- GEMINI_MODEL（選用）：預設 DEFAULT_MODEL。免費層的模型和額度常變動，換模型只要改這個變數。
- GEMINI_FALLBACK_MODEL（選用）：備援模型，預設 DEFAULT_FALLBACK_MODEL；設成 "none" 可以關掉備援。
- GEMINI_MIN_INTERVAL（選用）：兩次呼叫的最短間隔秒數。
- GEMINI_USAGE_LOG（選用）：用量記錄檔路徑（JSON Lines）。
"""
from __future__ import annotations

import json
import logging
import os
import time
from dataclasses import asdict, dataclass

import requests

log = logging.getLogger("gemini")

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
# 永遠指向最新 Flash 模型的別名；Flash 是免費層額度較多的系列。
DEFAULT_MODEL = "gemini-flash-latest"
# 備援：最新 Flash-Lite 的別名，和 Flash 分開算免費額度。
DEFAULT_FALLBACK_MODEL = "gemini-flash-lite-latest"
DEFAULT_MIN_INTERVAL = 6.0
MAX_ATTEMPTS = 4
TIMEOUT = 120  # 秒；一次寫 10 則可能要比較久
BACKOFF_BASE = 15.0  # 秒；第 n 次重試等 BACKOFF_BASE * 2**(n-1)（15、30、60），或照伺服器給的 retryDelay
BACKOFF_MAX = 120.0


class GeminiError(RuntimeError):
    """呼叫 Gemini 失敗（重試後仍失敗，或不能重試的錯誤）。"""


class QuotaExhaustedError(GeminiError):
    """每日免費額度用完。呼叫端應該直接結束，保留上一次的內容。"""


class _Retryable(Exception):
    def __init__(self, message: str, delay: float | None = None):
        super().__init__(message)
        self.delay = delay


@dataclass
class Usage:
    model: str
    prompt_tokens: int
    output_tokens: int
    total_tokens: int
    seconds: float
    attempts: int


_usage: list[Usage] = []
_last_call: float | None = None
_exhausted: set[str] = set()  # 這次執行已經用完每日額度的模型

# 測試時可以換掉
_session = requests.Session()
_sleep = time.sleep
_clock = time.monotonic


def generate_json(
    prompt: str,
    *,
    system: str | None = None,
    schema: dict | None = None,
    model: str | None = None,
    temperature: float = 0.4,
):
    """送出一次請求，回傳 Gemini 回覆的 JSON（dict 或 list）。

    schema：選用，Gemini 的 responseSchema（OpenAPI 子集），讓回覆一定是這個形狀。
    失敗時丟 GeminiError；每日額度用完時丟 QuotaExhaustedError。
    """
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise GeminiError("沒有設定環境變數 GEMINI_API_KEY")
    primary = model or os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_MODEL
    models = [primary]
    fallback = _fallback_model()
    if fallback and fallback != primary:
        models.append(fallback)

    body: dict = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "responseMimeType": "application/json",
        },
    }
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if schema:
        body["generationConfig"]["responseSchema"] = schema

    headers = {"x-goog-api-key": key, "Content-Type": "application/json"}

    available = [m for m in models if m not in _exhausted]
    if not available:
        raise QuotaExhaustedError(f"Gemini 每日免費額度已用完（{'、'.join(models)}）")
    errors: list[str] = []
    quota_hit = False
    for i, name in enumerate(available):
        try:
            return _call_model(name, headers, body)
        except QuotaExhaustedError as e:
            _exhausted.add(name)
            quota_hit = True
            reason = str(e)
        except _ModelUnavailable as e:
            reason = str(e)
        errors.append(f"{name}：{reason}")
        if i + 1 < len(available):
            log.warning("Gemini 模型 %s 不能用（%s），改用備援模型 %s", name, reason, available[i + 1])
    summary = "；".join(errors)
    if quota_hit and all(m in _exhausted for m in models):
        raise QuotaExhaustedError(f"Gemini 每日免費額度已用完：{summary}")
    raise GeminiError(summary)


class _ModelUnavailable(GeminiError):
    """這個模型重試後仍失敗，或模型不存在；可以改用備援模型。"""


def _fallback_model() -> str:
    raw = os.environ.get("GEMINI_FALLBACK_MODEL")
    if raw is None or not raw.strip():
        return DEFAULT_FALLBACK_MODEL
    return "" if raw.strip().lower() == "none" else raw.strip()


def _call_model(model: str, headers: dict, body: dict):
    url = f"{API_BASE}/models/{model}:generateContent"
    started = _clock()
    last_error = ""
    for attempt in range(1, MAX_ATTEMPTS + 1):
        _wait_for_rate_limit()
        try:
            data = _post(url, headers, body)
            result, meta = _parse(data)
        except _Retryable as e:
            last_error = str(e)
            if attempt == MAX_ATTEMPTS:
                break
            delay = e.delay if e.delay is not None else BACKOFF_BASE * 2 ** (attempt - 1)
            delay = min(delay, BACKOFF_MAX)
            log.warning("Gemini 第 %d 次失敗：%s；%.0f 秒後重試", attempt, e, delay)
            _sleep(delay)
            continue
        _record(model, meta, _clock() - started, attempt)
        return result
    raise _ModelUnavailable(f"Gemini 重試 {MAX_ATTEMPTS} 次仍失敗：{last_error}")


def usage_summary() -> dict:
    """這次執行到目前為止的用量總計。"""
    return {
        "calls": len(_usage),
        "prompt_tokens": sum(u.prompt_tokens for u in _usage),
        "output_tokens": sum(u.output_tokens for u in _usage),
        "total_tokens": sum(u.total_tokens for u in _usage),
    }


def _min_interval() -> float:
    raw = os.environ.get("GEMINI_MIN_INTERVAL", "").strip()
    try:
        return max(0.0, float(raw)) if raw else DEFAULT_MIN_INTERVAL
    except ValueError:
        return DEFAULT_MIN_INTERVAL


def _wait_for_rate_limit() -> None:
    global _last_call
    now = _clock()
    if _last_call is not None:
        wait = _min_interval() - (now - _last_call)
        if wait > 0:
            _sleep(wait)
    _last_call = _clock()


def _post(url: str, headers: dict, body: dict) -> dict:
    try:
        resp = _session.post(url, headers=headers, json=body, timeout=TIMEOUT)
    except requests.RequestException as e:
        # 只留例外種類，避免把請求內容帶進記錄
        raise _Retryable(f"網路錯誤（{type(e).__name__}）") from None

    if resp.status_code == 200:
        try:
            return resp.json()
        except ValueError:
            raise _Retryable("回覆不是 JSON") from None

    error = _error_body(resp)
    status = error.get("status", "")
    message = str(error.get("message", ""))[:300]

    if resp.status_code == 429:
        if _is_daily_quota(error):
            raise QuotaExhaustedError(f"Gemini 每日免費額度已用完：{message}")
        raise _Retryable(f"超過每分鐘額度（429 {status}）", _retry_delay(error))
    if resp.status_code >= 500:
        raise _Retryable(f"伺服器錯誤 {resp.status_code} {status}")
    if resp.status_code == 404:  # 模型改名或下架：不重試，改用備援模型
        raise _ModelUnavailable(f"找不到模型（404 {status}）：{message}")
    raise GeminiError(f"Gemini 回覆錯誤 {resp.status_code} {status}：{message}")


def _error_body(resp) -> dict:
    try:
        data = resp.json()
    except ValueError:
        return {}
    error = data.get("error") if isinstance(data, dict) else None
    return error if isinstance(error, dict) else {}


def _is_daily_quota(error: dict) -> bool:
    """429 的額度是不是「每日」的。每分鐘的額度等一下就恢復，每日的要等到隔天。"""
    for detail in error.get("details") or []:
        for violation in detail.get("violations") or []:
            quota_id = str(violation.get("quotaId", "")) + str(violation.get("quotaMetric", ""))
            if "PerDay" in quota_id or "per_day" in quota_id.lower():
                return True
    return "per day" in str(error.get("message", "")).lower()


def _retry_delay(error: dict) -> float | None:
    for detail in error.get("details") or []:
        raw = detail.get("retryDelay")
        if isinstance(raw, str) and raw.endswith("s"):
            try:
                return float(raw[:-1]) + 1
            except ValueError:
                pass
    return None


def _parse(data: dict):
    candidates = data.get("candidates") or []
    if not candidates:
        reason = (data.get("promptFeedback") or {}).get("blockReason")
        if reason:  # 被安全機制擋下，重試也一樣
            raise GeminiError(f"Gemini 拒絕回覆（{reason}）")
        raise _Retryable("沒有回覆內容")
    candidate = candidates[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
    if not text.strip():
        raise _Retryable(f"回覆是空的（{candidate.get('finishReason', '')}）")
    try:
        result = json.loads(text)
    except ValueError:
        raise _Retryable(f"回覆不是合法的 JSON（{candidate.get('finishReason', '')}）") from None
    return result, data.get("usageMetadata") or {}


def _record(model: str, meta: dict, seconds: float, attempts: int) -> None:
    usage = Usage(
        model=model,
        prompt_tokens=int(meta.get("promptTokenCount", 0)),
        output_tokens=int(meta.get("candidatesTokenCount", 0)),
        total_tokens=int(meta.get("totalTokenCount", 0)),
        seconds=round(seconds, 2),
        attempts=attempts,
    )
    _usage.append(usage)
    log.info(
        "Gemini %s：輸入 %d、輸出 %d、共 %d tokens，%.1f 秒，%d 次嘗試",
        model, usage.prompt_tokens, usage.output_tokens, usage.total_tokens,
        usage.seconds, attempts,
    )
    path = os.environ.get("GEMINI_USAGE_LOG", "").strip()
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(asdict(usage), ensure_ascii=False) + "\n")


def _reset_for_tests() -> None:
    global _last_call
    _usage.clear()
    _exhausted.clear()
    _last_call = None
