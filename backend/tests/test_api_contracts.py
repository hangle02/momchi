"""Hợp đồng API (B0): mọi endpoint stub trả 200 và parse được bằng model tương ứng.

Kèm vài kiểm tra nhất quán của fixture để FE không code theo số liệu sai.
"""

import uuid

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter

from app.main import app
from app.models import (
    WALLET_ID,
    ActionLog,
    Analysis,
    AutonomySettings,
    ChatMessage,
    Plan,
    Proposal,
    RescuePlan,
    RouteResult,
    RoutingOverride,
    SimulationResult,
    UserState,
)

client = TestClient(app)

PERSONAS = ["sinhvien", "vanphong"]

GRABFOOD = {
    "id": "t-demo-1", "date": "2026-11-02", "amount": 85_000, "direction": "out",
    "merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn", "channel": "linked",
}


def _parse(adapter_type, data):
    return TypeAdapter(adapter_type).validate_python(data)


def _seeded(user: str) -> dict[str, str]:
    """Phiên mới có trạng thái mẫu "đã duyệt kế hoạch" (fixture state.json) + Lời dặn mẫu
    (fixture proposals.json). /route, /routing-overrides (spec payment-routing) và /proposals
    (spec chat-agent) đã là logic thật, đọc từ store."""
    from app.store import get_store

    session = str(uuid.uuid4())
    uid = f"{user}:{session}"
    state = UserState.model_validate(_fixture_json(user, "state"))
    get_store().save_state(state.model_copy(update={"user_id": uid}))
    for p in _parse(list[Proposal], _fixture_json(user, "proposals")):
        get_store().save_proposal(uid, p)
    return {"X-Demo-Session": session}


# (method, path, json body, response type). {u} = user id, {pid}/{aid}/{rid} điền theo fixture.
ENDPOINTS = [
    ("get", "/users/{u}/state", None, UserState),
    ("get", "/users/{u}/analysis", None, Analysis),
    ("post", "/users/{u}/plan", {"goal": None}, Plan),
    ("post", "/users/{u}/plan", None, Plan),
    ("post", "/users/{u}/simulate", {}, SimulationResult),
    ("post", "/users/{u}/route", GRABFOOD, RouteResult),
    ("post", "/users/{u}/routing-overrides", {"match": "GrabMart", "fund_id": "vui-choi"},
     list[RoutingOverride]),
    ("post", "/users/{u}/rescue", {"amount": 1_500_000, "reason": "Vỡ màn hình"}, RescuePlan),
    ("post", "/users/{u}/rescue/{rid}/confirm", {"adjustments": {}}, UserState),
    ("post", "/users/{u}/chat", {"text": "Cơm trưa 55k"}, ChatMessage),
    ("get", "/users/{u}/proposals", None, list[Proposal]),
    ("post", "/users/{u}/proposals/{pid}/approve", None, Proposal),
    ("post", "/users/{u}/proposals/{pid}/reject", None, Proposal),
    ("get", "/users/{u}/autonomy", None, AutonomySettings),
    ("put", "/users/{u}/autonomy", AutonomySettings().model_dump(mode="json"), AutonomySettings),
    ("get", "/users/{u}/actions-log", None, list[ActionLog]),
    ("post", "/users/{u}/actions-log/{aid}/undo", None, ActionLog),
]


def _ids(user: str, headers: dict | None = None) -> dict:
    """{aid}: /actions-log đã là logic thật (spec autonomy) → tạo một việc thật trong phiên
    `headers` bằng /simulate-payment (trừ đúng Quỹ, mức tự làm của trạng thái mẫu).
    {pid}: Lời dặn mẫu đã nạp vào phiên (`_seeded`)."""
    pid = aid = ""
    if headers is not None:
        pid = client.get(f"/api/users/{user}/proposals", headers=headers).json()[-1]["id"]
        r = client.post(f"/api/users/{user}/simulate-payment", headers=headers,
                        json={"merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn",
                              "amount": 50_000})
        aid = r.json()["action"]["id"]
    # /rescue là logic thật (spec rescue): phương án lưu trong phiên `headers`
    rid = client.post(f"/api/users/{user}/rescue", json={"amount": 1, "reason": "x"},
                      headers=headers).json()["id"]
    return {"u": user, "pid": pid, "aid": aid, "rid": rid}


@pytest.mark.parametrize("user", PERSONAS)
@pytest.mark.parametrize(("method", "path", "body", "model"), ENDPOINTS,
                         ids=[f"{m.upper()} {p}" for m, p, _, _ in ENDPOINTS])
def test_stub_returns_200_and_parses(user, method, path, body, model):
    headers = _seeded(user)
    url = "/api" + path.format(**_ids(user, headers))
    kwargs = {} if body is None else {"json": body}
    r = getattr(client, method)(url, headers=headers, **kwargs)
    assert r.status_code == 200, r.text
    _parse(model, r.json())


def test_session_suffix_keeps_internal_user_id():
    r = client.get("/api/users/sinhvien:abc-123/state")
    assert r.status_code == 200
    assert r.json()["user_id"] == "sinhvien:abc-123"


def test_unknown_user_404():
    # Không còn endpoint STUB nào đọc fixture theo persona (rescue là logic thật) → bỏ case 501.
    assert client.get("/api/users/khong-ton-tai/analysis").status_code == 404
    assert client.post("/api/users/khong-ton-tai/rescue",
                       json={"amount": 1, "reason": "x"}).status_code == 404


def test_unknown_ids_404():
    assert client.post("/api/users/sinhvien/proposals/nope/approve").status_code == 404
    assert client.post("/api/users/sinhvien/actions-log/nope/undo").status_code == 404
    assert client.post("/api/users/sinhvien/rescue/nope/confirm").status_code == 404


def test_approve_reject_undo_change_status():
    h = _seeded("sinhvien")
    first, second = [p["id"] for p in
                     client.get("/api/users/sinhvien/proposals", headers=h).json()][::-1]
    base = "/api/users/sinhvien/proposals"
    assert client.post(f"{base}/{first}/approve", headers=h).json()["status"] == "approved"
    assert client.post(f"{base}/{second}/reject", headers=h).json()["status"] == "rejected"
    # đã xử lý rồi thì không duyệt / bỏ qua lại được
    assert client.post(f"{base}/{first}/reject", headers=h).status_code == 409
    assert client.post(f"{base}/{second}/approve", headers=h).status_code == 409
    aid = _ids("sinhvien", h)["aid"]
    assert client.post(f"/api/users/sinhvien/actions-log/{aid}/undo", headers=h).json()["undone"]


def test_route_uses_real_routing():
    r = client.post("/api/users/sinhvien/route", json=GRABFOOD, headers=_seeded("sinhvien"))
    d = RouteResult.model_validate(r.json()).decision
    assert d.category == "an_uong"
    assert d.sources[0][0] == "chi-tieu"
    assert d.timing == "refill_after"  # ví đệm 100k đủ cho đơn 85k


def test_routing_override_replaces_same_match():
    h = _seeded("vanphong")
    r = client.post("/api/users/vanphong/routing-overrides",
                    json={"match": "grabmart", "fund_id": "vui-choi"}, headers=h)
    overrides = _parse(list[RoutingOverride], r.json())
    # thêm override mới, giữ override sẵn có ("gửi tiền về nhà" -> Quỹ Nhà)
    assert [(o.match, o.fund_id) for o in overrides] == [
        ("gửi tiền về nhà", "nha"), ("grabmart", "vui-choi")]
    bad = client.post("/api/users/vanphong/routing-overrides",
                      json={"match": "xyz", "fund_id": "khong-co"}, headers=h)
    assert bad.status_code == 422


def _fixture_json(user, name):
    import json
    from pathlib import Path
    path = Path(__file__).resolve().parents[1] / "data" / "fixtures" / user / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8"))


# ---------- Nhất quán của fixture ----------


@pytest.mark.parametrize("user", PERSONAS)
def test_fixture_plan_and_state_consistent(user):
    plan = Plan.model_validate(client.post(f"/api/users/{user}/plan").json())
    # GET /state đã là logic thật (core-state, chưa có Quỹ trước plan/approve); fixture state.json
    # vẫn là trạng thái mẫu "đã duyệt kế hoạch" mà các endpoint STUB khác dùng.
    state = UserState.model_validate(_fixture_json(user, "state"))
    fund_ids = {f.fund.id for f in plan.funds}
    assert 3 <= len(plan.funds) <= 6
    assert any(f.fund.type == "buffer" for f in plan.funds)
    assert {f.id for f in state.funds} == fund_ids

    rules = {r.type: r for r in plan.rules}
    assert "daily_allowance" not in rules  # không mặc định chia đều theo ngày
    split = rules["on_income_split"]
    assert sum(split.allocations.values()) <= 1 + 1e-9
    assert set(split.allocations) <= fund_ids
    assert rules["sweep_leftover"].keep_in_wallet == rules["wallet_float"].target
    for r in plan.rules:
        for key in ("fund_id", "to_fund", "from_fund", "top_up_from"):
            if hasattr(r, key):
                assert getattr(r, key) in fund_ids, (r.type, key)

    # mỗi danh mục chi chính thuộc đúng 1 Quỹ
    for cat in ("an_uong", "di_chuyen"):
        assert sum(cat in f.fund.categories for f in plan.funds) == 1


@pytest.mark.parametrize("user", PERSONAS)
def test_fixture_simulation_consistent(user):
    sim = SimulationResult.model_validate(client.post(f"/api/users/{user}/simulate").json())
    assert len(sim.days) == 30
    assert WALLET_ID in sim.balances
    for fid, series in sim.balances.items():
        assert len(series) == len(sim.days), fid
        if fid != WALLET_ID:
            assert min(series) >= 0, fid  # Quỹ không bao giờ âm
    # Ví chỉ được âm vào ngày có cảnh báo "shortfall" (ngoài đời Momchi gợi ý Cần tiền gấp)
    alert_days = {e.date for e in sim.events if e.kind == "shortfall"}
    for day, bal in zip(sim.days, sim.balances[WALLET_ID], strict=True):
        if bal < 0:
            assert any(d <= day for d in alert_days), day
    assert sim.plan_end_balance == sum(s[-1] for s in sim.balances.values())
    # quy tắc chỉ chuyển tiền giữa các Quỹ, không tạo ra tiền, không bỏ qua khoản chi
    assert sim.plan_end_balance == sim.baseline_end_balance
    assert sim.set_aside >= 0
    assert set(sim.coverage) == set(sim.balances) - {WALLET_ID}
