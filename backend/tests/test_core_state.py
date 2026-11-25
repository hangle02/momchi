"""Spec core-state: trạng thái user, phiên demo (X-Demo-Session), đồng hồ demo, reset, store."""

import json
import uuid
from datetime import date, datetime, timedelta

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from app.config import Settings
from app.main import app
from app.models import ActionLog, Proposal, ProposalStatus, Transaction, UserState
from app.state import InvalidSession, resolve_user_id
from app.store.base import Store
from app.store.dynamo import DynamoStore
from app.store.memory import MemoryStore
from app.store.personas import PERSONA_DIR, persona_transactions

client = TestClient(app)

STARTING = {"sinhvien": 1_200_000, "vanphong": 3_500_000, "freelancer": 9_000_000}
DEMO_TODAY = date(2026, 11, 2)


def _session() -> dict[str, str]:
    return {"X-Demo-Session": str(uuid.uuid4())}


def _total(state: UserState) -> int:
    return state.wallet_balance + sum(f.balance for f in state.funds)


# ---------- Dữ liệu & cấu hình ----------


def test_demo_today_default_is_monday_after_market_day():
    assert Settings().demo_today == DEMO_TODAY
    assert DEMO_TODAY.weekday() == 0  # thứ 2


@pytest.mark.parametrize(("persona", "amount"), STARTING.items())
def test_persona_starting_balance(persona, amount):
    data = json.loads((PERSONA_DIR / f"{persona}.json").read_text(encoding="utf-8"))
    assert data["starting_balance"] == amount
    listed = {p["id"]: p for p in client.get("/api/personas").json()}
    assert listed[persona]["starting_balance"] == amount


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong"])
def test_fixture_state_distributes_exactly_starting_balance(persona):
    """Trạng thái mẫu "đã duyệt kế hoạch" chỉ chia lại starting_balance, không tạo/mất tiền."""
    path = PERSONA_DIR.parent / "fixtures" / persona / "state.json"
    fx = UserState.model_validate_json(path.read_text(encoding="utf-8"))
    assert fx.today == DEMO_TODAY
    assert _total(fx) == STARTING[persona]


# ---------- Trạng thái ban đầu ----------


@pytest.mark.parametrize("persona", STARTING)
def test_initial_state_all_money_in_wallet(persona):
    h = _session()
    st = UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())
    assert st.user_id == f"{persona}:{h['X-Demo-Session']}"
    assert st.today == DEMO_TODAY
    assert st.funds == [] and st.rules == [] and st.advances == []
    assert st.wallet_balance == STARTING[persona]
    assert not st.plan_approved


# ---------- Phiên demo ----------


def test_resolve_user_id():
    assert resolve_user_id("sinhvien", "abc-1") == "sinhvien:abc-1"
    assert resolve_user_id("sinhvien:abc-1", None) == "sinhvien:abc-1"
    assert resolve_user_id("sinhvien:abc-1", "abc-1") == "sinhvien:abc-1"
    assert resolve_user_id("sinhvien", None) == "sinhvien"
    with pytest.raises(KeyError):
        resolve_user_id("khong-ton-tai", "abc")
    with pytest.raises(KeyError):
        resolve_user_id("../etc", None)
    for bad in ("a b", "x" * 65, "a#b", "user#x"):
        with pytest.raises(InvalidSession):
            resolve_user_id("sinhvien", bad)
    with pytest.raises(InvalidSession):
        resolve_user_id("sinhvien:abc", "xyz")


def test_bad_session_422_unknown_persona_404():
    assert client.get("/api/users/sinhvien/state",
                      headers={"X-Demo-Session": "a b; c"}).status_code == 422
    assert client.get("/api/users/khong-ton-tai/state", headers=_session()).status_code == 404
    assert client.post("/api/users/khong-ton-tai/reset").status_code == 404


def test_sessions_are_isolated():
    a, b = _session(), _session()
    r = client.post("/api/users/vanphong/clock", json={"date": "2026-10-20"}, headers=a)
    assert r.status_code == 200
    assert r.json()["today"] == "2026-10-20"
    assert client.get("/api/users/vanphong/state", headers=a).json()["today"] == "2026-10-20"
    assert client.get("/api/users/vanphong/state", headers=b).json()["today"] == "2026-11-02"
    # path đã có phiên == header
    sid = a["X-Demo-Session"]
    assert client.get(f"/api/users/vanphong:{sid}/state").json()["today"] == "2026-10-20"


# ---------- Đồng hồ demo ----------


def test_clock_to_rescue_scenario_keeps_money_and_filters_transactions():
    h = _session()
    scenario = next(p for p in client.get("/api/personas").json() if p["id"] == "sinhvien")[
        "rescue_scenario"]
    before = UserState.model_validate(client.get("/api/users/sinhvien/state", headers=h).json())
    all_txs = client.get("/api/users/sinhvien/transactions", headers=h).json()
    st = UserState.model_validate(client.post(
        "/api/users/sinhvien/clock", json={"date": scenario["date"]}, headers=h).json())
    assert st.today.isoformat() == scenario["date"]
    assert _total(st) == _total(before)  # đổi ngày không tạo/mất tiền
    txs = client.get("/api/users/sinhvien/transactions", headers=h).json()
    assert txs and all(t["date"] <= scenario["date"] for t in txs)
    assert len(txs) < len(all_txs)


def test_clock_rejects_out_of_range_and_bad_body():
    h = _session()
    url = "/api/users/sinhvien/clock"
    assert client.post(url, json={"date": "2020-01-01"}, headers=h).status_code == 422
    assert client.post(url, json={"date": "2030-01-01"}, headers=h).status_code == 422
    assert client.post(url, json={"date": "không phải ngày"}, headers=h).status_code == 422
    assert client.post(url, json={}, headers=h).status_code == 422
    assert client.post(url, json={"date": "2026-11-20"}, headers=h).status_code == 200


# ---------- Reset ----------


def test_reset_returns_initial_state_and_clears_session_data():
    from app.store import get_store

    h = _session()
    uid = f"freelancer:{h['X-Demo-Session']}"
    client.post("/api/users/freelancer/clock", json={"date": "2026-10-25"}, headers=h)
    store = get_store()
    store.append_transaction(uid, _tx("cash-1", date(2026, 10, 25)))
    store.save_proposal(uid, _proposal("p1"))
    store.append_action(uid, _action("a1", 0))
    seen = {t["id"] for t in client.get("/api/users/freelancer/transactions", headers=h).json()}
    assert "cash-1" in seen

    st = UserState.model_validate(client.post("/api/users/freelancer/reset", headers=h).json())
    assert st.today == DEMO_TODAY
    assert st.wallet_balance == STARTING["freelancer"] and st.funds == []
    assert store.list_proposals(uid) == [] and store.list_actions(uid) == []
    assert store.list_appended_transactions(uid) == []
    # lịch sử persona vẫn nguyên; "hôm nay" về 2/11 nên thấy lại cả 26–31/10
    after = client.get("/api/users/freelancer/transactions", headers=h).json()
    assert len(after) == len(persona_transactions("freelancer"))


# ---------- Store: cùng hợp đồng cho memory và DynamoDB (moto) ----------


def _tx(tid: str, d: date, amount: int = 55_000) -> Transaction:
    return Transaction(id=tid, date=d, amount=amount, direction="out", merchant="Tiền mặt",
                       raw_desc="Cơm trưa")


def _proposal(pid: str) -> Proposal:
    return Proposal(id=pid, kind="transfer", payload={"amount": 100_000}, reason="Vì sao",
                    if_not="Nếu không")


def _action(aid: str, minutes: int) -> ActionLog:
    at = datetime(2026, 11, 2, 8, 0) + timedelta(minutes=minutes)
    return ActionLog(id=aid, at=at, action="wallet_float", description="Nạp ví đệm",
                     reason="Sáng nay")


@pytest.fixture(params=["memory", "dynamodb"])
def store(request, monkeypatch):
    if request.param == "memory":
        yield MemoryStore()
        return
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName="momchi-test", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                  {"AttributeName": "sk", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}],
        )
        yield DynamoStore("momchi-test")


def test_store_state_roundtrip(store: Store):
    uid = "sinhvien:s1"
    assert store.get_state(uid) is None
    fx = PERSONA_DIR.parent / "fixtures" / "sinhvien" / "state.json"
    st = UserState.model_validate_json(fx.read_text(encoding="utf-8")).model_copy(
        update={"user_id": uid})
    store.save_state(st)
    assert store.get_state(uid) == st
    store.save_state(st.model_copy(update={"wallet_balance": 1}))
    assert store.get_state(uid).wallet_balance == 1


def test_store_transactions(store: Store):
    uid = "sinhvien:s1"
    history = store.get_transactions(uid)
    assert len(history) > 100
    store.append_transaction(uid, _tx("cash-2", date(2026, 11, 2)))
    store.append_transaction(uid, _tx("cash-1", date(2026, 11, 2), 30_000))
    assert [t.id for t in store.list_appended_transactions(uid)] == ["cash-2", "cash-1"]
    txs = store.get_transactions(uid)
    assert [t.id for t in txs[-2:]] == ["cash-2", "cash-1"]
    assert len(txs) == len(history) + 2
    with pytest.raises(ValueError):
        store.append_transaction(uid, _tx("cash-1", date(2026, 11, 2)))
    with pytest.raises(ValueError):  # trùng id trong lịch sử persona
        store.append_transaction(uid, _tx(history[0].id, date(2026, 11, 2)))
    assert store.list_appended_transactions("sinhvien:s2") == []


def test_store_proposals_upsert_keeps_order(store: Store):
    uid = "vanphong:s1"
    store.save_proposal(uid, _proposal("p1"))
    store.save_proposal(uid, _proposal("p2"))
    store.save_proposal(uid, _proposal("p1").model_copy(update={"status": ProposalStatus.APPROVED}))
    got = store.list_proposals(uid)
    assert [p.id for p in got] == ["p1", "p2"]
    assert got[0].status == ProposalStatus.APPROVED


def test_store_actions_sorted_and_overwrite(store: Store):
    uid = "vanphong:s1"
    store.append_action(uid, _action("a2", 10))
    store.append_action(uid, _action("a1", 0))
    store.append_action(uid, _action("a2", 10).model_copy(update={"undone": True}))
    got = store.list_actions(uid)
    assert [a.id for a in got] == ["a1", "a2"]
    assert got[1].undone


def test_store_reset_only_touches_one_user(store: Store):
    a, b = "sinhvien:a", "sinhvien:b"
    for uid in (a, b):
        store.save_state(UserState(user_id=uid, today=DEMO_TODAY, funds=[], rules=[]))
        store.append_transaction(uid, _tx("cash-1", DEMO_TODAY))
        store.save_proposal(uid, _proposal("p1"))
        store.append_action(uid, _action("a1", 0))
    store.reset(a)
    assert store.get_state(a) is None
    assert store.list_appended_transactions(a) == []
    assert store.list_proposals(a) == [] and store.list_actions(a) == []
    assert store.get_state(b) is not None
    assert len(store.list_proposals(b)) == 1 and len(store.list_actions(b)) == 1


def test_get_store_selects_backend(monkeypatch):
    from app import config
    from app import store as store_pkg

    monkeypatch.setenv("STORE_BACKEND", "dynamodb")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    config.get_settings.cache_clear()
    store_pkg.get_store.cache_clear()
    try:
        assert isinstance(store_pkg.get_store(), DynamoStore)
    finally:
        monkeypatch.delenv("STORE_BACKEND")
        config.get_settings.cache_clear()
        store_pkg.get_store.cache_clear()
    assert isinstance(store_pkg.get_store(), MemoryStore)


def test_dynamo_concurrent_duplicate_append_raises_value_error():
    """2 request ghi cùng id: request thua phải nhận ValueError (hợp đồng Store), không phải 500."""
    import boto3
    import pytest
    from moto import mock_aws

    from app.models import Direction, Transaction
    from app.store.dynamo import DynamoStore

    with mock_aws():
        ddb = boto3.resource("dynamodb", region_name="ap-southeast-1")
        table = ddb.create_table(
            TableName="t", BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}],
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                  {"AttributeName": "sk", "AttributeType": "S"}])
        store = DynamoStore("t", table=table)
        tx = Transaction(id="x1", date="2026-11-02", amount=1000, direction=Direction.OUT,
                         merchant="Phở Hòa")
        store._put_transaction("sinhvien:s", tx)
        with pytest.raises(ValueError):
            store._put_transaction("sinhvien:s", tx)  # bỏ qua pre-check, như request thua race


def test_store_chat_and_llm_usage(store: Store):
    from app.models import ChatMessage

    uid = "sinhvien:chat"
    assert store.list_chat(uid) == [] and store.llm_calls(uid, DEMO_TODAY) == 0
    store.append_chat(uid, ChatMessage(role="user", text="Cơm trưa 55k"))
    store.append_chat(uid, ChatMessage(role="assistant", text="Momchi ghi rồi nha"))
    assert [m.role for m in store.list_chat(uid)] == ["user", "assistant"]
    store.add_llm_calls(uid, DEMO_TODAY, 2)
    store.add_llm_calls(uid, DEMO_TODAY, 3)
    assert store.llm_calls(uid, DEMO_TODAY) == 5
    assert store.llm_calls(uid, DEMO_TODAY + timedelta(days=1)) == 0
    store.reset(uid)  # xóa chat, giữ số lượt LLM (không vượt được giới hạn bằng đặt lại demo)
    assert store.list_chat(uid) == [] and store.llm_calls(uid, DEMO_TODAY) == 5
