"""Khóa để dành: Quỹ khóa không là nguồn trừ tiền ở đâu cả, tiền vào vẫn được; mở sớm phải gõ lý
do + tên Quỹ và chờ 24 giờ; rút về ví bảo toàn tổng tiền."""

import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import Direction, FundType, Transaction
from app.rules.engine import _Run
from app.rules.routing import route_payment
from app.rules.saving_lock import (
    LockError,
    cancel_unlock,
    clear_lock,
    complete_unlock,
    request_unlock,
    set_lock,
    total,
)
from app.store import get_store

client = TestClient(app)
P = "vanphong"
FID = "vui-choi"  # Quỹ chi tiêu "Vui chơi tự do" của An


def _guest():
    session = str(uuid.uuid4())
    h = {"X-Demo-Session": session}
    plan = client.post(f"/api/users/{P}/plan", headers=h, json={}).json()
    r = client.post(f"/api/users/{P}/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    return f"{P}:{session}", h


def _state(uid):
    return get_store().get_state(uid)


def _locked(uid, fid=FID, days=90):
    st = _state(uid)
    new = set_lock(st, fid, st.today + timedelta(days=days))
    get_store().save_state(new)
    return new


def _now(st, hours=0):
    return datetime.combine(st.today, datetime.min.time()) + timedelta(hours=9 + hours)


# ---------- Đặt khóa ----------


def test_cannot_lock_bills_or_buffer_and_needs_future_date():
    uid, _ = _guest()
    st = _state(uid)
    by_type = {f.type: f.id for f in st.funds}
    for t in (FundType.BILLS, FundType.BUFFER):
        with pytest.raises(LockError) as e:
            set_lock(st, by_type[t], st.today + timedelta(days=30))
        assert e.value.status == 422
    with pytest.raises(LockError):
        set_lock(st, FID, st.today)


def test_active_lock_can_extend_not_shorten():
    uid, _ = _guest()
    st = _locked(uid, days=90)
    with pytest.raises(LockError) as e:
        set_lock(st, FID, st.today + timedelta(days=30))
    assert e.value.status == 409
    longer = set_lock(st, FID, st.today + timedelta(days=120))
    assert next(f for f in longer.funds if f.id == FID).saving_lock.until == st.today + timedelta(
        days=120)


def test_ai_lock_toggles_and_keeps_money():
    uid, h = _guest()
    st = _state(uid)
    r = client.put(f"/api/users/{P}/funds/{FID}/ai-lock", headers=h, json={"locked": True})
    assert r.status_code == 200, r.text
    assert next(f for f in r.json()["funds"] if f["id"] == FID)["ai_locked"] is True
    assert r.json()["wallet_balance"] + sum(f["balance"] for f in r.json()["funds"]) == total(st)
    r = client.put(f"/api/users/{P}/funds/{FID}/ai-lock", headers=h, json={"locked": False})
    assert next(f for f in r.json()["funds"] if f["id"] == FID)["ai_locked"] is False


def test_clear_only_after_expiry():
    uid, _ = _guest()
    st = _locked(uid, days=10)
    with pytest.raises(LockError):
        clear_lock(st, FID)
    later = st.model_copy(update={"today": st.today + timedelta(days=10)})
    assert next(f for f in clear_lock(later, FID).funds if f.id == FID).saving_lock is None


# ---------- Không lấy tiền ra ----------


def test_routing_skips_locked_category_fund():
    uid, _ = _guest()
    st = _locked(uid)
    fund = next(f for f in st.funds if f.id == FID)
    cat = fund.categories[0]
    tx = Transaction(id="t1", date=st.today, amount=50_000, direction=Direction.OUT,
                     merchant="CGV", raw_desc="CGV", category=cat)
    d = route_payment(tx, st.funds, st.overrides, st.wallet_balance, classification=(cat, 1.0))
    assert FID not in {fid for fid, _ in d.sources}


def test_user_cannot_pick_locked_fund_to_pay():
    uid, h = _guest()
    _locked(uid)
    r = client.post(f"/api/users/{P}/transactions", headers=h,
                    json={"direction": "out", "amount": 10_000, "merchant": "CGV", "fund_id": FID})
    assert r.status_code == 422 and "khóa để dành" in r.json()["detail"]


def test_engine_never_uses_locked_fund_as_source_but_still_deposits():
    uid, _ = _guest()
    st = _locked(uid)
    run = _Run(st, _now(st))
    assert run.usable(FID) is True  # nhận tiền vào được
    assert run.usable(FID, as_source=True) is False  # không lấy ra


def test_rescue_does_not_take_from_locked_fund():
    from app.rules.rescue import _candidates

    uid, _ = _guest()
    st = _locked(uid)
    assert FID not in {f.id for *_, f in _candidates(st, st.today, True)}


# ---------- Mở sớm: 3 bước ----------


def test_unlock_needs_exact_name_and_real_reason():
    uid, _ = _guest()
    st = _locked(uid)
    fund = next(f for f in st.funds if f.id == FID)
    args = {"amount": 10_000, "end_lock": False, "now": _now(st)}
    with pytest.raises(LockError, match="tên Quỹ"):
        request_unlock(st, FID, reason="cần tiền đi chơi gấp", confirm_name="vui choi", **args)
    with pytest.raises(LockError, match="lý do"):
        request_unlock(st, FID, reason="cần", confirm_name=fund.name, **args)
    with pytest.raises(LockError, match="Số tiền"):
        request_unlock(st, FID, reason="cần tiền đi chơi gấp", confirm_name=fund.name,
                       amount=fund.balance + 1, end_lock=False, now=_now(st))
    typed = f"  {fund.name.upper().removeprefix('QUỸ ')} "  # bỏ chữ "Quỹ", hoa thường vẫn được
    ok = request_unlock(st, FID, reason="cần tiền đi chơi gấp", confirm_name=typed, **args)
    req = next(f for f in ok.funds if f.id == FID).saving_lock.unlock
    assert req.ready_at - req.requested_at == timedelta(hours=24)
    assert total(ok) == total(st)  # xin mở chưa chuyển tiền


def test_complete_waits_24h_then_moves_exact_amount_to_wallet():
    uid, _ = _guest()
    st = _locked(uid)
    fund = next(f for f in st.funds if f.id == FID)
    amount = min(50_000, fund.balance)
    asked = request_unlock(st, FID, amount=amount, reason="mua quà sinh nhật mẹ",
                           confirm_name=fund.name, end_lock=False, now=_now(st))
    with pytest.raises(LockError, match="chờ"):
        complete_unlock(asked, FID, _now(st, hours=23))
    done, moved = complete_unlock(asked, FID, _now(st, hours=24))
    after = next(f for f in done.funds if f.id == FID)
    assert moved == amount
    assert after.balance == fund.balance - amount
    assert done.wallet_balance == st.wallet_balance + amount
    assert total(done) == total(st)
    assert after.saving_lock is not None and after.saving_lock.unlock is None  # vẫn khóa


def test_end_lock_removes_lock_and_cancel_keeps_money():
    uid, _ = _guest()
    st = _locked(uid)
    fund = next(f for f in st.funds if f.id == FID)
    asked = request_unlock(st, FID, amount=0, reason="đổi kế hoạch để dành khác",
                           confirm_name=fund.name, end_lock=True, now=_now(st))
    assert total(cancel_unlock(asked, FID)) == total(st)
    done, moved = complete_unlock(asked, FID, _now(st, hours=25))
    assert moved == 0 and next(f for f in done.funds if f.id == FID).saving_lock is None
    assert total(done) == total(st)


def test_api_flow_with_demo_clock():
    uid, h = _guest()
    st = _state(uid)
    fund = next(f for f in st.funds if f.id == FID)
    until = (st.today + timedelta(days=60)).isoformat()
    r = client.put(f"/api/users/{P}/funds/{FID}/saving-lock", headers=h, json={"until": until})
    assert r.status_code == 200, r.text
    r = client.post(f"/api/users/{P}/funds/{FID}/saving-lock/unlock", headers=h,
                    json={"amount": 20_000, "reason": "đi đám cưới bạn thân",
                          "confirm_name": fund.name})
    assert r.status_code == 200, r.text
    r = client.post(f"/api/users/{P}/funds/{FID}/saving-lock/unlock/complete", headers=h)
    assert r.status_code == 409  # chưa đủ 24 giờ
    tomorrow = (st.today + timedelta(days=1)).isoformat()
    r = client.post(f"/api/users/{P}/clock", headers=h, json={"date": tomorrow})
    assert r.status_code == 200, r.text
    before = r.json()
    # Đồng hồ demo sang ngày mai, giờ thật không lùi: đủ 24 giờ.
    r = client.post(f"/api/users/{P}/funds/{FID}/saving-lock/unlock/complete", headers=h)
    assert r.status_code == 200, r.text
    after = r.json()

    def tot(s):
        return s["wallet_balance"] + sum(f["balance"] for f in s["funds"])

    assert tot(after) == tot(before)
    assert after["wallet_balance"] == before["wallet_balance"] + 20_000
    f_after = next(f for f in after["funds"] if f["id"] == FID)
    assert f_after["saving_lock"]["unlock"] is None
