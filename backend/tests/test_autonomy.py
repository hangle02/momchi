"""Spec autonomy: cài đặt quyền, Tạm dừng, hoàn tác Nhật ký (bảo toàn tiền), hỏi nâng mức."""

import json
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    WALLET_ID,
    ActionLog,
    AutonomyLevel,
    AutonomySettings,
    Fund,
    FundType,
    InternalAdvance,
    OnIncomeSplit,
    PaymentChannel,
    Proposal,
    ProposalStatus,
    Transaction,
    UserState,
    WalletFloat,
)
from app.rules.autonomy import (
    RAISE_AFTER,
    UndoError,
    action_of_proposal,
    apply_raise_autonomy,
    raise_autonomy_proposals,
    undo,
    validate_settings,
)
from app.rules.engine import run_day
from app.rules.payment import process_payment
from app.store import get_store

client = TestClient(app)
VN = timezone(timedelta(hours=7))
TODAY = date(2026, 11, 2)
NOW = datetime(2026, 11, 2, 9, 0, tzinfo=VN)
FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"


def total(s: UserState) -> int:
    return s.wallet_balance + sum(f.balance for f in s.funds)


def state(wallet=20_000, autonomy=None, **extra) -> UserState:
    funds = [
        Fund(id="an", name="Quỹ Ăn uống", type=FundType.SPENDING, balance=500_000,
             categories=["an_uong"]),
        Fund(id="nha", name="Quỹ Nhà", type=FundType.BILLS, balance=1_000_000),
        Fund(id="dp", name="Quỹ Dự phòng", type=FundType.BUFFER, balance=100_000),
        Fund(id="sl", name="Quỹ Sinh lời", type=FundType.SAVING, balance=0),
    ]
    rules = [WalletFloat(target=100_000, top_up_from="an"),
             OnIncomeSplit(allocations={"nha": 0.5, "dp": 0.2})]
    return UserState(user_id="sinhvien:t", today=TODAY, funds=funds, wallet_balance=wallet,
                     rules=rules, autonomy=autonomy or AutonomySettings(), plan_approved=True,
                     **extra)


def bal(s: UserState, fid: str) -> int:
    return s.wallet_balance if fid == WALLET_ID else next(f.balance for f in s.funds if f.id == fid)


def float_action(s: UserState) -> tuple[UserState, ActionLog]:
    res = run_day(s, TODAY, now=NOW, phase="morning")
    assert len(res.actions) == 1 and res.actions[0].action == "wallet_float"
    return res.state, res.actions[0]


# ---------- Cài đặt ----------


def test_validate_settings_branches():
    assert validate_settings(AutonomySettings()) == []
    bad = AutonomySettings(per_action={"credit": "auto_notify", "bay_lung_tung": "ask_first"},
                           max_auto_amount=-1, snooze_days=-2)
    errs = validate_settings(bad)
    assert len(errs) == 4
    assert "không bao giờ tự làm" in errs[0]


def test_paused_turns_everything_into_proposals():
    s = state(autonomy=AutonomySettings(paused=True))
    res = run_day(s, TODAY, now=NOW, phase="morning")
    assert res.actions == [] and [p.kind for p in res.proposals] == ["transfer"]
    assert total(res.state) == total(s) and res.state.wallet_balance == s.wallet_balance
    tx = Transaction(id="t1", date=TODAY, amount=15_000, direction="out", merchant="Grab",
                     raw_desc="GrabFood - đơn đồ ăn", channel=PaymentChannel.LINKED)
    pay = process_payment(s, tx, NOW)
    assert pay.status == "pending" and pay.action is None
    assert bal(pay.state, "an") == 500_000  # Quỹ không bị Momchi tự trừ


# ---------- Hoàn tác (thuần) ----------


def test_undo_single_move_reverses_and_conserves():
    s, a = float_action(state())
    assert bal(s, WALLET_ID) == 100_000 and bal(s, "an") == 420_000
    res = undo(s, a, NOW + timedelta(hours=1))
    assert res.action.undone and res.tx_id is None
    assert bal(res.state, WALLET_ID) == 20_000 and bal(res.state, "an") == 500_000
    assert total(res.state) == total(s)


def test_undo_multi_move_income_split():
    s = state(wallet=0, autonomy=AutonomySettings(default_level="auto_notify",
                                                  max_auto_amount=10**9))
    income = Transaction(id="in1", date=TODAY, amount=1_000_000, direction="in", merchant="Mẹ")
    res = run_day(s, TODAY, [income], now=NOW, phase="all")
    split = next(a for a in res.actions if a.action == "income_split")
    assert "moves" in split.payload
    # bỏ các việc sau đó (sweep…) để kiểm tra đúng phần chia: hoàn tác trên trạng thái sau chia
    after = res.state
    u = undo(after, split, NOW)
    assert bal(u.state, "nha") == bal(after, "nha") - 500_000
    assert bal(u.state, "dp") == bal(after, "dp") - 200_000
    assert total(u.state) == total(after)


def test_undo_spent_money_409_and_no_change():
    s, a = float_action(state())
    spent = s.model_copy(update={"wallet_balance": 30_000})  # ví đã tiêu bớt
    with pytest.raises(UndoError) as e:
        undo(spent, a, NOW)
    assert e.value.status == 409 and "chưa đủ" in e.value.message
    assert spent.wallet_balance == 30_000


@pytest.mark.parametrize(("case", "msg"), [
    ("expired", "quá 24 giờ"), ("undone", "đã được hoàn tác"), ("no_window", "không hoàn tác"),
    ("no_moves", "không có khoản chuyển"), ("missing_fund", "không còn"),
])
def test_undo_rejections(case, msg):
    s, a = float_action(state())
    now = NOW
    if case == "expired":
        now = a.undo_until + timedelta(seconds=1)
    elif case == "undone":
        a = a.model_copy(update={"undone": True})
    elif case == "no_window":
        a = a.model_copy(update={"undo_until": None})
    elif case == "no_moves":
        a = a.model_copy(update={"payload": {"funds": {}}})
    elif case == "missing_fund":
        s = s.model_copy(update={"funds": [f for f in s.funds if f.id != "an"]})
    with pytest.raises(UndoError) as e:
        undo(s, a, now)
    assert e.value.status == 409 and msg in e.value.message


def test_undo_exactly_at_deadline_ok():
    s, a = float_action(state())
    assert undo(s, a, a.undo_until).action.undone


def test_undo_payment_routing_moves_cost_to_wallet():
    s = state(wallet=100_000)
    tx = Transaction(id="t1", date=TODAY, amount=85_000, direction="out", merchant="Grab",
                     raw_desc="GrabFood - đơn đồ ăn", channel=PaymentChannel.LINKED)
    pay = process_payment(s, tx, NOW)
    assert pay.status == "applied" and pay.action is not None
    u = undo(pay.state, pay.action, NOW)
    assert u.tx_id == "t1"
    assert bal(u.state, "an") == 500_000  # Quỹ Ăn uống được trả lại
    assert bal(u.state, WALLET_ID) == 15_000  # ví chịu khoản chi
    assert total(u.state) == total(pay.state) == total(s) - 85_000


def test_undo_repay_advance_restores_debt():
    adv = InternalAdvance(id="adv-1", from_fund="nha", amount=300_000, repay_by=date(2026, 11, 20))
    s = state(wallet=0, autonomy=AutonomySettings(default_level="auto_notify",
                                                  max_auto_amount=10**9), advances=[adv])
    s = s.model_copy(update={"rules": [{"type": "repay_first"}]})
    s = UserState.model_validate(s.model_dump())
    income = Transaction(id="in1", date=TODAY, amount=200_000, direction="in", merchant="Mẹ")
    res = run_day(s, TODAY, [income], now=NOW, phase="morning")
    a = next(x for x in res.actions if x.action == "repay_advance")
    assert res.state.advances[0].repaid == 200_000
    u = undo(res.state, a, NOW)
    assert u.state.advances[0].repaid == 0
    assert bal(u.state, "nha") == 1_000_000 and total(u.state) == total(res.state)


# ---------- Hỏi nâng mức ----------


def transfer(i: int, status=ProposalStatus.APPROVED, rule_type="sweep_leftover") -> Proposal:
    return Proposal(id=f"p-{i}", kind="transfer", status=status, reason="",
                    payload={"from_fund": WALLET_ID, "to_fund": "sl", "amount": 10_000,
                             "rule_type": rule_type})


def test_action_of_proposal_mapping():
    assert action_of_proposal(transfer(1)) == "sweep_leftover"
    assert action_of_proposal(transfer(1, rule_type="on_income_split")) == "income_split"
    assert action_of_proposal(transfer(1, rule_type="repay_first")) == "repay_advance"
    routing = Proposal(id="x", kind="transfer", reason="",
                       payload={"from_fund": "an", "to_fund": WALLET_ID, "tx_id": "t1"})
    assert action_of_proposal(routing) == "payment_routing"
    assert action_of_proposal(Proposal(id="y", kind="routing_confirm", payload={},
                                       reason="")) is None


def test_raise_after_ten_approvals_only():
    s = AutonomySettings()
    nine = [transfer(i) for i in range(RAISE_AFTER - 1)]
    assert raise_autonomy_proposals(s, nine, TODAY) == []
    pending_ones = [*nine, transfer(99, ProposalStatus.PENDING),
                    transfer(98, ProposalStatus.REJECTED)]
    assert raise_autonomy_proposals(s, pending_ones, TODAY) == []
    ten = [transfer(i) for i in range(RAISE_AFTER)]
    [p] = raise_autonomy_proposals(s, ten, TODAY)
    assert p.kind == "raise_autonomy" and p.id == "p-raise-sweep_leftover-1"
    assert p.payload["action"] == "sweep_leftover" and p.payload["to_level"] == "auto_notify"
    assert p.payload["approved_count"] == RAISE_AFTER and p.reason and p.if_not
    assert s.level_for("sweep_leftover") == AutonomyLevel.ASK_FIRST  # không tự nâng


def test_raise_not_when_paused_or_already_auto():
    ten = [transfer(i) for i in range(RAISE_AFTER)]
    assert raise_autonomy_proposals(AutonomySettings(paused=True), ten, TODAY) == []
    auto = AutonomySettings(per_action={"sweep_leftover": "auto_notify"})
    assert raise_autonomy_proposals(auto, ten, TODAY) == []


def test_raise_pending_snooze_and_reask():
    s = AutonomySettings()
    ten = [transfer(i) for i in range(RAISE_AFTER)]
    [first] = raise_autonomy_proposals(s, ten, TODAY)
    # đang chờ duyệt → không hỏi thêm (kể cả có thêm 10 lần duyệt)
    more = [transfer(100 + i) for i in range(RAISE_AFTER)]
    assert raise_autonomy_proposals(s, [*ten, first, *more], TODAY) == []
    rejected = first.model_copy(update={"status": ProposalStatus.REJECTED})
    # bị bỏ qua: trong 7 ngày không hỏi lại
    assert raise_autonomy_proposals(s, [*ten, rejected, *more], TODAY + timedelta(days=6)) == []
    # qua 7 ngày nhưng chưa đủ 10 lần duyệt mới → không hỏi
    later = TODAY + timedelta(days=7)
    assert raise_autonomy_proposals(s, [*ten, rejected, *more[:9]], later) == []
    [again] = raise_autonomy_proposals(s, [*ten, rejected, *more], later)
    assert again.id == "p-raise-sweep_leftover-2"


def test_apply_raise_autonomy_only_for_raise_proposal():
    s = AutonomySettings()
    [p] = raise_autonomy_proposals(s, [transfer(i) for i in range(RAISE_AFTER)], TODAY)
    out = apply_raise_autonomy(s, p)
    assert out.level_for("sweep_leftover") == AutonomyLevel.AUTO_NOTIFY
    assert s.level_for("sweep_leftover") == AutonomyLevel.ASK_FIRST
    with pytest.raises(ValueError):
        apply_raise_autonomy(s, transfer(1))
    bad = p.model_copy(update={"payload": {**p.payload, "action": "credit"}})
    with pytest.raises(ValueError):
        apply_raise_autonomy(s, bad)


# ---------- API ----------


def seeded(user="sinhvien", wallet=20_000) -> tuple[str, dict]:
    session = str(uuid.uuid4())
    data = json.loads((FIXTURES / user / "state.json").read_text(encoding="utf-8"))
    st = UserState.model_validate(data).model_copy(
        update={"user_id": f"{user}:{session}", "wallet_balance": wallet})
    get_store().save_state(st)
    return f"{user}:{session}", {"X-Demo-Session": session}


def api_state(h) -> UserState:
    return UserState.model_validate(client.get("/api/users/sinhvien/state", headers=h).json())


def test_api_get_put_autonomy():
    _, h = seeded()
    got = AutonomySettings.model_validate(
        client.get("/api/users/sinhvien/autonomy", headers=h).json())
    assert got.level_for("payment_routing") == AutonomyLevel.AUTO_NOTIFY
    new = AutonomySettings(paused=True, max_auto_amount=100_000,
                           per_action={"sweep_leftover": "auto_notify"})
    r = client.put("/api/users/sinhvien/autonomy", headers=h, json=new.model_dump(mode="json"))
    assert r.status_code == 200
    assert api_state(h).autonomy == new
    bad = new.model_copy(update={"per_action": {"credit": "auto_notify"}})
    r = client.put("/api/users/sinhvien/autonomy", headers=h, json=bad.model_dump(mode="json"))
    assert r.status_code == 422
    assert api_state(h).autonomy == new  # không đổi
    # đang tạm dừng: tick chỉ tạo Lời dặn
    t = client.post("/api/users/sinhvien/tick", headers=h, json={"phase": "morning"}).json()
    assert t["actions"] == [] and t["proposals"]


def test_api_actions_log_newest_first_and_undo_flow():
    uid, h = seeded()
    before = api_state(h)
    client.post("/api/users/sinhvien/tick", headers=h, json={"phase": "morning"})
    pay = client.post("/api/users/sinhvien/simulate-payment", headers=h,
                      json={"merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn",
                            "amount": 50_000}).json()
    assert pay["status"] == "applied"
    log = [ActionLog.model_validate(a) for a in
           client.get("/api/users/sinhvien/actions-log", headers=h).json()]
    assert [a.action for a in log] == ["payment_routing", "wallet_float"]

    mid = api_state(h)
    r = client.post(f"/api/users/sinhvien/actions-log/{log[0].id}/undo", headers=h)
    assert r.status_code == 200 and r.json()["undone"]
    after = api_state(h)
    assert total(after) == total(mid) == total(before) - 50_000
    assert bal(after, "chi-tieu") == bal(mid, "chi-tieu") + 50_000
    tx = next(t for t in get_store().list_appended_transactions(uid)
              if t.id == pay["transaction"]["id"])
    assert tx.fund_id is None
    # hoàn tác lần 2 → 409; nhật ký ghi undone
    r = client.post(f"/api/users/sinhvien/actions-log/{log[0].id}/undo", headers=h)
    assert r.status_code == 409
    log2 = client.get("/api/users/sinhvien/actions-log", headers=h).json()
    assert log2[0]["undone"] and not log2[1]["undone"]


def test_api_undo_spent_and_expired_409():
    _, h = seeded()
    client.post("/api/users/sinhvien/tick", headers=h, json={"phase": "morning"})
    aid = client.get("/api/users/sinhvien/actions-log", headers=h).json()[0]["id"]
    # ví đã tiêu: chỉ còn 10k, không đủ trả lại 80k cho Quỹ Chi tiêu
    st = api_state(h)
    get_store().save_state(st.model_copy(update={"wallet_balance": 10_000}))
    r = client.post(f"/api/users/sinhvien/actions-log/{aid}/undo", headers=h)
    assert r.status_code == 409 and "chưa đủ" in r.json()["detail"]
    assert api_state(h).wallet_balance == 10_000
    get_store().save_state(st)
    client.post("/api/users/sinhvien/clock", headers=h, json={"date": "2026-11-04"})
    r = client.post(f"/api/users/sinhvien/actions-log/{aid}/undo", headers=h)
    assert r.status_code == 409 and "24 giờ" in r.json()["detail"]
    assert client.post("/api/users/sinhvien/actions-log/khong-co/undo",
                       headers=h).status_code == 404


def test_api_get_autonomy_creates_raise_proposal_without_raising():
    uid, h = seeded()
    for i in range(RAISE_AFTER):
        get_store().save_proposal(uid, transfer(i))
    got = client.get("/api/users/sinhvien/autonomy", headers=h).json()
    assert got["per_action"].get("sweep_leftover") is None  # không tự nâng
    raises = [p for p in get_store().list_proposals(uid) if p.kind == "raise_autonomy"]
    assert [p.id for p in raises] == ["p-raise-sweep_leftover-1"]
    client.get("/api/users/sinhvien/autonomy", headers=h)  # gọi lại không tạo bản trùng
    assert sum(p.kind == "raise_autonomy" for p in get_store().list_proposals(uid)) == 1
