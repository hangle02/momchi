"""Analyzer: kiểm tra bằng đáp án `labels`, `receivables`, `patterns` trong dữ liệu persona."""

import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.analyzer import analyze, label_transactions
from app.analyzer import categorize as cat_mod
from app.analyzer.categorize import categorize
from app.analyzer.income import forecast_income
from app.analyzer.receivables import find_group_payments, receivables
from app.analyzer.recurring import find_recurring
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import Analysis, Category, Direction, PaymentChannel, Transaction
from app.store.memory import PERSONA_DIR

TODAY = date(2026, 11, 2)
PERSONAS = ["sinhvien", "vanphong", "freelancer"]


@pytest.fixture(autouse=True)
def _fresh_llm_cache():
    cat_mod.clear_cache()
    yield
    cat_mod.clear_cache()


def persona(pid: str) -> tuple[list[Transaction], dict]:
    data = json.loads((PERSONA_DIR / f"{pid}.json").read_text(encoding="utf-8"))
    return [Transaction(**t) for t in data["transactions"]], data


def tx(i: int, d: date, amount: int, merchant: str, desc: str = "",
       direction: Direction = Direction.OUT) -> Transaction:
    return Transaction(id=f"t{i}", date=d, amount=amount, direction=direction, merchant=merchant,
                       raw_desc=desc, channel=PaymentChannel.TRANSFER)


# ---------- Độ chính xác trên persona ----------


@pytest.mark.parametrize("pid", PERSONAS)
def test_category_accuracy_at_least_90pct(pid):
    txs, data = persona(pid)
    labeled, _ = label_transactions(txs, TODAY, MockLLM())
    correct = sum(t.category == data["labels"][t.id]["category"] for t in labeled)
    assert correct / len(labeled) >= 0.9


@pytest.mark.parametrize("pid", PERSONAS)
def test_recurring_accuracy_at_least_95pct(pid):
    txs, data = persona(pid)
    labeled, _ = label_transactions(txs, TODAY, MockLLM())
    correct = sum(t.is_recurring == data["labels"][t.id]["is_recurring"] for t in labeled)
    assert correct / len(labeled) >= 0.95


@pytest.mark.parametrize("pid", PERSONAS)
def test_finds_every_unexpected_expense(pid):
    txs, data = persona(pid)
    a = analyze(txs, TODAY, MockLLM())
    truth = {tid for tid, lab in data["labels"].items() if lab["is_unexpected"]}
    found = {t.id for t in a.unexpected}
    assert truth <= found
    assert len(found - truth) <= 1  # không báo động lung tung
    assert all(t.is_unexpected for t in a.unexpected)


@pytest.mark.parametrize("pid", PERSONAS)
def test_finds_receivables(pid):
    txs, data = persona(pid)
    a = analyze(txs, TODAY, MockLLM())
    got = {(r.amount, r.since) for r in a.receivables}
    want = {(r["amount"], date.fromisoformat(r["since"])) for r in data["receivables"]}
    assert got == want


def test_receivable_named_after_tra_ho():
    txs, _ = persona("sinhvien")
    rs = {r.since: r for r in analyze(txs, TODAY, MockLLM()).receivables}
    assert rs[date(2026, 9, 26)].who == "Linh"  # "Vé xem phim 2 người (trả hộ Linh)"
    assert rs[date(2026, 10, 18)].who == "1 bạn trong nhóm"  # lẩu 4 người, 2 bạn đã trả


@pytest.mark.parametrize("pid", PERSONAS)
def test_rhythms_and_restock_cycles_match_patterns(pid):
    txs, data = persona(pid)
    a = analyze(txs, TODAY, MockLLM())
    lumps = {r.category: r for r in a.rhythms if r.cadence == "weekly_lump"}
    for want in data["patterns"]["rhythms"]:
        r = lumps[want["category"]]
        assert r.lump_weekday == want["lump_weekday"]
        assert abs(r.typical_lump - want["typical_lump"]) <= 0.15 * want["typical_lump"]
    if not data["patterns"]["rhythms"]:
        assert not lumps
    cycles = {c.merchant: c for c in a.restock_cycles}
    for want in data["patterns"]["restock_cycles"]:
        c = cycles[want["merchant"]]
        assert abs(c.interval_days - want["interval_days"]) <= 0.1 * want["interval_days"]


# ---------- Thu nhập ----------


def test_income_type_and_forecast_certainty():
    vp = analyze(persona("vanphong")[0], TODAY, MockLLM())
    assert vp.income_type == "regular"
    assert [(f.date, f.amount, f.certainty) for f in vp.upcoming_income] == [
        (date(2026, 11, 5), 15_000_000, 1.0)]

    sv = analyze(persona("sinhvien")[0], TODAY, MockLLM())
    assert sv.income_type == "variable"
    me = [(f.date, f.certainty) for f in sv.upcoming_income if f.source == "Mẹ"]
    assert me == [(date(2026, 11, 2), 1.0), (date(2026, 12, 2), 1.0)]
    tutor = [f for f in sv.upcoming_income if f.source == "Phụ huynh bé Na"]
    assert tutor and all(0 < f.certainty < 1 for f in tutor)

    fl = analyze(persona("freelancer")[0], TODAY, MockLLM())
    assert fl.income_type == "variable"
    assert fl.upcoming_income and all(f.certainty < 1 for f in fl.upcoming_income)
    assert all(TODAY <= f.date <= date(2026, 12, 2) for f in fl.upcoming_income)


def test_friend_repayments_are_not_income():
    txs, _ = persona("sinhvien")
    a = analyze(txs, TODAY, MockLLM())
    oct_income = sum(t.amount for t in txs if t.direction == Direction.IN
                     and t.date.month == 10 and t.merchant not in {"Trần Huy", "Phạm An"})
    assert a.income_by_month["2026-10"] == oct_income
    labeled, _ = label_transactions(txs, TODAY, MockLLM())
    assert {t.category for t in labeled if t.merchant in {"Trần Huy", "Phạm An"}} == {
        Category.TRANSFER}


def test_irregular_sources_seen_once_are_not_forecast():
    txs = [tx(1, date(2026, 10, 3), 2_000_000, "Khách lẻ", "Thanh toán", Direction.IN)]
    labeled, _ = categorize(txs, llm=MockLLM())
    assert forecast_income(labeled, [], TODAY) == []


# ---------- Khoản định kỳ ----------


def test_recurring_payments_with_day_of_month():
    a = analyze(persona("vanphong")[0], TODAY, MockLLM())
    rec = {r.merchant: r for r in a.recurring}
    assert rec["Chủ nhà anh Tuấn"].amount == 4_500_000
    assert rec["Chủ nhà anh Tuấn"].day_of_month == 6
    assert rec["EVN HCMC"].category == Category.HOUSING  # điện dao động theo mùa vẫn là định kỳ
    assert "Watsons" not in rec  # chu kỳ mua (ngày trôi dần), không phải hóa đơn
    assert "Cty TNHH ABC" not in rec  # khoản thu không nằm trong danh sách chi định kỳ


def test_amount_outside_10pct_is_not_recurring():
    amounts = [100_000, 150_000, 100_000, 60_000]
    txs = [tx(i, date(2026, 5 + i, 8), a, "Shop X", "mua đồ") for i, a in enumerate(amounts)]
    labeled, _ = categorize(txs, llm=MockLLM())
    assert find_recurring(labeled) == []
    same = [tx(i, date(2026, 5 + i, 8), 100_000 + i * 2_000, "Shop X", "mua đồ")
            for i in range(4)]
    labeled, _ = categorize(same, llm=MockLLM())
    assert [g.merchant for g in find_recurring(labeled)] == ["Shop X"]


# ---------- Chi bất thường ----------


def test_weekly_groceries_and_restock_are_never_unexpected():
    a = analyze(persona("vanphong")[0], TODAY, MockLLM())
    merchants = {t.merchant for t in a.unexpected}
    assert not merchants & {"WinMart", "Co.opmart", "Watsons"}


# ---------- Khoản phải thu ----------


def test_partial_repayment_within_7_days_only():
    d = date(2026, 10, 1)
    txs = [
        tx(1, d, 600_000, "Nhà hàng", "Ăn nhóm 3 người, mình trả trước"),
        tx(2, date(2026, 10, 3), 200_000, "Bạn A", "gửi tiền ăn", Direction.IN),
        tx(3, date(2026, 10, 20), 200_000, "Bạn B", "gửi tiền ăn", Direction.IN),  # quá 7 ngày
    ]
    rs = receivables(find_group_payments(txs))
    assert [(r.amount, r.since) for r in rs] == [(200_000, d)]
    full = txs[:2] + [tx(4, date(2026, 10, 5), 200_000, "Bạn B", "ck", Direction.IN)]
    assert receivables(find_group_payments(full)) == []


# ---------- Phân loại bằng LLM (MockLLM) ----------


def _unknown_txs() -> list[Transaction]:
    return [
        tx(1, date(2026, 10, 1), 120_000, "Tiệm Cô Ba", "thanh toan"),
        tx(2, date(2026, 10, 8), 130_000, "Tiệm Cô Ba", "thanh toan"),
        tx(3, date(2026, 10, 9), 156_000, "Grab", "GrabMart - đơn tạp hóa"),
        tx(4, date(2026, 10, 9), 45_000, "Grab", "GrabFood - đơn đồ ăn"),  # chắc chắn, không gửi
    ]


def _tool_reply(items: list[dict]) -> LLMResponse:
    return LLMResponse(text="", tool_calls=[
        {"name": "classify_transactions", "input": {"items": items}}])


def test_low_confidence_batch_sent_once_as_summary():
    llm = MockLLM([_tool_reply([{"key": 0, "category": "mua_sam"},
                                {"key": 1, "category": "an_uong"}])])
    labeled, uncertain = categorize(_unknown_txs(), llm=llm)
    assert len(llm.calls) == 1
    prompt = llm.calls[0]["messages"][0]["content"][0]["text"]
    assert "Tiệm Cô Ba" in prompt and "GrabFood" not in prompt
    assert '"count": 2' in prompt  # gửi tóm tắt nhóm, không gửi từng giao dịch
    assert llm.calls[0]["tools"][0]["toolSpec"]["inputSchema"]["json"]["properties"]["items"]
    cats = {t.id: t.category for t in labeled}
    assert cats == {"t1": Category.SHOPPING, "t2": Category.SHOPPING, "t3": Category.FOOD,
                    "t4": Category.FOOD}
    assert uncertain == set()


def test_llm_bad_json_retries_then_succeeds():
    llm = MockLLM([
        LLMResponse(text="không phải json"),
        _tool_reply([{"key": 9, "category": "an_uong"}]),  # key lạ → lỗi
        _tool_reply([{"key": 0, "category": "an_uong"}, {"key": 1, "category": "mua_sam"}]),
    ])
    labeled, _ = categorize(_unknown_txs(), llm=llm)
    assert len(llm.calls) == 3
    assert "Lần trước bị lỗi" in llm.calls[1]["messages"][0]["content"][0]["text"]
    assert {t.id: t.category for t in labeled}["t3"] == Category.SHOPPING


def test_llm_fails_falls_back_to_keywords_and_is_cached():
    llm = MockLLM([LLMResponse(text="{}")] * 3)
    labeled, uncertain = categorize(_unknown_txs(), llm=llm)
    assert len(llm.calls) == 3
    cats = {t.id: t.category for t in labeled}
    assert cats["t1"] == Category.OTHER and cats["t3"] == Category.FOOD  # từ khóa GrabMart
    assert uncertain == {"t1", "t2", "t3"}
    categorize(_unknown_txs(), llm=llm)
    assert len(llm.calls) == 3  # không gọi lại LLM cho cùng nhóm giao dịch


def test_llm_must_not_label_spending_as_income():
    llm = MockLLM([_tool_reply([{"key": 0, "category": "thu_nhap"}])] * 3)
    labeled, _ = categorize(_unknown_txs(), llm=llm)
    assert all(t.category != Category.INCOME for t in labeled)


# ---------- Insight & API ----------


@pytest.mark.parametrize("pid", PERSONAS)
def test_three_to_five_data_insights(pid):
    a = analyze(persona(pid)[0], TODAY, MockLLM())
    assert 3 <= len(a.insights) <= 5
    assert a.insights[0].kind == "income_pattern"
    Analysis.model_validate_json(a.model_dump_json())  # JSON hóa được


def test_only_transactions_until_today():
    txs, _ = persona("sinhvien")
    a = analyze(txs, date(2026, 10, 15), MockLLM())
    assert max(a.income_by_month) == "2026-10"
    assert all(r.since <= date(2026, 10, 15) for r in a.receivables)
    assert all(t.date <= date(2026, 10, 15) for t in a.unexpected)


def test_analysis_endpoint_uses_real_analyzer():
    client = TestClient(app)
    for pid in PERSONAS:
        r = client.get(f"/api/users/{pid}/analysis", headers={"X-Demo-Session": "test-analyzer"})
        assert r.status_code == 200, r.text
        a = Analysis.model_validate(r.json())
        assert a.recurring and a.insights
    assert client.get("/api/users/khong-ton-tai/analysis").status_code == 404


# ---------- Hồi quy từ review A1 ----------


def test_analyze_valid_for_every_clock_date():
    """certainty luôn trong [0, 1] và nguồn không đều < 1, ở mọi ngày demo có thể chọn."""
    from datetime import date, timedelta

    from app.analyzer.analyze import analyze
    from app.store.personas import persona_transactions

    for pid in ("sinhvien", "vanphong", "freelancer"):
        txs = persona_transactions(pid)
        d = date(2026, 5, 1)
        while d <= date(2027, 1, 31):
            a = analyze(txs, d)  # không được raise ValidationError
            for f in a.upcoming_income:
                assert 0 <= f.certainty <= 1
            d += timedelta(days=9)


def test_llm_transport_error_falls_back_to_keywords_and_is_not_cached():
    from datetime import date

    from app.analyzer import categorize as cat
    from app.analyzer.analyze import analyze
    from app.store.personas import persona_transactions

    class Boom:
        calls = 0

        def converse(self, *a, **k):
            Boom.calls += 1
            raise RuntimeError("ThrottlingException")

    cat._CACHE.clear()
    txs = persona_transactions("sinhvien")
    first = cat.categorize(txs, llm=Boom())  # không raise
    assert first[1], "giao dịch mơ hồ phải được đánh dấu chưa chắc"
    cat.categorize(txs, llm=Boom())
    assert Boom.calls == 2  # lỗi transport không bị cache → lần sau thử lại
    assert analyze(txs, date(2026, 11, 2)) is not None
    cat._CACHE.clear()


def test_salary_received_today_is_not_forecast_again():
    from datetime import date

    from app.analyzer.analyze import analyze
    from app.store.personas import persona_transactions

    a = analyze(persona_transactions("vanphong"), date(2026, 10, 5))  # lương về đúng ngày 5/10
    assert all(f.date.month != 10 for f in a.upcoming_income if f.certainty == 1.0)


def test_income_type_needs_two_complete_months():
    from app.analyzer.income import income_type

    assert income_type({"2026-05": 15_000_000}, ["2026-05"]) == "variable"
    assert income_type({"2026-05": 15_000_000, "2026-06": 15_000_000},
                       ["2026-05", "2026-06"]) == "regular"
