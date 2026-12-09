"""Spec accounts §2.7: POST /users/{id}/transactions — tự ghi khoản chi / thu / tiền mặt, mọi loại
người dùng (ở đây: khách trên hồ sơ demo). Bất biến tiền: chi qua MoMo −amount, thu +amount, tiền
mặt không đổi."""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import UserState
from app.store import get_store

client = TestClient(app)
PERSONA = "vanphong"


def _guest() -> tuple[str, dict[str, str]]:
    session = str(uuid.uuid4())
    return f"{PERSONA}:{session}", {"X-Demo-Session": session}


def _total(state: dict) -> int:
    return state["wallet_balance"] + sum(f["balance"] for f in state["funds"])


def _post(h: dict, body: dict):
    return client.post(f"/api/users/{PERSONA}/transactions", headers=h, json=body)


def _approved(h: dict, autonomy: dict | None = None) -> dict:
    plan = client.post(f"/api/users/{PERSONA}/plan", headers=h, json={}).json()
    body = {"plan": plan, **({"autonomy": autonomy} if autonomy else {})}
    r = client.post(f"/api/users/{PERSONA}/plan/approve", headers=h, json=body)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Chưa có kế hoạch ----------


def test_income_without_plan_goes_to_wallet():
    _, h = _guest()
    before = client.get(f"/api/users/{PERSONA}/state", headers=h).json()
    r = _post(h, {"direction": "in", "amount": 1_250_500, "merchant": "Mẹ"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["status"] == "applied" and res["actions"] == [] and res["proposals"] == []
    assert res["state"]["wallet_balance"] == before["wallet_balance"] + 1_250_500
    assert res["message"] == "Đã ghi +1.250.500 đ vào ví."
    tx = res["transaction"]
    assert tx["direction"] == "in" and tx["id"].startswith("m-") and tx["date"] == "2026-11-02"
    assert tx["raw_desc"] == "Mẹ"
    listed = client.get(f"/api/users/{PERSONA}/transactions", headers=h).json()
    assert listed[-1]["id"] == tx["id"]


def test_out_without_plan_paid_by_wallet():
    _, h = _guest()
    before = client.get(f"/api/users/{PERSONA}/state", headers=h).json()
    r = _post(h, {"direction": "out", "amount": 45_000, "merchant": "Phở Hòa",
                  "note": "Ăn sáng", "category": "an_uong"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["status"] == "applied"
    assert res["transaction"]["raw_desc"] == "Ăn sáng"
    assert res["transaction"]["category"] == "an_uong"
    assert res["transaction"]["channel"] == "confirm"
    assert _total(res["state"]) == _total(before) - 45_000


def test_cash_only_records():
    uid, h = _guest()
    before = client.get(f"/api/users/{PERSONA}/state", headers=h).json()
    r = _post(h, {"direction": "out", "amount": 20_000, "merchant": "Xôi", "cash": True})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["transaction"]["channel"] == "cash"
    assert res["state"] == before
    assert client.get(f"/api/users/{PERSONA}/state", headers=h).json() == before
    assert any(t.id == res["transaction"]["id"]
               for t in get_store().list_appended_transactions(uid))


def test_cash_in_only_records_and_is_not_plan_income():
    """Tiền mặt nhận vào: chỉ ghi để theo dõi (ví, Quỹ giữ nguyên), không thành thu nhập của kế
    hoạch (analysis không đổi)."""
    uid, h = _guest()
    before = client.get(f"/api/users/{PERSONA}/state", headers=h).json()
    analysis_before = client.get(f"/api/users/{PERSONA}/analysis", headers=h).json()
    r = _post(h, {"direction": "in", "amount": 500_000, "merchant": "Rút ATM", "cash": True})
    assert r.status_code == 200, r.text
    res = r.json()
    tx = res["transaction"]
    assert tx["channel"] == "cash" and tx["direction"] == "in" and tx["category"] == "thu_nhap"
    assert res["state"] == before and res["actions"] == [] and res["proposals"] == []
    assert client.get(f"/api/users/{PERSONA}/state", headers=h).json() == before
    assert "tiền mặt" in res["message"]
    assert any(t.id == tx["id"] for t in get_store().list_appended_transactions(uid))
    analysis_after = client.get(f"/api/users/{PERSONA}/analysis", headers=h).json()
    assert analysis_after["income_by_month"] == analysis_before["income_by_month"]
    assert analysis_after["upcoming_income"] == analysis_before["upcoming_income"]


def test_cash_adjust_is_named_by_server_and_not_analyzed():
    """Đếm lại tiền mặt: backend đặt tên cố định, khoản thiếu không thành chi tiêu "Khác"."""
    _, h = _guest()
    before = client.get(f"/api/users/{PERSONA}/analysis", headers=h).json()
    r = _post(h, {"direction": "out", "amount": 70_000, "merchant": "gì cũng được",
                  "note": "x", "category": "khac", "cash": True, "adjust": True})
    assert r.status_code == 200, r.text
    tx = r.json()["transaction"]
    assert tx["merchant"] == "Điều chỉnh sau khi đếm" and tx["channel"] == "cash"
    after = client.get(f"/api/users/{PERSONA}/analysis", headers=h).json()
    assert after["spending_by_category"] == before["spending_by_category"]
    assert after["unexpected"] == before["unexpected"]


def test_adjust_requires_cash():
    _, h = _guest()
    r = _post(h, {"direction": "out", "amount": 1_000, "merchant": "A", "adjust": True})
    assert r.status_code == 422


def test_cash_in_with_plan_runs_no_rules():
    _, h = _guest()
    _approved(h)
    before = client.get(f"/api/users/{PERSONA}/state", headers=h).json()
    r = _post(h, {"direction": "in", "amount": 3_000_000, "merchant": "Thưởng", "cash": True})
    assert r.status_code == 200, r.text
    assert r.json()["actions"] == [] and r.json()["proposals"] == []
    assert client.get(f"/api/users/{PERSONA}/state", headers=h).json() == before


@pytest.mark.parametrize("body", [
    {"direction": "out", "amount": 0, "merchant": "A"},
    {"direction": "out", "amount": -5, "merchant": "A"},
    {"direction": "out", "amount": 1_000_000_001, "merchant": "A"},
    {"direction": "out", "amount": 10_000, "merchant": ""},
    {"direction": "out", "amount": 10_000, "merchant": "   "},
    {"direction": "out", "amount": 10_000, "merchant": "x" * 61},
    {"direction": "out", "amount": 10_000, "merchant": "A", "note": "x" * 121},
    {"direction": "out", "amount": 10_000, "merchant": "A", "category": "la_lam"},
    {"direction": "sideways", "amount": 10_000, "merchant": "A"},
    {"direction": "in", "amount": 10_000, "merchant": "A", "fund_id": "an-uong"},
    {"direction": "out", "amount": 10_000, "merchant": "A", "fund_id": "khong-co"},
])
def test_validation_422(body):
    _, h = _guest()
    before = client.get(f"/api/users/{PERSONA}/state", headers=h).json()
    assert _post(h, body).status_code == 422
    assert client.get(f"/api/users/{PERSONA}/state", headers=h).json() == before


# ---------- Có kế hoạch ----------


def test_out_with_chosen_fund_charges_that_fund():
    _, h = _guest()
    st = _approved(h)
    fund = next(f for f in st["funds"] if f["type"] == "spending" and f["balance"] >= 60_000)
    r = _post(h, {"direction": "out", "amount": 60_000, "merchant": "Không rõ là gì",
                  "fund_id": fund["id"]})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["status"] == "applied" and res["decision"]["fund_id"] == fund["id"]
    assert res["transaction"]["fund_id"] == fund["id"]
    after = next(f for f in res["state"]["funds"] if f["id"] == fund["id"])
    assert after["balance"] == fund["balance"] - 60_000
    assert _total(res["state"]) == _total(st) - 60_000


def test_out_auto_pick_fund_by_category():
    _, h = _guest()
    st = _approved(h)
    r = _post(h, {"direction": "out", "amount": 35_000, "merchant": "GrabBike",
                  "note": "GrabBike - chuyến xe"})
    assert r.status_code == 200, r.text
    assert _total(r.json()["state"]) == _total(st) - 35_000


def test_cash_with_fund_tags_fund_without_moving_money():
    _, h = _guest()
    st = _approved(h)
    fund = next(f for f in st["funds"] if f["type"] == "spending")
    r = _post(h, {"direction": "out", "amount": 25_000, "merchant": "Chợ", "cash": True,
                  "fund_id": fund["id"]})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["transaction"]["fund_id"] == fund["id"]
    assert res["state"] == st
    assert fund["name"] in res["message"]


@pytest.mark.parametrize("kind", ["buffer", "locked"])
def test_chosen_fund_must_be_usable(kind):
    uid, h = _guest()
    st = _approved(h)
    if kind == "buffer":
        fid = next(f["id"] for f in st["funds"] if f["type"] == "buffer")
    else:
        fid = next(f["id"] for f in st["funds"] if f["type"] == "spending")
        state = UserState.model_validate(st)
        funds = [f.model_copy(update={"ai_locked": f.id == fid}) for f in state.funds]
        get_store().save_state(state.model_copy(update={"funds": funds}))
    r = _post(h, {"direction": "out", "amount": 10_000, "merchant": "A", "fund_id": fid})
    assert r.status_code == 422
    r = _post(h, {"direction": "out", "amount": 10_000, "merchant": "A", "fund_id": fid,
                  "cash": True})
    assert r.status_code == 422
    assert get_store().list_appended_transactions(uid) == []


def test_income_auto_split_conserves_money():
    _, h = _guest()
    st = _approved(h, {"per_action": {"income_split": "auto_notify"},
                       "max_auto_amount": 100_000_000})
    r = _post(h, {"direction": "in", "amount": 15_000_000, "merchant": "Cty TNHH ABC",
                  "note": "Lương tháng"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["status"] == "applied"
    splits = [a for a in res["actions"] if a["action"] == "income_split"]
    assert len(splits) == 1 and res["action"]["id"] == res["actions"][0]["id"]
    n = len(splits[0]["payload"]["moves"])
    assert res["message"] == f"Đã ghi +15.000.000 đ vào ví, Momchi chia vào {n} Quỹ theo quy tắc."
    assert _total(res["state"]) == _total(st) + 15_000_000
    funds_before = {f["id"]: f["balance"] for f in st["funds"]}
    moved = sum(f["balance"] - funds_before[f["id"]] for f in res["state"]["funds"])
    assert moved == splits[0]["payload"]["amount"] > 0
    log = client.get(f"/api/users/{PERSONA}/actions-log", headers=h).json()
    assert splits[0]["id"] in {a["id"] for a in log}


def test_income_auto_split_ignores_per_action_cap():
    """Đã chọn "Tự làm" cho chia tiền về: lương 5tr vẫn tự chia dù hạn mức mỗi lần chỉ 300k
    (tiền chỉ đi giữa ví và Quỹ của chính người dùng). Tổng tiền tăng đúng khoản thu."""
    _, h = _guest()
    st = _approved(h, {"per_action": {"income_split": "auto_notify"}, "max_auto_amount": 300_000})
    r = _post(h, {"direction": "in", "amount": 5_000_000, "merchant": "Nạp thử"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["status"] == "applied" and not res["proposals"]
    split = next(a for a in res["actions"] if a["action"] == "income_split")
    assert split["payload"]["amount"] > 300_000
    assert _total(res["state"]) == _total(st) + 5_000_000


def test_income_ask_first_creates_proposal():
    _, h = _guest()
    st = _approved(h)  # mặc định: chia tiền hỏi trước
    r = _post(h, {"direction": "in", "amount": 15_000_000, "merchant": "Cty TNHH ABC"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["status"] == "pending" and res["actions"] == [] and res["proposals"]
    assert "chờ bạn duyệt ở mục Cần duyệt" in res["message"]
    assert res["state"]["wallet_balance"] == st["wallet_balance"] + 15_000_000
    assert _total(res["state"]) == _total(st) + 15_000_000
    pending = client.get(f"/api/users/{PERSONA}/proposals?status=pending", headers=h).json()
    assert res["proposals"][0]["id"] in {p["id"] for p in pending}


def _with_advance(uid: str, st: dict, amount: int = 200_000) -> str:
    """Thêm một khoản ứng nội bộ từ Quỹ chi tiêu đầu tiên (như sau Cần tiền gấp)."""
    from app.models import InternalAdvance

    store = get_store()
    state = store.get_state(uid)
    fund = next(f for f in st["funds"] if f["type"] == "spending")
    adv = InternalAdvance(id="adv-test", from_fund=fund["id"], amount=amount,
                          repay_by=state.today.replace(day=28))
    store.save_state(state.model_copy(update={"advances": [adv]}))
    return fund["name"]


def test_income_repay_only_message_says_repaid_not_split():
    """Regression: khoản thu nhỏ hơn min_income của quy tắc chia chỉ hoàn khoản ứng; câu báo phải
    nói "trả lại tiền đã mượn", không được nói "chia vào 1 Quỹ"."""
    uid, h = _guest()
    st = _approved(h, {"default_level": "auto_notify", "max_auto_amount": 100_000_000})
    assert any(r["type"] == "repay_first" for r in st["rules"])
    name = _with_advance(uid, st)
    r = _post(h, {"direction": "in", "amount": 100_000, "merchant": "Bạn trả"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert [a["rule_type"] for a in res["actions"]] == ["repay_first"]
    assert res["message"] == f"Đã ghi +100.000 đ vào ví, Momchi trả lại tiền đã mượn cho {name}."
    assert _total(res["state"]) == _total(st) + 100_000


def test_income_mixed_auto_and_ask_first_mentions_pending():
    """Hoàn ứng tự làm + chia Quỹ hỏi trước: câu báo nói cả việc đã làm lẫn Lời dặn đang chờ."""
    uid, h = _guest()
    st = _approved(h, {"default_level": "auto_notify", "max_auto_amount": 100_000_000,
                       "per_action": {"income_split": "ask_first"}})
    name = _with_advance(uid, st)
    r = _post(h, {"direction": "in", "amount": 15_000_000, "merchant": "Cty TNHH ABC"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert [a["rule_type"] for a in res["actions"]] == ["repay_first"] and res["proposals"]
    assert res["message"] == (
        f"Đã ghi +15.000.000 đ vào ví, Momchi trả lại tiền đã mượn cho {name}; Momchi còn đề xuất "
        "chia vào các Quỹ, chờ bạn duyệt ở mục Cần duyệt.")
    assert _total(res["state"]) == _total(st) + 15_000_000
