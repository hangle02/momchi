"""Tổng kết tháng: ngân sách theo kế hoạch (bù trước + % phần tiền về thật) so với chi thật; đề xuất
chỉnh % chỉ khi vượt 3 tháng liền và chỉ thành Lời dặn chờ duyệt (không tự đổi quy tắc)."""

import uuid

from fastapi.testclient import TestClient

from app.analyzer.month_report import prev_month
from app.main import app
from app.store import get_store

client = TestClient(app)
P = "vanphong"


def _guest(autonomy: dict | None = None):
    session = str(uuid.uuid4())
    h = {"X-Demo-Session": session}
    plan = client.post(f"/api/users/{P}/plan", headers=h, json={}).json()
    body = {"plan": plan, **({"autonomy": autonomy} if autonomy else {})}
    r = client.post(f"/api/users/{P}/plan/approve", headers=h, json=body)
    assert r.status_code == 200, r.text
    return f"{P}:{session}", h, r.json()


def test_prev_month_wraps_year():
    assert prev_month("2026-01") == "2025-12"
    assert prev_month("2026-11") == "2026-10"


def test_default_is_last_full_month_and_budget_follows_plan():
    _, h, st = _guest()
    r = client.get(f"/api/users/{P}/month-report", headers=h)
    assert r.status_code == 200, r.text
    rep = r.json()
    assert rep["month"] == prev_month(st["today"][:7]) and rep["partial"] is False
    split = next(x for x in st["rules"] if x["type"] == "on_income_split")
    base = max(0, rep["income"] - sum(split["fill_to"].values()))
    for f in rep["funds"]:
        fid = f["fund_id"]
        want = round(split["fill_to"].get(fid, 0) + split["allocations"][fid] * base)
        assert f["budget"] == want
        assert f["status"] in ("over", "ok", "under")
    assert rep["fixed_count"] > 0 and rep["fixed_total"] > 0


def test_bad_month_rejected():
    _, h, _ = _guest()
    assert client.get(f"/api/users/{P}/month-report?month=2026-13", headers=h).status_code == 422


def _starve(uid: str, fid: str = "vui-choi") -> None:
    """Cho Quỹ `fid` nhận rất ít khi có tiền về (dồn phần còn lại sang Quỹ khác, tổng không đổi):
    chắc chắn vượt ngân sách cả 3 tháng trong dữ liệu demo."""
    store = get_store()
    state = store.get_state(uid)
    rules = []
    for r in state.rules:
        if r.type == "on_income_split" and r.expires_on is None:
            alloc = dict(r.allocations)
            other = next(k for k in alloc if k != fid)
            alloc[other] = round(alloc[other] + alloc[fid] - 0.01, 4)
            alloc[fid] = 0.01
            r = r.model_copy(update={"allocations": alloc})
        rules.append(r)
    store.save_state(state.model_copy(update={"rules": rules}))


def test_suggestion_only_when_over_three_months_and_becomes_pending_proposal():
    uid, h, st = _guest()
    _starve(uid)
    rep = client.get(f"/api/users/{P}/month-report", headers=h).json()
    sug = next(x for x in rep["suggestions"] if x["fund_id"] == "vui-choi")
    assert sug["months_over"] == 3 and sug["avg_spent"] > sug["budget"]
    assert sug["current_pct"] < sug["suggested_pct"] <= sug["current_pct"] + 15
    r = client.post(f"/api/users/{P}/month-report/suggestion", headers=h,
                    json={"fund_id": sug["fund_id"], "percent": sug["suggested_pct"]})
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["kind"] == "update_rule" and p["status"] == "pending"
    # Chưa duyệt thì quy tắc chưa đổi.
    rules = get_store().get_state(uid).rules
    split = next(x for x in rules if x.type == "on_income_split")
    assert round(split.allocations[sug["fund_id"]] * 100, 1) == sug["current_pct"]
    # Duyệt: Quỹ đó nhận % mới, tổng tỉ lệ không đổi.
    before = sum(split.allocations.values())
    r = client.post(f"/api/users/{P}/proposals/{p['id']}/approve", headers=h)
    assert r.status_code == 200, r.text
    split = next(x for x in get_store().get_state(uid).rules if x.type == "on_income_split")
    assert round(split.allocations[sug["fund_id"]] * 100, 1) == sug["suggested_pct"]
    assert abs(sum(split.allocations.values()) - before) < 1e-6


def test_no_suggestion_for_fund_without_one():
    uid, h, st = _guest()
    _starve(uid)
    rep = client.get(f"/api/users/{P}/month-report", headers=h).json()
    have = {s["fund_id"] for s in rep["suggestions"]}
    other = next(f["fund_id"] for f in rep["funds"] if f["fund_id"] not in have)
    r = client.post(f"/api/users/{P}/month-report/suggestion", headers=h,
                    json={"fund_id": other, "percent": 30})
    assert r.status_code == 409


def test_current_month_counts_momchi_actions_and_saved():
    _, h, st = _guest({"per_action": {"income_split": "auto_notify"}})
    res = client.post(f"/api/users/{P}/transactions", headers=h,
                      json={"direction": "in", "amount": 20_000_000, "merchant": "Thưởng"}).json()
    kinds = {f["id"]: f["type"] for f in st["funds"]}
    split = next(a for a in res["actions"] if a["action"] == "income_split")
    moves = split["payload"].get("moves") or [split["payload"]]
    saving = ("goal", "buffer", "saving")
    want = sum(m["amount"] for m in moves if kinds.get(m["to_fund"]) in saving)
    rep = client.get(f"/api/users/{P}/month-report?month={st['today'][:7]}", headers=h).json()
    assert rep["partial"] is True
    assert rep["splits"] >= 1
    assert rep["saved"] >= want > 0  # phần chia vào Quỹ Dự phòng


# ---------- Câu kết luận, nhịp chi, nhờ kế hoạch ----------


def test_short_money():
    from app.analyzer.month_report import short

    assert short(1_279_000) == "1,3tr" and short(2_000_000) == "2tr"
    assert short(620_000) == "620k" and short(0) == "0đ"


def test_headline_and_over_note_name_the_merchants():
    uid, h, _ = _guest()
    _starve(uid)
    rep = client.get(f"/api/users/{P}/month-report", headers=h).json()
    assert rep["headline"].startswith(f"Tháng {int(rep['month'][5:])} bạn giữ được kế hoạch")
    over = next(f for f in rep["funds"] if f["fund_id"] == "vui-choi")
    assert over["status"] == "over"
    assert over["note"].startswith("Chủ yếu do ")  # cửa hàng tăng chi so với 3 tháng trước
    assert "Vui chơi tự do" in rep["headline"] and "phần vượt lấy từ ví" in rep["headline"]


def test_rhythm_notes_use_weekly_market_and_restock_cycle():
    _, h, _ = _guest()
    rep = client.get(f"/api/users/{P}/month-report", headers=h).json()
    notes = {f["fund_id"]: f["note"] or "" for f in rep["funds"]}
    # An đi chợ chủ nhật; mua Watsons theo chu kỳ ~1 tháng.
    assert any("Đi chợ chủ nhật" in n for n in notes.values())
    assert any("Watsons" in n for n in notes.values())


def test_plan_effect_replays_the_month():
    _, h, _ = _guest()
    rep = client.get(f"/api/users/{P}/month-report", headers=h).json()
    e = rep["plan_effect"]
    assert e is not None and e["days"] >= 28
    assert e["set_aside"] >= 0 and isinstance(e["bills_ok"], bool) and e["warnings"] >= 0
    assert rep["fixed_names"] and len(rep["fixed_names"]) <= 3


def test_no_plan_effect_before_plan_approved():
    session = str(uuid.uuid4())
    rep = client.get(f"/api/users/{P}/month-report", headers={"X-Demo-Session": session}).json()
    assert rep["plan_effect"] is None and rep["funds"] == []
