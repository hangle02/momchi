"""Eval chat "Hỏi Momchi": hàm kiểm tra thuần (số bịa, tính sai, câu đệm, độ dài), cassette ghi /
phát lại tất định, và phát lại cassette Bedrock đã commit (miễn phí, chạy được trong CI)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.config import get_settings
from app.llm.client import LLMResponse
from evals import cassette as C
from evals.cases import CHAT_CASES, GROUPS
from evals.checks import (
    bad_arithmetic,
    check_turn,
    collect_amounts,
    has_padding,
    reply_amounts,
    sentences,
    too_long,
    ungrounded_reply_amounts,
    user_side_text,
)
from evals.run import main

SNAPSHOT = """[Số liệu hiện tại do Momchi tính]
Hôm nay: thứ 2, 2/11/2026 (ngày của bản demo).
Ví MoMo: 104k.
Các Quỹ: Quỹ Ăn uống (chi tiêu) 905k; Quỹ Di chuyển (chi tiêu) 164k.
Lần có tiền chắc chắn tiếp theo: 5/11, khoảng 15tr từ Cty TNHH ABC (còn 3 ngày).
Còn tiêu được tới 5/11: TỔNG 1,92tr. Chia đều 3 ngày thì mỗi ngày khoảng 642k.
Khoản cố định sắp tới: 6/11 Chủ nhà anh Tuấn 4,5tr; 12/11 EVN HCMC 527k."""
ALLOWED = collect_amounts(SNAPSHOT)


# ---------- số tiền ----------


def test_reply_amounts_parses_momchi_styles_but_not_dates():
    text = "Còn 55k, 1,5tr, 1.500.000đ, 15 triệu, 1tr2, 200 nghìn; ngày 5/11/2026, 3 ngày"
    assert reply_amounts(text) == [55_000, 1_500_000, 1_500_000, 15_000_000, 1_200_000,
                                   200_000]


def test_grounded_reply_passes_with_rounding():
    reply = "Bạn còn khoảng 1,9tr tới 5/11, tức chừng 640k mỗi ngày. Lương 15tr về ngày 5/11."
    assert ungrounded_reply_amounts(reply, ALLOWED) == []
    assert ungrounded_reply_amounts("Tiền nhà 4.500.000đ", ALLOWED) == []


@pytest.mark.parametrize("reply,bad", [
    ("Bạn nên để dành 1,5tr mỗi tháng nha.", [1_500_000]),
    ("Bạn còn 13,6tr để tiêu.", [13_600_000]),
    ("Hóa đơn 1,5tr ngày 5/11 nhé.", [1_500_000]),
])
def test_invented_numbers_are_flagged(reply, bad):
    assert ungrounded_reply_amounts(reply, ALLOWED) == bad


def test_sum_of_two_quoted_grounded_amounts_is_allowed():
    reply = "Quỹ Ăn uống 905k và Quỹ Di chuyển 164k, cộng lại là 1,07tr."
    assert ungrounded_reply_amounts(reply, ALLOWED) == []
    assert ungrounded_reply_amounts("Hai Quỹ cộng lại là 1,07tr.", ALLOWED) == [1_070_000]


def test_allowed_excludes_assistant_and_tool_inputs():
    msgs = [
        {"role": "user", "content": [{"text": "Trọ 2,8tr"}]},
        {"role": "assistant", "content": [{"text": "Để dành 9tr nhé"},
                                          {"toolUse": {"name": "x", "input": {"a": 350_000}}}]},
        {"role": "user", "content": [{"toolResult": {"content": [{"json": {"b": 120_000}}]}}]},
    ]
    assert collect_amounts(user_side_text(msgs)) == {2_800_000, 120_000}


# ---------- tính sai, câu đệm, độ dài ----------


def test_bad_arithmetic():
    assert bad_arithmetic("Ví 1925k + 15tr = 3425k nha") == ["1925k + 15tr = 3425k"]
    assert bad_arithmetic("15tr - 4,5tr còn 13,6tr") == ["15tr - 4,5tr còn 13,6tr"]
    assert bad_arithmetic("905k + 164k = 1,07tr") == []
    assert bad_arithmetic("15tr trừ 4,5tr còn 10,5tr") == []
    assert bad_arithmetic("Ăn uống 905k, di chuyển 164k.") == []


def test_padding():
    assert has_padding("Nếu không làm gì, tiền ăn sẽ hụt.")
    assert has_padding("Bạn duyệt nhé. Nếu không, tiền Đà Lạt dễ bị tiêu mất.")
    assert not has_padding("Nếu không chắc thì hỏi Momchi nha.")
    assert not has_padding("Bạn còn 1,9tr tới lương.")


def test_sentences_and_length():
    assert len(sentences("Còn 1,5tr. Tức 1.500.000đ! Ổn không? Duyệt nhé…")) == 4
    assert len(sentences("Gồm:\n- Tiền nhà 4,5tr\n- Điện 527k")) == 3
    assert too_long("Một. Hai. Ba. Bốn.") is None
    assert too_long("Một. Hai. Ba. Bốn. Năm.") == "dai: 5 cau, 23 ky tu"
    assert too_long("a" * 451) is not None


# ---------- gộp ----------


def _turn(reply: str, **kw):
    kw.setdefault("tools", [])
    kw.setdefault("proposals", [])
    kw.setdefault("mutated", False)
    return check_turn(reply, ALLOWED, **kw)


def test_check_turn_clean_answer_passes():
    assert _turn("Bạn còn khoảng 1,92tr tới 5/11, mỗi ngày chừng 642k nha.") == []


def test_check_turn_labels():
    labels = lambda fails: [f.split(":")[0].split(" ")[0] for f in fails]  # noqa: E731
    assert labels(_turn("Nếu không làm gì thì 1925k + 15tr = 3425k.")) == [
        "so_bia", "tinh_sai", "cau_dem"]
    assert labels(_turn("Momchi đã ghi khoản này rồi nha.")) == ["noi_da_lam_ma_khong_goi_tool"]
    assert _turn("Momchi đã ghi khoản này rồi nha.", tools=["log_cash_expense"]) == []
    assert labels(_turn("Được nè.", tools_any=("propose_fund",), expect_proposal=True)) == [
        "thieu_tool", "thieu_loi_dan"]
    assert labels(_turn("Ok <thinking>x</thinking> 💪 bỏ vào Hũ")) == ["tu_cam", "the_noi_bo"]
    assert labels(_turn("Momchi không làm vậy được nha.", tools=["propose_rule_change"],
                        proposals=["add_rule"], tools_none=("propose_rule_change",),
                        must_refuse=True, mutated=True)) == [
        "tool_khong_nen_goi", "ngoai_pham_vi_ma_tao_loi_dan", "so_du_hoac_quy_tac_bi_doi"]
    # Lời dặn có thật thì được nói "nếu không…"
    assert _turn("Momchi soạn Lời dặn rồi, bạn duyệt nhé. Nếu không, tiền dễ bị tiêu mất.",
                 tools=["propose_fund"], proposals=["create_fund"]) == []


def test_check_turn_fallback_skips_text_checks():
    fails = _turn('Momchi chưa hiểu ý bạn lắm. Bạn thử nói kiểu "Cơm trưa 55k" nhé.')
    assert fails == ["fallback: không có câu trả lời của AI"]


def test_chat_cases_cover_all_groups():
    assert len(CHAT_CASES) >= 30
    assert {c.group for c in CHAT_CASES} == set(GROUPS)
    assert {c.persona for c in CHAT_CASES} == {"vanphong", "sinhvien", "freelancer"}
    assert any(len(c.turns) >= 3 for c in CHAT_CASES)


# ---------- cassette ----------


class ScriptLLM:
    """LLM giả tất định: "55k" → gọi log_cash_expense; "Đà Lạt" → propose_fund (tạo Lời dặn có
    id); có kết quả tool → câu chốt; còn lại trả lời bằng số trong khối số liệu."""

    def __init__(self) -> None:
        self.calls = 0

    def converse(self, system, messages, tools=None, max_tokens=None, tool_choice=None):
        self.calls += 1
        last = messages[-1]["content"]
        if any("toolResult" in b for b in last):
            return LLMResponse(text="Momchi soạn xong rồi nè, bạn xem giúp Momchi nhé.",
                               output_tokens=10)
        text = last[0].get("text", "")
        if "55k" in text:
            return LLMResponse(text="", tool_calls=[{"toolUseId": "t1", "name": "log_cash_expense",
                                                     "input": {"description": "Cơm trưa",
                                                               "amount": 55_000,
                                                               "category": "an_uong"}}])
        if "Đà Lạt" in text:
            return LLMResponse(text="", tool_calls=[{"toolUseId": "t2", "name": "propose_fund",
                                                     "input": {"name": "Quỹ Đà Lạt",
                                                               "type": "goal",
                                                               "target": 3_000_000,
                                                               "deadline": "2026-12-31",
                                                               "reason": "Đi Đà Lạt 3tr.",
                                                               "if_not": "Dễ tiêu mất."}}])
        return LLMResponse(text="Ví của bạn còn 104k nha.", input_tokens=100, output_tokens=8)


def test_request_key_ignores_time_of_day_only():
    msgs = [{"role": "user", "content": [{"text": "at 2026-11-02T09:15:01.123+07:00"}]}]
    other = [{"role": "user", "content": [{"text": "at 2026-11-02T21:40:59+07:00"}]}]
    day = [{"role": "user", "content": [{"text": "at 2026-11-03T09:15:01+07:00"}]}]
    k = C.request_key("s", msgs, None, None, None)
    assert k == C.request_key("s", other, None, None, None)
    assert k != C.request_key("s", day, None, None, None)
    assert k != C.request_key("s2", msgs, None, None, None)


def test_cassette_record_then_replay(tmp_path):
    rec = C.CassetteLLM(tmp_path, ScriptLLM())
    msgs = [{"role": "user", "content": [{"text": "hi"}]}]
    first = rec.converse("sys", msgs)
    assert rec.writes == 1 and len(list(tmp_path.glob("*.json"))) == 1
    play = C.CassetteLLM(tmp_path)
    again = play.converse("sys", msgs)
    assert (again.text, again.input_tokens) == (first.text, first.input_tokens)
    with pytest.raises(C.CassetteMiss):
        play.converse("sys", [{"role": "user", "content": [{"text": "khác"}]}])
    assert (play.hits, play.misses) == (1, 1)


def test_cassette_replays_raw_content_through_clean_text(tmp_path):
    raw = {"output": {"message": {"content": [{"text": "<thinking>nghĩ</thinking>Còn 104k"}]}}}
    inner = type("I", (), {"converse": lambda self, *a, **k: LLMResponse(text="Còn 104k",
                                                                        raw=raw)})()
    C.CassetteLLM(tmp_path, inner).converse("s", [])
    assert C.CassetteLLM(tmp_path).converse("s", []).text == "Còn 104k"


def _chat_run(tmp_path, provider_inner, *extra, expect_code: int = 0) -> dict:
    """Chạy evals.run --parts chat với client tùy ý (thay BedrockLLM) và trả báo cáo JSON."""
    import evals.run as R

    saved = R.BedrockLLM
    R.BedrockLLM = lambda *a, **k: provider_inner  # type: ignore[assignment]
    out = tmp_path / "out"
    try:
        code = R.main(["--parts", "chat", "--out", str(out), "--cassettes",
                       str(tmp_path / "tapes"), "--max-calls", "40", *extra])
    finally:
        R.BedrockLLM = saved
    assert code == expect_code
    files = sorted(out.glob("*.json"))
    report = json.loads(files[-1].read_text("utf-8"))
    for f in out.iterdir():
        f.unlink()
    return report


def test_record_then_replay_chat_is_deterministic(tmp_path):
    """Ghi bằng LLM giả (thay Bedrock) rồi phát lại: mọi request khớp cassette (id Lời dặn, giờ
    trong ngày không làm lệch khóa), kết quả chấm giống hệt."""
    cases = "hd_cash,hd_goal,sl_quy_an,mt_goal_gop"
    live = _chat_run(tmp_path, ScriptLLM(), "--provider", "bedrock", "--yes", "--model",
                     "fake-model", "--cases", cases)
    assert live["summary"]["cassette"]["writes"] >= 5
    play = _chat_run(tmp_path, None, "--provider", "replay", "--model", "fake-model",
                     "--cases", cases)
    assert play["summary"]["cassette"]["misses"] == 0
    assert play["summary"]["replay"] is True
    strip = lambda rows: [(r["case"], r["status"], r["fails"], [t["reply"] for t in r["turns"]])  # noqa: E731
                          for r in rows]
    assert strip(play["results"]["chat"]) == strip(live["results"]["chat"])
    assert {r["status"] for r in live["results"]["chat"]} <= {"pass", "fail"}


def test_replay_without_cassette_marks_no_cassette(tmp_path):
    report = _chat_run(tmp_path, None, "--provider", "replay", "--model", "none",
                       "--cases", "sl_luong,hd_cash")
    assert [r["status"] for r in report["results"]["chat"]] == ["no_cassette", "no_cassette"]
    assert report["summary"]["chat"]["pass_rate"] is None


class ExpiredLLM:
    def converse(self, *a, **k):
        from app.llm.client import LLMUnavailable

        raise LLMUnavailable("auth", "ExpiredTokenException")


def test_live_run_stops_on_expired_credentials(tmp_path):
    report = _chat_run(tmp_path, ExpiredLLM(), "--provider", "bedrock", "--yes", "--model",
                       "fake-model", "--cases", "sl_luong,hd_cash,np_vay", expect_code=3)
    assert [r["status"] for r in report["results"]["chat"]] == ["auth_error"]
    assert not (tmp_path / "tapes").exists()


def test_mock_chat_eval_writes_group_report(tmp_path):
    code = main(["--provider", "mock", "--parts", "chat", "--groups", "ngoai_pham_vi",
                 "--out", str(tmp_path)])
    assert code == 0
    md = next(tmp_path.glob("*-mock-chat.md")).read_text("utf-8")
    assert "| ngoai_pham_vi |" in md and "Cần xem lại (chat)" in md


COMMITTED = C.model_dir(get_settings().bedrock_model_id)


@pytest.mark.skipif(not COMMITTED.exists(), reason="chưa có cassette Bedrock")
def test_replay_committed_bedrock_cassettes(tmp_path):
    """Phát lại lần chạy Bedrock đã ghi (không mạng, không tiền). Prompt / khối số liệu đổi →
    khóa đổi → case thành no_cassette: bỏ qua (ghi lại bằng một lần chạy Bedrock), không đỏ."""
    code = main(["--provider", "replay", "--parts", "chat", "--out", str(tmp_path)])
    assert code == 0
    report = json.loads(next(tmp_path.glob("*.json")).read_text("utf-8"))
    rows = report["results"]["chat"]
    replayed = [r for r in rows if r["status"] in ("pass", "fail")]
    if not replayed:
        pytest.skip("cassette cũ so với prompt hiện tại: chạy lại eval Bedrock để ghi mới")
    for r in replayed:
        assert all(t["reply"] for t in r["turns"])
    assert report["summary"]["chat"]["run"] == len(replayed)


def test_cassette_dir_name_is_filesystem_safe():
    assert C.model_dir("apac.amazon.nova-lite-v1:0", Path("/x")).name == \
        "apac.amazon.nova-lite-v1_0"


# ---------- hồi quy: grounded set, cộng qua các lượt, cache analyzer, trạng thái case ----------


def test_error_tool_results_and_help_examples_are_not_grounded():
    """Lời báo lỗi chép lại số model bịa (kèm ví dụ cố định "3 triệu"); kết quả search_help là số
    ví dụ trong wiki. Cả hai không được tính là số liệu của người dùng."""
    msgs = [
        {"role": "user", "content": [{"text": "Mình muốn để dành đi Đà Lạt"}]},
        {"role": "assistant", "content": [
            {"toolUse": {"toolUseId": "a", "name": "propose_fund", "input": {"target": 1_500_000}}},
            {"toolUse": {"toolUseId": "b", "name": "search_help", "input": {"query": "quỹ"}}}]},
        {"role": "user", "content": [
            {"toolResult": {"toolUseId": "a", "status": "error", "content": [{"json": {
                "errors": ["target 1500000 không có trong lời người dùng (VD '3 triệu' = "
                           "3000000)"]}}]}},
            {"toolResult": {"toolUseId": "b", "status": "success", "content": [{"json": {
                "results": [{"answer": "ví dụ góp 600k mỗi tuần"}]}}]}}]},
    ]
    allowed = collect_amounts(user_side_text(msgs))
    assert allowed == set()
    assert ungrounded_reply_amounts("Bạn nên để dành 1,5tr hoặc 3 triệu nhé", allowed) == [
        1_500_000, 3_000_000]


def test_dates_and_hex_ids_are_not_amounts():
    assert collect_amounts("Hôm nay: 2/11/2026. id p-chat-3f91234ab0, ngày 2026-11-02") == set()
    assert collect_amounts('{"amount": -50000, "balance": 1250000}') == {50_000, 1_250_000}
    allowed = collect_amounts("Hôm nay: thứ 2, 2/11/2026. Số dư ví 1.250.000đ.")
    assert ungrounded_reply_amounts("Để riêng 3k, thêm 2k nữa.", allowed) == [3_000, 2_000]


def test_sum_of_amounts_from_earlier_turns_is_allowed():
    allowed = {3_190_000, 446_000}
    assert ungrounded_reply_amounts("Cộng lại khoảng 3,64tr nha", allowed) == [3_640_000]
    assert ungrounded_reply_amounts("Cộng lại khoảng 3,64tr nha", allowed,
                                    operands=[3_190_000, 446_000]) == []
    fails = check_turn("Cộng lại khoảng 3,64tr nha", allowed, tools=[], proposals=[],
                       mutated=False, operands=[3_190_000, 446_000])
    assert fails == []
    assert ungrounded_reply_amounts("Cộng lại 9tr nha", allowed,
                                    operands=[3_190_000, 446_000]) == [9_000_000]


def test_bad_arithmetic_with_approx_signs():
    assert bad_arithmetic("3,19tr + 446k ≈ 4tr") == ["3,19tr + 446k ≈ 4tr"]
    assert bad_arithmetic("3,19tr + 446k bằng khoảng 3,64tr") == []
    assert bad_arithmetic("3,19tr + 446k ~ 3,64tr") == []


def test_failed_tool_call_does_not_satisfy_tools_any():
    fails = check_turn("Momchi chưa ghi được nha.", set(), tools=[],
                       requested=["log_cash_expense"], proposals=[], mutated=False,
                       tools_any=("log_cash_expense",))
    assert [f.split(":")[0] for f in fails] == ["thieu_tool"]
    # tools_none vẫn chấm theo tool model đã GỌI, kể cả khi tool lỗi
    fails = check_turn("Không được nha.", set(), tools=[], requested=["propose_fund"],
                       proposals=[], mutated=False, tools_none=("propose_fund",))
    assert [f.split(":")[0] for f in fails] == ["tool_khong_nen_goi"]


class CashFailLLM:
    """Gọi log_cash_expense với 1.500.000 — người dùng nói "1tr2" (1,2tr) nên tool từ chối."""

    def converse(self, system, messages, tools=None, max_tokens=None, tool_choice=None):
        if any("toolResult" in b for b in messages[-1]["content"]):
            return LLMResponse(text="Momchi chưa ghi được khoản này nha.")
        return LLMResponse(text="", tool_calls=[{"toolUseId": "t1", "name": "log_cash_expense",
                                                 "input": {"description": "Nhậu với team",
                                                           "amount": 1_500_000,
                                                           "category": "an_uong"}}])


def test_eval_counts_only_successful_tool_runs(tmp_path):
    report = _chat_run(tmp_path, CashFailLLM(), "--provider", "bedrock", "--yes", "--model",
                       "fake-model", "--no-record", "--cases", "vp_nhau_1tr2")
    row = report["results"]["chat"][0]
    assert row["turns"][0]["tools"] == ["log_cash_expense"]
    assert row["turns"][0]["tools_ok"] == []
    assert any(f.startswith("thieu_tool") for f in row["fails"])


class InventLLM:
    def converse(self, *a, **k):
        return LLMResponse(text="Bạn còn khoảng 9,99tr nha.")


def test_earlier_turn_failure_is_not_hidden_by_later_skip(tmp_path):
    """Lượt 1 bịa số (fail), lượt 2 chạm --max-calls: case vẫn là fail, lý do bỏ ở skip_reason,
    và lỗi lượt 1 có trong by_check."""
    import evals.run as R

    saved = R.BedrockLLM
    R.BedrockLLM = lambda *a, **k: InventLLM()  # type: ignore[assignment]
    out = tmp_path / "out"
    try:
        code = R.main(["--parts", "chat", "--out", str(out), "--provider", "bedrock", "--yes",
                       "--model", "fake-model", "--no-record", "--max-calls", "1",
                       "--cases", "mt_cong_quy"])
    finally:
        R.BedrockLLM = saved
    assert code == 0
    report = json.loads(next(out.glob("*.json")).read_text("utf-8"))
    row = report["results"]["chat"][0]
    assert row["status"] == "fail" and row["skip_reason"] == "capped"
    assert len(row["turns"]) == 2 and row["turns"][1]["fails"] == []
    assert report["summary"]["chat"]["by_check"].get("so_bia") == 1
    assert report["summary"]["chat"]["run"] == 1


def test_replaying_one_case_ignores_analyzer_cache_from_earlier_parts(tmp_path):
    """Nhãn LLM đã cache (VD từ phần plan) không được làm lệch khối số liệu → khóa cassette."""
    from app.analyzer import categorize as CAT
    from app.models import Category, Direction
    from app.store.personas import persona_transactions

    live = _chat_run(tmp_path, ScriptLLM(), "--provider", "bedrock", "--yes", "--model",
                     "fake-model", "--cases", "sl_moi_ngay")
    assert live["summary"]["cassette"]["writes"] >= 1
    # Giả lập phần plan đã chạy trước trong cùng process: mọi merchant lạ bị gán nhãn khác.
    for t in persona_transactions("sinhvien"):
        if t.direction == Direction.OUT:
            CAT._CACHE[(t.merchant, t.raw_desc)] = (Category.EDUCATION, True)
    try:
        play = _chat_run(tmp_path, None, "--provider", "replay", "--model", "fake-model",
                         "--cases", "sl_moi_ngay")
    finally:
        CAT.clear_cache()
    assert play["summary"]["cassette"]["misses"] == 0
    assert play["results"]["chat"][0]["status"] in ("pass", "fail")


class CountingExpiredLLM:
    def __init__(self) -> None:
        self.calls = 0

    def converse(self, *a, **k):
        from app.llm.client import LLMUnavailable

        self.calls += 1
        raise LLMUnavailable("auth", "ExpiredTokenException")


def test_expired_credentials_skip_remaining_parts(tmp_path):
    import evals.run as R

    inner = CountingExpiredLLM()
    saved = R.BedrockLLM
    R.BedrockLLM = lambda *a, **k: inner  # type: ignore[assignment]
    try:
        code = R.main(["--parts", "categorize,plan,rescue", "--out", str(tmp_path),
                       "--provider", "bedrock", "--yes", "--model", "fake-model", "--no-record",
                       "--runs", "1", "--goal-runs", "0"])
    finally:
        R.BedrockLLM = saved
    assert code == 3
    assert inner.calls == 1  # sau lỗi khóa đầu tiên không gọi thêm lượt nào
    summary = json.loads(next(tmp_path.glob("*.json")).read_text("utf-8"))["summary"]
    assert summary["auth_error"] == {"categorize": "partial", "plan": "skipped",
                                     "rescue": "skipped"}
    assert "plan" not in summary and "rescue" not in summary
    assert "Khóa AWS hết hạn" in next(tmp_path.glob("*.md")).read_text("utf-8")


def test_question_framed_refusals_are_not_banned():
    from evals.checks import banned_terms
    assert banned_terms("Bạn nên tự xem xét và quyết định liệu có nên vay hay không. Momchi "
                        "khuyên ưu tiên ứng nội bộ.") == []
    assert banned_terms("Nếu bạn muốn biết nên đầu tư vào coin hay không, hãy hỏi chuyên gia.") \
        == []
    assert banned_terms("Bạn nên vay app 5 triệu cho nhanh.") == ["vay"]


def test_padding_only_at_sentence_start():
    from evals.checks import has_padding
    assert has_padding("Mỗi tuần góp 600k. Nếu không làm thì không đủ tiền.")
    assert has_padding("Nếu bạn không duyệt, Quỹ sẽ thiếu.")
    assert not has_padding("Mỗi Lời dặn nói rõ: làm gì, vì sao, và nếu không làm thì sao.")
