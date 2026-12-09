"""Chia hóa đơn nhiều món vào đúng Quỹ: gợi ý theo luật routing, xem trước không đổi state,
chia thật bảo toàn tiền (giới hạn số dư, chặn Quỹ Dự phòng / khóa, lệch tổng, chia hai lần),
hoàn tác đảo ngược đúng, tiền mặt chỉ ghi."""

import uuid
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    ActionLog,
    Category,
    Direction,
    PaymentChannel,
    Proposal,
    ReceiptItem,
    ReceiptSplitItem,
    SavingLock,
    Transaction,
)
from app.rules.autonomy import UndoError, undo
from app.rules.receipt_split import (
    NOT_CHARGED,
    SplitError,
    apply_split,
    charge_of,
    daily_fund,
    paid_from,
    plan_moves,
    suggest_split,
)
from app.store import get_store

client = TestClient(app)
P = "vanphong"
NOW = datetime(2026, 11, 2, 20, 0)


def _guest() -> tuple[str, dict]:
    s = str(uuid.uuid4())
    return f"{P}:{s}", {"X-Demo-Session": s}


def _approved() -> tuple[str, dict]:
    uid, h = _guest()
    plan = client.post(f"/api/users/{P}/plan", headers=h, json={}).json()
    r = client.post(f"/api/users/{P}/plan/approve", headers=h, json={"plan": plan})
    assert r.status_code == 200, r.text
    return uid, h


def _state(h: dict) -> dict:
    return client.get(f"/api/users/{P}/state", headers=h).json()


def _bal(h: dict) -> dict[str, int]:
    st = _state(h)
    return {f["id"]: f["balance"] for f in st["funds"]} | {"vi": st["wallet_balance"]}


def _total(h: dict) -> int:
    return sum(_bal(h).values())


def _winmart(h: dict) -> dict:
    """Khoản WinMart trong lịch sử (trước kế hoạch, chưa Quỹ nào trả)."""
    txs = client.get(f"/api/users/{P}/transactions", headers=h).json()
    return [t for t in txs if t["merchant"] == "WinMart" and t["direction"] == "out"][-1]


def _pay(h: dict, amount: int = 250_000, **body) -> dict:
    """Thanh toán thật qua MoMo hôm nay (Bách hóa Xanh → Momchi trừ Quỹ Ăn uống)."""
    r = client.post(f"/api/users/{P}/simulate-payment", headers=h,
                    json={"merchant": "Bách hóa Xanh", "amount": amount, **body})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "applied", r.text
    tx = r.json()["transaction"]
    assert tx["fund_id"], r.text
    return tx


def _charge(tx_id: str, fund_id: str = "an-uong", amount: int = 486_000, **extra) -> ActionLog:
    return ActionLog(id=f"a-{tx_id}", at=NOW, action="payment_routing", description="Trừ",
                     reason="",
                     payload={"tx_id": tx_id, "fund_id": fund_id, "amount": amount, **extra})


def _edit(uid: str, fn) -> None:
    store = get_store()
    store.save_state(fn(store.get_state(uid)))


def _set_fund(uid: str, fid: str, **update) -> None:
    _edit(uid, lambda s: s.model_copy(update={"funds": [
        f.model_copy(update=update) if f.id == fid else f for f in s.funds]}))


def _items(amount: int) -> list[dict]:
    """Hóa đơn 3 nhóm: ăn uống (giữ ở Quỹ đã trả), đồ dùng, vui chơi; cộng lại = amount."""
    care, shop = 120_000, 40_000
    return [
        {"name": "Thịt heo", "amount": amount - care - shop, "fund_id": "an-uong",
         "category": "an_uong"},
        {"name": "Dầu gội", "amount": care, "fund_id": "do-dung", "category": "cham_soc_ca_nhan"},
        {"name": "Nước rửa chén", "amount": shop, "fund_id": "vui-choi", "category": "mua_sam"},
    ]


def _split(h: dict, **body):
    return client.post(f"/api/users/{P}/receipt/split", headers=h, json=body)


# ---------- Gợi ý (thuần) ----------


def _state_obj(uid: str):
    return get_store().get_state(uid)


def test_suggest_uses_routing_rules_and_fallbacks():
    uid, _ = _approved()
    state = _state_obj(uid)
    items = [ReceiptItem(name="Rau", amount=50_000, category=Category.FOOD),
             ReceiptItem(name="Dầu gội", amount=90_000, category=Category.PERSONAL_CARE),
             ReceiptItem(name="Đồ chơi", amount=30_000, category=Category.SHOPPING),
             ReceiptItem(name="Lạ", amount=10_000, category=Category.OTHER)]
    groups = suggest_split(state, items, "an-uong")
    by = {g.fund_id: g for g in groups}
    assert groups[0].fund_id == "an-uong"  # Quỹ đã trả đứng đầu
    assert by["an-uong"].item_indexes == [0, 3] and by["an-uong"].amount == 60_000
    assert by["do-dung"].item_indexes == [1] and by["vui-choi"].item_indexes == [2]
    assert sum(g.amount for g in groups) == 180_000


def test_suggest_never_targets_buffer_or_locked_funds():
    uid, _ = _approved()
    _set_fund(uid, "do-dung", ai_locked=True)
    _set_fund(uid, "vui-choi", saving_lock=SavingLock(until=date(2027, 1, 1)))
    state = _state_obj(uid)
    items = [ReceiptItem(name="Dầu gội", amount=90_000, category=Category.PERSONAL_CARE),
             ReceiptItem(name="Đồ chơi", amount=30_000, category=Category.SHOPPING),
             ReceiptItem(name="Thuốc", amount=20_000, category=Category.HEALTH)]
    groups = suggest_split(state, items, "an-uong")
    targets = {g.fund_id for g in groups}
    assert targets <= {"an-uong", "nha"} and "du-phong" not in targets
    assert "do-dung" not in targets and "vui-choi" not in targets


def test_cash_falls_back_to_daily_fund():
    uid, _ = _approved()
    state = _state_obj(uid)
    assert daily_fund(state) == "an-uong"
    groups = suggest_split(state, [ReceiptItem(name="Lạ", amount=5_000, category=Category.OTHER)],
                           None)
    assert groups[0].fund_id == "an-uong"


def test_charge_of_reads_live_charge_actions_only():
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t1", date=state.today, amount=100_000, direction=Direction.OUT,
                     merchant="WinMart", fund_id="an-uong")
    # Không có Nhật ký trừ Quỹ (lịch sử, ví trả hết): không đoán, kể cả khi fund_id có sẵn.
    assert charge_of(tx, []) is None and paid_from(state, tx, []) is None
    pay = _charge("t1", amount=60_000)
    assert charge_of(tx, [pay]) == ("an-uong", 60_000)
    assert paid_from(state, tx, [pay]) == "an-uong"
    assert charge_of(tx, [pay.model_copy(update={"undone": True})]) is None
    assert charge_of(tx.model_copy(update={"id": "t2"}), [pay]) is None
    # "Đổi Quỹ" còn hiệu lực thay lần trừ gốc: Quỹ mới chịu đúng số Quỹ cũ đã chịu.
    change = ActionLog(id="a-c", at=NOW, action="routing_change", description="Đổi Quỹ", reason="",
                       payload={"tx_id": "t1", "prev_fund": "an-uong", "fund_id": "do-dung",
                                "moves": [{"from_fund": "do-dung", "to_fund": "an-uong",
                                           "amount": 60_000}]})
    superseded = pay.model_copy(update={"payload": {**pay.payload, "superseded_by": "a-c"}})
    assert charge_of(tx, [superseded, change]) == ("do-dung", 60_000)
    assert charge_of(tx, [pay, change.model_copy(update={"undone": True})]) == ("an-uong", 60_000)


def test_plan_moves_caps_at_balance():
    uid, _ = _approved()
    _set_fund(uid, "do-dung", balance=80_000)
    _set_fund(uid, "vui-choi", balance=0)
    state = _state_obj(uid)
    moves, warnings = plan_moves(state, "an-uong",
                                 {"an-uong": 300_000, "do-dung": 120_000, "vui-choi": 40_000})
    assert [(m.from_fund, m.to_fund, m.amount) for m in moves] == [("do-dung", "an-uong", 80_000)]
    assert any("chỉ còn 80k" in w and "chuyển 80k" in w for w in warnings)
    assert any("hết tiền" in w for w in warnings)
    assert plan_moves(state, None, {"do-dung": 1}) == ([], [])


def test_plan_moves_never_refunds_more_than_paying_fund_paid():
    """Quỹ Ăn uống chỉ trả 100k (ví trả 400k): phần Quỹ khác vượt chỗ đó trả lại cho ví."""
    uid, _ = _approved()
    state = _state_obj(uid)
    moves, warnings = plan_moves(state, "an-uong", {"an-uong": 50_000, "do-dung": 450_000},
                                 charged=100_000, wallet_paid=400_000)
    assert [(m.from_fund, m.to_fund, m.amount) for m in moves] == [
        ("do-dung", "an-uong", 50_000), ("do-dung", "vi", 400_000)]
    assert warnings == []
    # Phần món của X đã vượt phần X trả: X không nhận thêm gì.
    moves, _ = plan_moves(state, "an-uong", {"an-uong": 300_000, "do-dung": 200_000},
                          charged=100_000, wallet_paid=400_000)
    assert [(m.from_fund, m.to_fund, m.amount) for m in moves] == [("do-dung", "vi", 200_000)]


# ---------- Chia thật (thuần) ----------


def test_apply_conserves_money_and_records_split():
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t-sieu-thi", date=state.today, amount=486_000, direction=Direction.OUT,
                     merchant="WinMart", fund_id="an-uong")
    items = [ReceiptSplitItem(**i) for i in _items(486_000)]
    before = state.wallet_balance + sum(f.balance for f in state.funds)
    new, action, moves, _ = apply_split(state, tx, items, "WinMart", NOW,
                                        [_charge("t-sieu-thi")])
    assert new.wallet_balance + sum(f.balance for f in new.funds) == before
    bal = {f.id: f.balance for f in new.funds}
    old = {f.id: f.balance for f in state.funds}
    assert bal["an-uong"] == old["an-uong"] + 160_000
    assert bal["do-dung"] == old["do-dung"] - 120_000
    assert bal["vui-choi"] == old["vui-choi"] - 40_000
    assert action.payload["moves"] == [m.model_dump() for m in moves]
    assert new.receipt_splits[0].tx_id == "t-sieu-thi"
    assert new.receipt_splits[0].action_id == action.id
    # Hoàn tác (đúng hàm undo của Nhật ký): số dư về như cũ, bản ghi chia được xóa.
    back = undo(new, action, NOW).state
    assert {f.id: f.balance for f in back.funds} == old and back.receipt_splits == []


@pytest.mark.parametrize("tx_update,msg", [
    ({"direction": Direction.IN}, "thanh toán"),
    ({"channel": PaymentChannel.CASH}, "thanh toán"),
    ({"amount": 400_000}, "khác khoản thanh toán"),
])
def test_apply_rejects_bad_tx(tx_update, msg):
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t", date=state.today, amount=486_000, direction=Direction.OUT,
                     merchant="WinMart", fund_id="an-uong").model_copy(update=tx_update)
    with pytest.raises(SplitError) as e:
        apply_split(state, tx, [ReceiptSplitItem(**i) for i in _items(486_000)], None, NOW,
                    [_charge("t")])
    assert e.value.status == 422 and msg in e.value.message


def test_apply_rejects_payment_no_fund_paid():
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t", date=state.today, amount=486_000, direction=Direction.OUT,
                     merchant="WinMart", fund_id="an-uong")
    items = [ReceiptSplitItem(**i) for i in _items(486_000)]
    for actions in ([], [_charge("t").model_copy(update={"undone": True})]):
        with pytest.raises(SplitError) as e:
            apply_split(state, tx, items, None, NOW, actions)
        assert e.value.status == 422 and e.value.message == NOT_CHARGED


def test_apply_allows_rounding_within_1000():
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t", date=state.today, amount=486_900, direction=Direction.OUT,
                     merchant="WinMart", fund_id="an-uong")
    new, *_ = apply_split(state, tx, [ReceiptSplitItem(**i) for i in _items(486_000)], None, NOW,
                          [_charge("t", amount=486_900)])
    assert new.receipt_splits


def test_apply_nothing_to_move_is_rejected():
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t", date=state.today, amount=100_000, direction=Direction.OUT,
                     merchant="WinMart", fund_id="an-uong")
    items = [ReceiptSplitItem(name="Rau", amount=100_000, fund_id="an-uong")]
    with pytest.raises(SplitError) as e:
        apply_split(state, tx, items, None, NOW, [_charge("t", amount=100_000)])
    assert e.value.status == 422


# ---------- API: thanh toán MoMo ----------


def test_preview_changes_nothing_and_matches_contract():
    uid, h = _approved()
    tx = _pay(h)
    items = [{"name": "Rau", "amount": tx["amount"] - 100_000, "category": "an_uong"},
             {"name": "Dầu gội", "amount": 100_000, "category": "cham_soc_ca_nhan"}]
    before = _state(h)
    r = client.post(f"/api/users/{P}/receipt/split-preview", headers=h,
                    json={"tx_id": tx["id"], "items": items})
    assert r.status_code == 200, r.text
    got = r.json()
    assert set(got) == {"groups", "paid_from", "moves", "warnings"}
    assert got["paid_from"] == "an-uong" and got["warnings"] == []
    assert got["groups"] == [
        {"fund_id": "an-uong", "amount": tx["amount"] - 100_000, "item_indexes": [0]},
        {"fund_id": "do-dung", "amount": 100_000, "item_indexes": [1]}]
    assert got["moves"] == [{"from_fund": "do-dung", "to_fund": "an-uong", "amount": 100_000}]
    assert _state(h) == before


def test_preview_cash_and_mismatch_warning():
    _, h = _approved()
    items = [{"name": "Dầu gội", "amount": 100_000, "category": "cham_soc_ca_nhan"}]
    got = client.post(f"/api/users/{P}/receipt/split-preview", headers=h,
                      json={"items": items}).json()
    assert got["paid_from"] is None and got["moves"] == []
    assert got["groups"][0]["fund_id"] == "do-dung"
    tx = _pay(h)
    got = client.post(f"/api/users/{P}/receipt/split-preview", headers=h,
                      json={"tx_id": tx["id"], "items": items}).json()
    assert any("khác khoản thanh toán" in w for w in got["warnings"])


def test_preview_history_payment_warns_not_charged():
    _, h = _approved()
    tx = _winmart(h)
    items = [{"name": "Dầu gội", "amount": tx["amount"], "category": "cham_soc_ca_nhan"}]
    got = client.post(f"/api/users/{P}/receipt/split-preview", headers=h,
                      json={"tx_id": tx["id"], "items": items}).json()
    assert got["paid_from"] is None and got["moves"] == []
    assert NOT_CHARGED in got["warnings"]


def test_preview_warns_when_paying_fund_locked_with_momchi():
    uid, h = _approved()
    tx = _pay(h)
    _set_fund(uid, "an-uong", ai_locked=True)
    got = client.post(f"/api/users/{P}/receipt/split-preview", headers=h, json={
        "tx_id": tx["id"],
        "items": [{"name": "Dầu gội", "amount": tx["amount"], "category": "cham_soc_ca_nhan"}],
    }).json()
    assert any("đang khóa với Momchi" in w for w in got["warnings"])
    assert _split(h, tx_id=tx["id"], items=[
        {"name": "Dầu gội", "amount": tx["amount"], "fund_id": "do-dung"}]).status_code == 422


def test_preview_unknown_tx_404():
    _, h = _approved()
    r = client.post(f"/api/users/{P}/receipt/split-preview", headers=h,
                    json={"tx_id": "khong-co", "items": [
                        {"name": "A", "amount": 1_000, "category": "an_uong"}]})
    assert r.status_code == 404


def test_split_history_payment_is_rejected():
    """Khoản WinMart trong lịch sử (trước khi có Quỹ): không Quỹ nào trả nên không chia được."""
    _, h = _approved()
    tx = _winmart(h)
    before = _state(h)
    r = _split(h, tx_id=tx["id"], merchant="WinMart", items=_items(tx["amount"]))
    assert r.status_code == 422 and r.json()["detail"] == NOT_CHARGED
    assert _state(h) == before


def test_split_payment_end_to_end_with_undo():
    """vanphong sau khi duyệt kế hoạch: thanh toán Bách hóa Xanh qua MoMo, Momchi trừ Quỹ Ăn
    uống; chia theo hóa đơn rồi hoàn tác."""
    _, h = _approved()
    tx = _pay(h)
    before, total = _bal(h), _total(h)
    r = _split(h, tx_id=tx["id"], merchant="Bách hóa Xanh", items=_items(tx["amount"]))
    assert r.status_code == 200, r.text
    res = r.json()
    after = _bal(h)
    assert _total(h) == total
    assert after["an-uong"] == before["an-uong"] + 160_000
    assert after["do-dung"] == before["do-dung"] - 120_000
    assert after["vui-choi"] == before["vui-choi"] - 40_000
    assert after["vi"] == before["vi"] and after["du-phong"] == before["du-phong"]
    assert "trả lại 120k cho Quỹ Ăn uống" in res["message"]
    assert res["action"]["description"].startswith("Chia hóa đơn Bách hóa Xanh")
    assert [s["tx_id"] for s in _state(h)["receipt_splits"]] == [tx["id"]]
    log = client.get(f"/api/users/{P}/actions-log", headers=h).json()
    assert log[0]["id"] == res["action"]["id"]

    again = _split(h, tx_id=tx["id"], items=_items(tx["amount"]))
    assert again.status_code == 409
    assert _total(h) == total and _bal(h) == after

    u = client.post(f"/api/users/{P}/actions-log/{res['action']['id']}/undo", headers=h)
    assert u.status_code == 200, u.text
    assert _bal(h) == before and _state(h)["receipt_splits"] == []
    # Hoàn tác xong thì chia lại được.
    assert _split(h, tx_id=tx["id"], items=_items(tx["amount"])).status_code == 200
    assert _total(h) == total


def test_split_payment_fund_only_partly_paid_refunds_wallet():
    """Quỹ Ăn uống chỉ còn 100k, ví trả 150k còn lại: Quỹ Ăn uống không nhận lại quá 100k, phần
    còn lại của Quỹ Đồ dùng trả cho ví."""
    uid, h = _approved()
    _set_fund(uid, "an-uong", balance=100_000)
    _edit(uid, lambda s: s.model_copy(update={"wallet_balance": 1_000_000}))
    tx = _pay(h, 250_000)
    assert _bal(h)["an-uong"] == 0
    before, total = _bal(h), _total(h)
    items = [{"name": "Rau", "amount": 100_000, "fund_id": "an-uong"},
             {"name": "Dầu gội", "amount": 150_000, "fund_id": "do-dung"}]
    preview = client.post(f"/api/users/{P}/receipt/split-preview", headers=h, json={
        "tx_id": tx["id"], "items": [{"name": "Rau", "amount": 100_000, "category": "an_uong"},
                                     {"name": "Dầu gội", "amount": 150_000,
                                      "category": "cham_soc_ca_nhan"}]}).json()
    assert preview["moves"] == [{"from_fund": "do-dung", "to_fund": "vi", "amount": 150_000}]
    r = _split(h, tx_id=tx["id"], items=items)
    assert r.status_code == 200, r.text
    assert r.json()["moves"] == preview["moves"]
    after = _bal(h)
    assert _total(h) == total
    assert after["an-uong"] == 0  # đã trả 100k, đúng phần món của mình
    assert after["do-dung"] == before["do-dung"] - 150_000
    assert after["vi"] == before["vi"] + 150_000
    u = client.post(f"/api/users/{P}/actions-log/{r.json()['action']['id']}/undo", headers=h)
    assert u.status_code == 200, u.text
    assert _bal(h) == before


def test_split_blocks_undo_of_original_charge_until_split_undone():
    uid, h = _approved()
    _edit(uid, lambda s: s.model_copy(update={"wallet_balance": 1_000_000}))
    tx = _pay(h)
    log = client.get(f"/api/users/{P}/actions-log", headers=h).json()
    pay_action = next(a for a in log if a["action"] == "payment_routing"
                      and a["payload"]["tx_id"] == tx["id"])
    res = _split(h, tx_id=tx["id"], items=_items(tx["amount"])).json()
    split_bal, total = _bal(h), _total(h)
    u = client.post(f"/api/users/{P}/actions-log/{pay_action['id']}/undo", headers=h)
    assert u.status_code == 409 and "hoàn tác lần chia hóa đơn trước" in u.json()["detail"]
    assert _bal(h) == split_bal
    assert client.post(f"/api/users/{P}/actions-log/{res['action']['id']}/undo",
                       headers=h).status_code == 200
    u = client.post(f"/api/users/{P}/actions-log/{pay_action['id']}/undo", headers=h)
    assert u.status_code == 200, u.text
    assert _total(h) == total


def test_split_blocks_undo_of_routing_change():
    uid, _ = _approved()
    state = _state_obj(uid)
    tx = Transaction(id="t-doi", date=state.today, amount=486_000, direction=Direction.OUT,
                     merchant="WinMart", fund_id="do-dung")
    change = ActionLog(id="a-c", at=NOW, action="routing_change", description="Đổi Quỹ", reason="",
                       undo_until=datetime(2026, 11, 3, 20, 0),
                       payload={"tx_id": "t-doi", "prev_fund": "an-uong", "fund_id": "do-dung",
                                "moves": [{"from_fund": "do-dung", "to_fund": "an-uong",
                                           "amount": 486_000}]})
    items = [ReceiptSplitItem(name="Thịt", amount=386_000, fund_id="an-uong"),
             ReceiptSplitItem(name="Dầu gội", amount=100_000, fund_id="do-dung")]
    new, *_ = apply_split(state, tx, items, None, NOW, [_charge("t-doi"), change])
    with pytest.raises(UndoError) as e:
        undo(new, change, NOW)
    assert e.value.status == 409 and "chia hóa đơn" in e.value.message
    undo(state, change, NOW)  # chưa chia thì vẫn hoàn tác được như trước


def test_split_waits_for_pending_fund_question():
    uid, h = _approved()
    tx = _pay(h)
    get_store().save_proposal(uid, Proposal(
        id=f"p-{tx['id']}-confirm", kind="routing_confirm", reason="Quỹ nào nhỉ?",
        payload={"tx_id": tx["id"], "candidates": ["an-uong", "do-dung"],
                 "charged_fund": "an-uong"}))
    before = _state(h)
    r = _split(h, tx_id=tx["id"], items=_items(tx["amount"]))
    assert r.status_code == 409 and "Lời dặn" in r.json()["detail"]
    assert _state(h) == before


def test_split_payment_made_today_uses_charged_fund():
    """Thanh toán qua MoMo hôm nay, user chọn Quỹ Đồ dùng trả: Quỹ khác trả lại cho Đồ dùng."""
    _, h = _approved()
    pay = client.post(f"/api/users/{P}/simulate-payment", headers=h, json={
        "merchant": "Bách hóa Xanh", "amount": 200_000, "channel": "confirm",
        "fund_id": "do-dung"})
    assert pay.status_code == 200, pay.text
    tx = pay.json()["transaction"]
    assert tx["fund_id"] == "do-dung"
    total, before = _total(h), _bal(h)
    items = [{"name": "Dầu gội", "amount": 50_000, "fund_id": "do-dung"},
             {"name": "Thịt", "amount": 150_000, "fund_id": "an-uong", "category": "an_uong"}]
    r = _split(h, tx_id=tx["id"], items=items)
    assert r.status_code == 200, r.text
    assert r.json()["moves"] == [{"from_fund": "an-uong", "to_fund": "do-dung",
                                  "amount": 150_000}]
    after = _bal(h)
    assert _total(h) == total
    assert after["do-dung"] == before["do-dung"] + 150_000
    assert after["an-uong"] == before["an-uong"] - 150_000


def test_split_caps_by_balance_and_warns():
    uid, h = _approved()
    tx = _pay(h)
    _set_fund(uid, "do-dung", balance=80_000)
    total = _total(h)
    r = _split(h, tx_id=tx["id"], items=_items(tx["amount"]))
    assert r.status_code == 200, r.text
    res = r.json()
    assert {"from_fund": "do-dung", "to_fund": "an-uong", "amount": 80_000} in res["moves"]
    assert any("Quỹ Đồ dùng cá nhân chỉ còn 80k, Momchi chuyển 80k" in w
               for w in res["warnings"])
    assert _bal(h)["do-dung"] == 0 and _total(h) == total


@pytest.mark.parametrize("target,setup", [
    ("du-phong", None),
    ("do-dung", {"ai_locked": True}),
    ("do-dung", {"saving_lock": SavingLock(until=date(2027, 1, 1))}),
    ("khong-co", None),
])
def test_split_rejects_buffer_locked_or_unknown(target, setup):
    uid, h = _approved()
    if setup:
        _set_fund(uid, "do-dung", **setup)
    tx = _pay(h)
    items = _items(tx["amount"])
    items[1]["fund_id"] = target
    before = _state(h)
    r = _split(h, tx_id=tx["id"], items=items)
    assert r.status_code == 422, r.text
    assert _state(h) == before


def test_split_rejects_mismatch_and_income_tx():
    _, h = _approved()
    tx = _pay(h)
    r = _split(h, tx_id=tx["id"], items=_items(tx["amount"] + 5_000))
    assert r.status_code == 422 and "khác khoản thanh toán" in r.json()["detail"]
    txs = client.get(f"/api/users/{P}/transactions", headers=h).json()
    income = next(t for t in txs if t["direction"] == "in")
    assert _split(h, tx_id=income["id"], items=_items(income["amount"])).status_code == 422
    assert _split(h, tx_id="khong-co", items=_items(300_000)).status_code == 404


# ---------- API: tiền mặt ----------


def test_cash_split_records_one_cash_tx_per_fund_and_moves_no_money():
    _, h = _approved()
    before = _bal(h)
    n_before = len(client.get(f"/api/users/{P}/transactions", headers=h).json())
    items = _items(300_000) + [{"name": "Sữa", "amount": 10_000, "fund_id": "an-uong",
                                "category": "an_uong"}]
    r = _split(h, merchant="Chợ Bến Thành", items=items)
    assert r.status_code == 200, r.text
    res = r.json()
    txs = res["transactions"]
    assert [(t["fund_id"], t["amount"]) for t in txs] == [
        ("an-uong", 150_000), ("do-dung", 120_000), ("vui-choi", 40_000)]
    assert sum(t["amount"] for t in txs) == 310_000
    assert all(t["channel"] == "cash" and t["direction"] == "out"
               and t["merchant"] == "Chợ Bến Thành" for t in txs)
    assert [t["category"] for t in txs] == ["an_uong", "cham_soc_ca_nhan", "mua_sam"]
    assert res["action"] is None and res["moves"] == []
    assert len({t["id"].rsplit("-", 1)[0] for t in txs}) == 1  # chung một mã yêu cầu
    assert _bal(h) == before
    assert len(client.get(f"/api/users/{P}/transactions", headers=h).json()) == n_before + 3


def test_cash_split_rejects_buffer_and_records_nothing():
    _, h = _approved()
    n_before = len(client.get(f"/api/users/{P}/transactions", headers=h).json())
    items = _items(300_000)
    items[2]["fund_id"] = "du-phong"
    assert _split(h, items=items).status_code == 422
    assert len(client.get(f"/api/users/{P}/transactions", headers=h).json()) == n_before
