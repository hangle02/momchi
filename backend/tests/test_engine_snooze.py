"""Lời dặn engine bị bỏ qua không được đề xuất lại trong `snooze_days`."""

import uuid
from datetime import timedelta

from fastapi.testclient import TestClient

from app.agent.proposals import reject_proposal, snoozed_keys
from app.main import app
from app.models import AutonomyLevel, AutonomySettings
from app.rules.engine import run_day
from app.store import get_store
from tests.test_autonomy import NOW, TODAY, state, total

client = TestClient(app)
ASK = AutonomySettings(per_action={"wallet_float": AutonomyLevel.ASK_FIRST})


def _morning(s, day, proposals):
    return run_day(s, day, now=NOW, phase="morning",
                   seen={p.id for p in proposals} | snoozed_keys(proposals, day, 7))


def test_rejected_engine_proposal_stays_away_until_snooze_ends():
    s = state(autonomy=ASK)
    [first] = run_day(s, TODAY, now=NOW, phase="morning").proposals
    assert first.payload["key"] == "engine:wallet_float:an>vi"
    rejected = [reject_proposal(first, TODAY)]

    for offset in (1, 6):
        res = _morning(s, TODAY + timedelta(days=offset), rejected)
        assert res.proposals == [] and res.actions == []
        assert total(res.state) == total(s)
    assert len(_morning(s, TODAY + timedelta(days=7), rejected).proposals) == 1


def test_pending_proposal_does_not_snooze():
    s = state(autonomy=ASK)
    [first] = run_day(s, TODAY, now=NOW, phase="morning").proposals
    assert snoozed_keys([first], TODAY, 7) == set()


def test_snooze_does_not_block_automatic_action():
    """User sau đó cho tự làm: key bị snooze không chặn việc tự động."""
    s = state()  # mặc định wallet_float = tự làm + báo sau
    res = run_day(s, TODAY, now=NOW, phase="morning", seen={"engine:wallet_float:an>vi"})
    assert len(res.actions) == 1


def test_tick_route_respects_rejection():
    h = {"X-Demo-Session": f"snooze-{uuid.uuid4().hex[:8]}"}
    uid = f"sinhvien:{h['X-Demo-Session']}"
    client.get("/api/users/sinhvien/state", headers=h)
    get_store().save_state(state(autonomy=ASK).model_copy(update={"user_id": uid}))

    def tick(day):
        client.post("/api/users/sinhvien/clock", headers=h, json={"date": day.isoformat()})
        r = client.post("/api/users/sinhvien/tick", headers=h, json={"phase": "morning"})
        return [p for p in r.json()["proposals"]
                if p["payload"].get("key") == "engine:wallet_float:an>vi"]

    [first] = tick(TODAY)
    client.post(f"/api/users/sinhvien/proposals/{first['id']}/reject", headers=h)
    assert tick(TODAY + timedelta(days=1)) == []
    assert len(tick(TODAY + timedelta(days=7))) == 1
