"""FileStore (chạy local): dữ liệu còn nguyên sau khi backend khởi động lại."""

import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi.testclient import TestClient

from app.models import Account, AuthSession, Direction, PaymentChannel, Transaction
from app.store.file import FileStore


def test_survives_restart(tmp_path):
    path = tmp_path / "store.json"
    a = FileStore(path)
    now = datetime.now(UTC)
    a.create_account(Account(username="thu", display_name="Thu", password_hash="x", created_at=now))
    a.save_auth_session(AuthSession(token_hash="h", username="thu", created_at=now,
                                    expires_at=now + timedelta(days=1)))
    tx = Transaction(id="m-1", date=date(2026, 11, 2), amount=30_000, direction=Direction.OUT,
                     merchant="Bánh mì", raw_desc="Bánh mì", channel=PaymentChannel.CASH)
    a.append_transaction("sinhvien:s1", tx)
    a.add_llm_calls("sinhvien:s1", date(2026, 11, 29), 2)

    b = FileStore(path)  # "khởi động lại"
    assert b.get_account("thu").display_name == "Thu"
    assert b.get_auth_session("h").username == "thu"
    assert [t.id for t in b.list_appended_transactions("sinhvien:s1")] == ["m-1"]
    assert b.llm_calls("sinhvien:s1", date(2026, 11, 29)) == 2


def test_reset_is_persisted(tmp_path):
    path = tmp_path / "store.json"
    a = FileStore(path)
    tx = Transaction(id="m-1", date=date(2026, 11, 2), amount=1, direction=Direction.OUT,
                     merchant="A", raw_desc="A", channel=PaymentChannel.CASH)
    a.append_transaction("sinhvien:s2", tx)
    a.reset("sinhvien:s2")
    assert FileStore(path).list_appended_transactions("sinhvien:s2") == []


def test_corrupt_file_starts_empty(tmp_path):
    path = tmp_path / "store.json"
    path.write_text("{không phải json", "utf-8")
    s = FileStore(path)
    assert s.get_account("thu") is None
    s.save_auth_session(AuthSession(token_hash="h", username="thu",
                                    created_at=datetime.now(UTC),
                                    expires_at=datetime.now(UTC) + timedelta(days=1)))
    assert FileStore(path).get_auth_session("h") is not None  # ghi đè được file hỏng


def test_api_session_survives_restart(tmp_path, monkeypatch):
    """Đăng nhập demo, "khởi động lại" store, token cũ vẫn dùng được."""
    import app.store as store_mod

    path = tmp_path / "store.json"
    store = FileStore(path)
    monkeypatch.setattr(store_mod, "get_store", lambda: store)
    from app.api import auth_routes, routes

    monkeypatch.setattr(routes, "get_store", lambda: store, raising=False)
    monkeypatch.setattr(auth_routes, "get_store", lambda: store, raising=False)
    from app import auth, state

    monkeypatch.setattr(auth, "get_store", lambda: store, raising=False)
    monkeypatch.setattr(state, "get_store", lambda: store, raising=False)
    from app.main import app

    c = TestClient(app)
    r = c.post("/api/auth/login", json={"username": "demo_an", "password": "momchi2026"})
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    uid = r.json()["account"]["user_id"]

    restarted = FileStore(path)
    for mod in (store_mod, routes, auth_routes, auth, state):
        monkeypatch.setattr(mod, "get_store", lambda: restarted, raising=False)
    h = {"Authorization": f"Bearer {token}", "X-Demo-Session": str(uuid.uuid4())}
    assert c.get("/api/auth/me", headers=h).status_code == 200
    assert c.get(f"/api/users/{uid}/state", headers=h).status_code == 200
