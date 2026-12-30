"""scripts/lib/review.py 的單元測試：不會真的呼叫 Gemini 或連網。"""
import pathlib
import sys

import pytest
import requests

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from lib import gemini, review  # noqa: E402


def item(i, zh="原本的中文", en="Original English", url=None):
    data = {
        "id": i,
        "category": "products",
        "title": {"zh": zh, "en": en},
    }
    if url:
        data["url"] = url
    return data


class FakeGemini:
    """照順序回傳準備好的回覆，並記下每次的提示詞。"""

    def __init__(self, replies):
        self.replies = list(replies)
        self.prompts = []

    def __call__(self, prompt, **kwargs):
        self.prompts.append(prompt)
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


@pytest.fixture
def fake(monkeypatch):
    def install(replies):
        g = FakeGemini(replies)
        monkeypatch.setattr(gemini, "generate_json", g)
        return g
    return install


def verdicts(**passes):
    return {"results": [
        {"id": k, "pass": v, "problems": [] if v else [f"{k} 有問題"]} for k, v in passes.items()
    ]}


def test_all_pass_one_call(fake):
    g = fake([verdicts(a=True, b=True)])
    res = review.review_items([item("a"), item("b")], kind="每日精選", check_links=False)
    assert [i["id"] for i in res.items] == ["a", "b"]
    assert res.dropped == [] and res.rewritten == []
    assert len(g.prompts) == 1
    assert "每日精選" in g.prompts[0] and "原本的中文" in g.prompts[0]


def test_rewrite_then_pass(fake):
    rewritten = item("b", zh="改好的中文", en="Fixed English")
    rewritten["category"] = "funding"   # 不可以改非文字欄位
    rewritten["id"] = "b"
    g = fake([
        verdicts(a=True, b=False),
        {"items": [rewritten]},
        verdicts(b=True),
    ])
    res = review.review_items([item("a"), item("b")], kind="每日精選",
                              sources={"b": "原文 B"}, check_links=False)
    assert [i["id"] for i in res.items] == ["a", "b"]
    assert res.items[1]["title"] == {"zh": "改好的中文", "en": "Fixed English"}
    assert res.items[1]["category"] == "products"
    assert res.rewritten == ["b"]
    assert len(g.prompts) == 3
    assert "b 有問題" in g.prompts[1] and "原文 B" in g.prompts[1]
    assert "改好的中文" in g.prompts[2] and "原本的中文" not in g.prompts[2]


def test_rewrite_wrapped_like_the_input_is_accepted(fake):
    # 輸入是 {"item": …, "source": …}，AI 照同樣的外殼回覆也要收得到
    fake([verdicts(b=False), {"items": [{"item": item("b", zh="改好的中文", en="Fixed"), "source": ""}]},
          verdicts(b=True)])
    res = review.review_items([item("b")], kind="公司與產品", check_links=False)
    assert res.rewritten == ["b"] and res.items[0]["title"]["zh"] == "改好的中文"


def test_rewrite_still_fails_is_dropped(fake):
    fake([
        verdicts(a=False, b=True),
        {"items": [item("a", zh="還是錯")]},
        verdicts(a=False),
    ])
    res = review.review_items([item("a"), item("b")], kind="每日精選", check_links=False)
    assert [i["id"] for i in res.items] == ["b"]
    assert res.dropped == [{"id": "a", "reasons": ["a 有問題"]}]


def test_missing_verdict_and_bad_rewrite_are_dropped(fake):
    fake([
        verdicts(a=True),                                   # b 沒有被回覆
        {"items": [{"id": "b", "title": {"zh": "只有中文"}}]},  # 少了 en
    ])
    res = review.review_items([item("a"), item("b")], kind="每日精選", check_links=False)
    assert [i["id"] for i in res.items] == ["a"]
    assert res.dropped[0]["id"] == "b"
    assert "重寫失敗" in res.dropped[0]["reasons"]


def test_rewrite_api_error_drops_without_crash(fake):
    fake([verdicts(a=False), gemini.GeminiError("boom")])
    res = review.review_items([item("a")], kind="每日精選", check_links=False)
    assert res.items == [] and res.dropped[0]["id"] == "a"


def test_quota_exhausted_propagates(fake):
    fake([gemini.QuotaExhaustedError("daily")])
    with pytest.raises(gemini.QuotaExhaustedError):
        review.review_items([item("a")], kind="每日精選", check_links=False)


def test_input_not_mutated(fake):
    fake([verdicts(a=False), {"items": [item("a", zh="新")]}, verdicts(a=True)])
    original = item("a")
    review.review_items([original], kind="每日精選", check_links=False)
    assert original["title"]["zh"] == "原本的中文"


def test_duplicate_ids_rejected():
    with pytest.raises(ValueError):
        review.review_items([item("a"), item("a")], kind="x", check_links=False)


class FakeResp:
    def __init__(self, status):
        self.status_code = status

    def close(self):
        pass


class FakeSession:
    def __init__(self, by_url):
        self.by_url = by_url

    def get(self, url, **kwargs):
        r = self.by_url[url]
        if isinstance(r, Exception):
            raise r
        return FakeResp(r)


def test_dead_link_dropped_before_review(fake, monkeypatch):
    monkeypatch.setattr(review, "_session", FakeSession({
        "https://ok.example/1": 200,
        "https://gone.example/2": 404,
        "https://blocked.example/3": 403,
        "https://down.example/4": requests.ConnectionError("x"),
    }))
    g = fake([verdicts(a=True, c=True)])
    items = [item("a", url="https://ok.example/1"), item("b", url="https://gone.example/2"),
             item("c", url="https://blocked.example/3"), item("d", url="https://down.example/4")]
    res = review.review_items(items, kind="每日精選")
    assert [i["id"] for i in res.items] == ["a", "c"]
    assert [d["id"] for d in res.dropped] == ["b", "d"]
    # 打不開的連結不送去 AI 審查
    assert "gone.example" not in g.prompts[0]


def test_prompt_file_has_both_sections():
    parts = review._prompts()
    assert {"審查", "重寫"} <= set(parts)
    for key in ("{kind}", "{items}", "{guidance}"):
        assert key in parts["審查"] and key in parts["重寫"]
    assert "{problems}" in parts["重寫"]


def test_single_string_field_not_rewritten_by_default(fake):
    orig = {"id": "m1", "name": "Old Name"}
    g = fake([
        verdicts(m1=False),
        {"items": [{"id": "m1", "name": "New Name"}]},
        verdicts(m1=False),
    ])
    res = review.review_items([orig], kind="模型排行", check_links=False)
    assert "New Name" not in g.prompts[2]
    assert [d["id"] for d in res.dropped] == ["m1"]


def test_fill_does_not_expand_placeholders_inside_values():
    out = review._fill("P:{problems}\nI:{items}", "k", "", "DATA", problems="看 {items}")
    assert out == "P:看 {items}\nI:DATA"


def too_long(i):
    return "標題太長" if len(i["title"]["zh"]) > 6 else ""


def test_polish_shortens_items_that_passed(fake):
    g = fake([verdicts(a=True, b=True), {"items": [item("a", zh="短標題")]}, verdicts(a=True)])
    res = review.review_items([item("a", zh="很長很長的標題"), item("b", zh="短")], kind="每日精選",
                              check_links=False, polish=too_long)
    assert [i["title"]["zh"] for i in res.items] == ["短標題", "短"]
    assert "a：標題太長" in g.prompts[1] and '"id": "b"' not in g.prompts[1]


@pytest.mark.parametrize("replies", [
    [{"items": []}],                                              # 沒有重寫
    [{"items": [item("a", zh="改壞了")]}, verdicts(a=False)],      # 重寫後沒通過
    [gemini.GeminiError("busy")],
    [gemini.QuotaExhaustedError("quota")],
    [{"items": [item("a", zh="短標題")]}, gemini.QuotaExhaustedError("quota")],
])
def test_polish_never_loses_an_item_that_passed(fake, replies):
    fake([verdicts(a=True), *replies])
    res = review.review_items([item("a", zh="很長很長的標題")], kind="每日精選", check_links=False, polish=too_long)
    assert [i["title"]["zh"] for i in res.items] == ["很長很長的標題"]
    assert res.dropped == [] and res.rewritten == []


def test_polish_does_not_rescue_items_that_failed(fake):
    fake([verdicts(a=False, b=True), {"items": [item("b", zh="短標題")]}, verdicts(b=True)])
    res = review.review_items([item("a", zh="很長很長的標題"), item("b", zh="也是很長的標題")], kind="每日精選",
                              check_links=False, polish=too_long)
    assert [i["title"]["zh"] for i in res.items] == ["短標題"]
    assert [d["id"] for d in res.dropped] == ["a"]


def test_polish_error_in_a_mixed_batch(fake):
    first = verdicts(a=False, b=True)
    batch = [item("a"), item("b", zh="很長很長的標題")]
    only_b, both = {"items": [item("b", zh="短標題")]}, {"items": [item("a", zh="改好"), item("b", zh="短標題")]}
    # a 沒有重寫結果，第二次審查只是為了 b：出錯時拿掉 a、照常發布 b
    fake([first, only_b, gemini.QuotaExhaustedError("quota")])
    res = review.review_items(batch, kind="每日精選", check_links=False, polish=too_long)
    assert [i["title"]["zh"] for i in res.items] == ["很長很長的標題"]
    assert [d["id"] for d in res.dropped] == ["a"]
    # a 還等著複審：和以前一樣往外丟
    fake([first, both, gemini.QuotaExhaustedError("quota")])
    with pytest.raises(gemini.QuotaExhaustedError):
        review.review_items(batch, kind="每日精選", check_links=False, polish=too_long)


def test_polish_ignores_a_longer_version(fake):
    fake([verdicts(a=True), {"items": [item("a", zh="比原本還要更長很多很多的標題")]}, verdicts(a=True)])
    res = review.review_items([item("a", zh="很長很長的標題")], kind="每日精選", check_links=False, polish=too_long)
    assert res.items[0]["title"]["zh"] == "很長很長的標題" and res.rewritten == []


def test_polish_accepts_a_version_that_meets_the_limits_even_if_longer_overall(fake):
    original = {**item("a", zh="很長很長的標題"), "summary": {"zh": "短", "en": "Short"}}
    better = item("a", zh="短標題")
    better["summary"] = {"zh": "把標題拿掉的細節寫在這裡，所以比原本長", "en": "Summary"}
    fake([verdicts(a=True), {"items": [better]}, verdicts(a=True)])
    res = review.review_items([original], kind="每日精選", check_links=False, polish=too_long)
    assert res.items[0]["title"]["zh"] == "短標題" and res.items[0]["summary"] == better["summary"] and res.rewritten == ["a"]


def test_quota_exhausted_while_rewriting_a_mixed_batch_propagates(fake):
    # a 沒通過、b 只是太長：重寫時額度用完，a 還沒有結果，要往外丟
    fake([verdicts(a=False, b=True), gemini.QuotaExhaustedError("quota")])
    with pytest.raises(gemini.QuotaExhaustedError):
        review.review_items([item("a"), item("b", zh="很長很長的標題")], kind="每日精選",
                            check_links=False, polish=too_long)
