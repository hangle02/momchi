"""Lịch chạy hằng ngày (app/jobs.py): Momchi tự chạy quy tắc cho mọi tài khoản thật mà không cần
người dùng mở app. Chạy lại không làm trùng, bù đúng ngày đã lỡ, bảo toàn tiền, một tài khoản lỗi
không chặn tài khoản khác. Chạy trên MemoryStore và DynamoStore (moto)."""

import uuid
from datetime import date, datetime, timedelta

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from app import identity, jobs
from app.api import auth_routes, routes
from app.main import app
from app.store.dynamo import DynamoStore
from app.store.memory import MemoryStore

client = TestClient(app)
TODAY = date(2026, 11, 27)
PASSWORD = "matkhau-dai-123"
AT_21 = datetime(2026, 11, 27, 21, 0, tzinfo=identity.VN_TZ)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY)


@pytest.fixture(params=["memory", "dynamodb"])
def store(request, monkeypatch):
    def use(s):
        monkeypatch.setattr(routes, "get_store", lambda: s)
        monkeypatch.setattr(auth_routes, "get_store", lambda: s)
        return s

    if request.param == "memory":
        yield use(MemoryStore())
        return
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName="momchi-jobs", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                  {"AttributeName": "sk", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}])
        yield use(DynamoStore("momchi-jobs"))


def _signup() -> tuple[dict, str]:
    r = client.post("/api/auth/signup",
                    json={"username": f"u{uuid.uuid4().hex[:10]}", "password": PASSWORD})
    assert r.status_code == 201, r.text
    res = r.json()
    return {"Authorization": f"Bearer {res['token']}"}, res["account"]["user_id"]


def _approved(daily: int = 10_000) -> tuple[dict, str]:
    """Tài khoản thật đã duyệt kế hoạch, có hạn mức ngày tự làm: mỗi ngày chạy là có đúng một việc
    `daily_allowance`, dễ đếm."""
    h, uid = _signup()
    client.put("/api/auth/me/profile", headers=h,
               json={"monthly_income": 20_000_000, "balance": 10_000_000})
    plan = client.post(f"/api/users/{uid}/plan", headers=h, json={}).json()
    spending = next(f["fund"]["id"] for f in plan["funds"] if f["fund"]["type"] == "spending")
    plan["rules"] = [r for r in plan["rules"] if r["type"] != "daily_allowance"]
    plan["rules"].append({"type": "daily_allowance", "from_fund": spending, "amount": daily})
    autonomy = {"per_action": {"daily_allowance": "auto_notify"}, "max_auto_amount": 1_000_000}
    r = client.post(f"/api/users/{uid}/plan/approve", headers=h,
                    json={"plan": plan, "autonomy": autonomy})
    assert r.status_code == 200, r.text
    return h, uid


def _runs(store, uid: str) -> int:
    return sum(1 for a in store.list_actions(uid) if a.action == "daily_allowance")


def _total(store, uid: str) -> int:
    s = store.get_state(uid)
    return s.wallet_balance + sum(f.balance for f in s.funds)


def test_lists_real_accounts(store):
    _, a = _signup()
    _, b = _signup()
    names = store.list_account_usernames()
    assert identity.username_of(a) in names and identity.username_of(b) in names


def test_runs_today_without_opening_app_and_is_idempotent(store):
    _, uid = _approved()
    total = _total(store, uid)
    r = jobs.run_daily(store, AT_21)
    assert r.ran == 1 and r.errors == [] and r.actions >= 1
    assert _runs(store, uid) == 1
    assert _total(store, uid) == total  # chỉ chuyển giữa ví và Quỹ
    # Chạy lại cùng ngày (EventBridge gọi lại / người dùng vừa mở app): không làm trùng.
    again = jobs.run_daily(store, AT_21)
    assert again.actions == 0 and _runs(store, uid) == 1


def test_catches_up_missed_days_then_runs_today(store, monkeypatch):
    _, uid = _approved()
    total = _total(store, uid)
    jobs.run_daily(store, AT_21)
    monkeypatch.setattr(identity, "today_vn", lambda: TODAY + timedelta(days=3))
    r = jobs.run_daily(store, AT_21 + timedelta(days=3))
    # 28, 29 (bù) + 30/11 (hôm nay); 27 đã chạy rồi nên không lặp lại.
    assert _runs(store, uid) == 4 and r.errors == []
    assert store.get_state(uid).today == TODAY + timedelta(days=3)
    assert _total(store, uid) == total


def test_skips_accounts_without_plan(store):
    _signup()
    r = jobs.run_daily(store, AT_21)
    assert r.accounts >= 1 and r.ran == 0 and r.actions == 0


def test_one_broken_account_does_not_stop_others(store, monkeypatch):
    _, bad = _approved()
    _, good = _approved()
    real = jobs.load_state

    def flaky(s, uid):
        if uid == bad:
            raise RuntimeError("hỏng")
        return real(s, uid)

    monkeypatch.setattr(jobs, "load_state", flaky)
    r = jobs.run_daily(store, AT_21)
    assert len(r.errors) == 1 and identity.username_of(bad) in r.errors[0]
    assert _runs(store, good) == 1


def test_lambda_handler_returns_summary(monkeypatch):
    s = MemoryStore()
    monkeypatch.setattr(jobs, "get_store", lambda: s)
    out = jobs.handler({}, None)
    assert out == {"accounts": 0, "ran": 0, "actions": 0, "proposals": 0, "errors": []}
