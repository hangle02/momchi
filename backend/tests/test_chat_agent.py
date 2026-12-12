"""Spec chat-agent: vòng lặp tool use (MockLLM queue), tools, lịch sử chat, giới hạn lượt LLM,
duyệt / bỏ qua Lời dặn (áp dụng thật, bảo toàn tiền), snooze, cập nhật Lời dặn sau hoàn tác."""

import json
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agent.loop import (
    AI_DOWN_TEXT,
    CLAIM_FAIL_TEXT,
    LIMIT_TEXT,
    MAX_ROUNDS,
    history_messages,
    run_chat,
)
from app.agent.prompt import SYSTEM_PROMPT, TOOL_SPECS
from app.agent.proposals import ApplyError, apply_proposal, is_snoozed, reject_proposal
from app.agent.tools import AgentContext, parse_vnd_all, slug, weekly_contribution
from app.llm import client as llm_client
from app.llm.client import LLMResponse, MockLLM
from app.main import app
from app.models import (
    WALLET_ID,
    AutonomyLevel,
    AutonomySettings,
    ChatMessage,
    Proposal,
    ProposalStatus,
    UserState,
)
from app.rules.autonomy import RAISE_AFTER, raise_autonomy_proposals
from app.store import get_store

client = TestClient(app)
FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"
TODAY = date(2026, 11, 2)
NOW = datetime(2026, 11, 2, 9, 0, tzinfo=timezone(timedelta(hours=7)))
FOOD_FUND = {"sinhvien": "chi-tieu", "vanphong": "an-uong"}


def fixture_state(persona: str) -> UserState:
    return UserState.model_validate_json((FIXTURES / persona / "state.json").read_text("utf-8"))


def seeded(persona: str = "sinhvien", **update) -> tuple[str, dict]:
    session = str(uuid.uuid4())
    uid = f"{persona}:{session}"
    st = fixture_state(persona).model_copy(update={"user_id": uid, **update})
    get_store().save_state(st)
    return uid, {"X-Demo-Session": session}


def api_state(persona: str, h: dict) -> UserState:
    return UserState.model_validate(client.get(f"/api/users/{persona}/state", headers=h).json())


def total(s: UserState) -> int:
    return s.wallet_balance + sum(f.balance for f in s.funds)


def bal(s: UserState, fid: str) -> int:
    return s.wallet_balance if fid == WALLET_ID else next(f.balance for f in s.funds if f.id == fid)


def tool_use(name: str, args: dict, tid: str = "t1") -> LLMResponse:
    return LLMResponse(text="", tool_calls=[{"toolUseId": tid, "name": name, "input": args}],
                       stop_reason="tool_use")


@pytest.fixture
def mock_llm(monkeypatch):
    """Đặt MockLLM có kịch bản làm client của get_llm()."""
    def install(*queue: LLMResponse) -> MockLLM:
        llm = MockLLM(list(queue))
        monkeypatch.setattr(llm_client, "_client", llm)
        return llm
    yield install
    monkeypatch.setattr(llm_client, "_client", None)


def chat(persona: str, h: dict, text: str) -> ChatMessage:
    r = client.post(f"/api/users/{persona}/chat", headers=h, json={"text": text})
    assert r.status_code == 200, r.text
    return ChatMessage.model_validate(r.json())


# ---------- Tiện ích thuần ----------


def test_parse_vnd_and_slug():
    assert parse_vnd_all("Cơm trưa 55k") == [55_000]
    assert parse_vnd_all("Tháng sau mình đi Đà Lạt 3 triệu") == [3_000_000]
    assert parse_vnd_all("1,5tr với 200 nghìn, 55.000đ") == [1_500_000, 200_000, 55_000]
    assert parse_vnd_all("5 người, ngày 5/11") == []
    # Nói tắt "1tr7" (demo 30/11: Momchi hỏi lại "bao nhiêu" vì không đọc được)
    assert parse_vnd_all("Mình cần tiền gấp 1tr7 để sửa điện thoại") == [1_700_000]
    assert parse_vnd_all("2tr750 và 1k5, 3 củ") == [2_750_000, 1_500, 3_000_000]
    # Ngày không phải tiền
    assert parse_vnd_all("2026-12-03") == []
    assert parse_vnd_all("Quỹ Bonding 200k trước 3/12/2026") == [200_000]
    assert slug("Quỹ Đà Lạt") == "da-lat"


def test_weekly_contribution_rounds_up():
    weekly, weeks = weekly_contribution(3_000_000, 0, TODAY, date(2026, 12, 1))
    assert weeks == 5 and weekly == 600_000
    assert weekly * weeks >= 3_000_000


def test_prompt_rules_and_tools():
    assert {t["toolSpec"]["name"] for t in TOOL_SPECS} == {
        "get_state", "get_analysis", "simulate", "start_rescue", "propose_fund",
        "propose_rule_change", "log_cash_expense", "search_help", "propose_income_share",
        "propose_transfer", "log_income", "add_planned"}
    for phrase in ('Xưng "Momchi"', "Không tư vấn đầu tư", "Không chủ động gợi ý vay",
                   "Chỉ dùng số liệu"):
        assert phrase in SYSTEM_PROMPT


def test_system_prompt_and_tool_specs_have_no_per_turn_data(mock_llm):
    """System prompt + tool specs gửi y hệt cho mọi người dùng / mọi lượt (prompt cache của
    llama.cpp, Bedrock, Gemini dựa vào phần đầu giống nhau): số liệu riêng nằm ở tin nhắn cuối."""
    blob = SYSTEM_PROMPT + json.dumps(TOOL_SPECS, ensure_ascii=False)
    for day in (TODAY.isoformat(), f"{TODAY.day}/{TODAY.month}", "Hôm nay:", "Ví MoMo:"):
        assert day not in blob, day  # ngày / khối số liệu chỉ nằm trong tin nhắn
    for name in ("Bình", "An ", "Chi ", "vanphong", "sinhvien", "freelancer", "acct:"):
        assert name not in SYSTEM_PROMPT, name
    seen = []
    for persona in ("vanphong", "sinhvien"):
        _, h = seeded(persona)
        llm = mock_llm(LLMResponse(text="ok nha"))
        chat(persona, h, "còn tiêu được bao nhiêu?")
        seen.append((llm.calls[0]["system"], json.dumps(llm.calls[0]["tools"])))
        assert "[Số liệu hiện tại" in llm.calls[0]["messages"][-1]["content"][0]["text"]
    assert seen[0] == seen[1] == (SYSTEM_PROMPT, json.dumps(TOOL_SPECS))


def test_situational_rules_live_in_tool_descriptions():
    """Luật chỉ dùng khi gọi một tool nằm trong mô tả tool đó, không trong system prompt."""
    desc = {t["toolSpec"]["name"]: t["toolSpec"]["description"] for t in TOOL_SPECS}
    assert "NGAY" in desc["log_income"] and "SẮP về" in desc["log_income"]
    assert "deadline" in desc["propose_fund"] and "goal" in desc["propose_fund"]
    assert "warning" in desc["propose_transfer"]
    assert "viet-quy-tac" in desc["propose_rule_change"]
    for rtype in ("goal_contribution", "daily_allowance", "sweep_leftover", "bill_reserve"):
        assert rtype in desc["propose_rule_change"]
    assert "search_help" in SYSTEM_PROMPT and "log_income NGAY" not in SYSTEM_PROMPT


def test_history_messages_alternate_and_start_with_user():
    hist = [ChatMessage(role="assistant", text="chào"), ChatMessage(role="user", text="a"),
            ChatMessage(role="user", text="b"), ChatMessage(role="assistant", text="c")]
    msgs = history_messages(hist, "mới", "(note)")
    assert [m["role"] for m in msgs] == ["user", "assistant", "user"]
    assert msgs[0]["content"][0]["text"] == "a\nb"
    assert msgs[-1]["content"][0]["text"].startswith("mới")


# ---------- Hai câu mẫu (MockLLM queue) ----------


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong"])
def test_da_lat_goal_creates_pending_create_fund_only(persona, mock_llm):
    uid, h = seeded(persona)
    before = api_state(persona, h)
    llm = mock_llm(
        tool_use("propose_fund", {
            "name": "Quỹ Đà Lạt", "emoji": "🌲", "type": "goal", "target": 3_000_000,
            "deadline": "2026-12-01", "reason": "Để riêng tiền chuyến đi.",
            "if_not": "Tiền đi chơi dễ lẫn vào tiền ăn."}),
        LLMResponse(text="Momchi soạn Quỹ Đà Lạt rồi nè, bạn duyệt nhé?"),
    )
    msg = chat(persona, h, "Tháng sau mình muốn đi Đà Lạt 3 triệu")
    assert len(llm.calls) == 2
    assert msg.role == "assistant" and "Đà Lạt" in msg.text
    [p] = msg.proposals
    assert p.kind == "create_fund" and p.status == ProposalStatus.PENDING
    assert p.payload["fund"]["type"] == "goal" and p.payload["fund"]["target"] == 3_000_000
    assert p.payload["rules"] == [{"type": "goal_contribution", "fund_id": "da-lat",
                                   "amount": 600_000, "period": "weekly"}]
    assert "600k" in p.reason and p.if_not
    # tool result đã gửi lại LLM ở lượt 2
    result = llm.calls[1]["messages"][-1]["content"][0]["toolResult"]
    assert result["status"] == "success" and result["content"][0]["json"]["weeks"] == 5
    # chưa áp dụng gì
    assert api_state(persona, h) == before
    # duyệt → tạo Quỹ thật (số dư 0) + quy tắc góp, không tạo tiền
    r = client.post(f"/api/users/{persona}/proposals/{p.id}/approve", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "approved"
    after = api_state(persona, h)
    fund = next(f for f in after.funds if f.id == "da-lat")
    assert fund.balance == 0 and fund.target == 3_000_000
    assert any(r.type == "goal_contribution" and r.fund_id == "da-lat" for r in after.rules)
    assert total(after) == total(before)


@pytest.mark.parametrize("persona", ["sinhvien", "vanphong"])
def test_com_trua_logs_cash_into_food_fund(persona, mock_llm):
    uid, h = seeded(persona)
    before = api_state(persona, h)
    mock_llm(
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000,
                                      "category": "an_uong"}),
        LLMResponse(text="Momchi ghi Cơm trưa 55k vào Quỹ Ăn uống rồi nha."),
    )
    msg = chat(persona, h, "Cơm trưa 55k")
    assert msg.proposals == []
    # Tiền mặt nằm ngoài MoMo: chỉ ghi để theo dõi ngân sách, không chuyển tiền trong app.
    after = api_state(persona, h)
    food = FOOD_FUND[persona]
    assert after == before
    [tx] = get_store().list_appended_transactions(uid)
    assert tx.amount == 55_000 and tx.fund_id == food and tx.merchant == "Tiền mặt"
    assert tx.channel == "cash" and tx.category == "an_uong"
    assert client.get(f"/api/users/{persona}/actions-log", headers=h).json() == []


def test_invented_amount_is_rejected_and_sent_back(mock_llm):
    uid, h = seeded()
    before = api_state("sinhvien", h)
    llm = mock_llm(
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 65_000}),
        LLMResponse(text="Bạn chi bao nhiêu nhỉ?"),
    )
    chat("sinhvien", h, "Trưa nay ăn cơm 55k")
    result = llm.calls[1]["messages"][-1]["content"][0]["toolResult"]
    assert result["status"] == "error"
    assert "không có trong tin nhắn hiện tại" in result["content"][0]["json"]["errors"][0]
    assert api_state("sinhvien", h) == before
    assert get_store().list_appended_transactions(uid) == []


def test_loop_stops_after_max_rounds(mock_llm):
    _, h = seeded()
    llm = mock_llm(*[tool_use("get_state", {}, f"t{i}") for i in range(MAX_ROUNDS + 3)])
    msg = chat("sinhvien", h, "Sao quỹ ăn uống tháng này hết nhanh vậy?")
    assert len(llm.calls) == MAX_ROUNDS
    assert msg.text  # vẫn có câu trả lời thân thiện


def test_unknown_tool_and_bad_rule_are_errors(mock_llm):
    _, h = seeded()
    before = api_state("sinhvien", h)
    llm = mock_llm(
        LLMResponse(text="", tool_calls=[
            {"toolUseId": "a", "name": "transfer_money", "input": {}},
            {"toolUseId": "b", "name": "propose_rule_change", "input": {
                "change": "add", "rule": {"type": "goal_contribution", "fund_id": "khong-co",
                                          "amount": 100_000},
                "reason": "x", "if_not": "y"}},
        ]),
        LLMResponse(text="Momchi chưa làm được, bạn nói rõ hơn nhé."),
    )
    msg = chat("sinhvien", h, "Góp thêm cho Quỹ khác")
    results = [c["toolResult"] for c in llm.calls[1]["messages"][-1]["content"]]
    assert [r["status"] for r in results] == ["error", "error"]
    assert "không tồn tại" in json.dumps(results[1], ensure_ascii=False)
    assert msg.proposals == [] and api_state("sinhvien", h) == before


def test_history_saved_and_sent(mock_llm):
    _, h = seeded()
    llm = mock_llm(LLMResponse(text="Chào bạn!"), LLMResponse(text="Momchi đây."))
    chat("sinhvien", h, "Chào Momchi")
    chat("sinhvien", h, "Bạn là ai?")
    hist = [ChatMessage.model_validate(m)
            for m in client.get("/api/users/sinhvien/chat", headers=h).json()]
    assert [(m.role, m.text) for m in hist] == [
        ("user", "Chào Momchi"), ("assistant", "Chào bạn!"),
        ("user", "Bạn là ai?"), ("assistant", "Momchi đây.")]
    sent = llm.calls[1]["messages"]
    assert [m["role"] for m in sent] == ["user", "assistant", "user"]


def test_daily_limit_friendly_message_without_llm(mock_llm, monkeypatch):
    from app.config import get_settings

    uid, h = seeded()
    monkeypatch.setattr(get_settings(), "llm_daily_limit_per_user", 2)
    llm = mock_llm(LLMResponse(text="1"), LLMResponse(text="2"), LLMResponse(text="3"))
    chat("sinhvien", h, "a")
    chat("sinhvien", h, "b")
    msg = chat("sinhvien", h, "c")
    assert len(llm.calls) == 2 and msg.text == LIMIT_TEXT
    # vẫn ghi nhanh tiền mặt được bằng code
    msg = chat("sinhvien", h, "Cơm trưa 55k")
    assert len(llm.calls) == 2 and "55k" in msg.text
    assert len(get_store().list_appended_transactions(uid)) == 1
    # đặt lại demo không reset giới hạn
    client.post("/api/users/sinhvien/reset", headers=h)
    assert chat("sinhvien", h, "d").text == LIMIT_TEXT


def test_offline_fallback_understands_goal_sentence():
    """MockLLM không kịch bản (LLM_PROVIDER=mock) → code hiểu câu mẫu Đà Lạt."""
    _, h = seeded()
    msg = chat("sinhvien", h, "Tháng sau mình đi Đà Lạt 3 triệu")
    [p] = msg.proposals
    assert p.kind == "create_fund" and p.payload["fund"]["name"] == "Quỹ Đà Lạt"
    assert "Cần duyệt" in msg.text


def test_llm_error_falls_back(mock_llm, monkeypatch):
    class Boom(MockLLM):
        def converse(self, *a, **k):
            raise RuntimeError("throttled")

    _, h = seeded()
    mock_llm()  # để fixture trả lại client cũ, không rò Boom sang test sau
    monkeypatch.setattr(llm_client, "_client", Boom())  # không để lọt sang test sau
    msg = chat("sinhvien", h, "Cơm trưa 55k")
    assert "55k" in msg.text
    # Câu không khớp mẫu: báo rõ mất kết nối AI, không giả vờ "chưa hiểu ý"
    msg = chat("sinhvien", h, "Mình nên để dành bao nhiêu mỗi tháng?")
    assert msg.text == AI_DOWN_TEXT


def test_duplicate_pending_and_snooze(mock_llm):
    uid, h = seeded()
    args = {"name": "Quỹ Đà Lạt", "type": "goal", "target": 3_000_000,
            "deadline": "2026-12-01", "reason": "r", "if_not": "n"}
    mock_llm(tool_use("propose_fund", args), LLMResponse(text="ok"),
             tool_use("propose_fund", args), LLMResponse(text="ok"))
    first = chat("sinhvien", h, "Tháng sau đi Đà Lạt 3 triệu").proposals[0]
    again = chat("sinhvien", h, "Tháng sau đi Đà Lạt 3 triệu").proposals[0]
    assert again.id == first.id  # đang chờ duyệt: không tạo bản trùng
    client.post(f"/api/users/sinhvien/proposals/{first.id}/reject", headers=h)
    llm = mock_llm(tool_use("propose_fund", args), LLMResponse(text="ok"),
                   tool_use("propose_fund", {**args, "user_asked_again": True}),
                   LLMResponse(text="ok"))
    assert chat("sinhvien", h, "Tháng sau đi Đà Lạt 3 triệu").proposals == []
    err = llm.calls[1]["messages"][-1]["content"][0]["toolResult"]
    assert err["status"] == "error" and "bỏ qua" in err["content"][0]["json"]["errors"][0]
    assert chat("sinhvien", h, "Mình muốn tạo lại Quỹ Đà Lạt 3 triệu").proposals


def test_start_rescue_only_proposes(mock_llm):
    _, h = seeded()
    before = api_state("sinhvien", h)
    mock_llm(tool_use("start_rescue", {"amount": 1_500_000, "reason": "vỡ màn hình",
                                       "is_need": True}), LLMResponse(text="ok"))
    [p] = chat("sinhvien", h, "Điện thoại vỡ màn, sửa 1,5tr").proposals
    assert p.kind == "rescue" and p.payload["request"]["amount"] == 1_500_000
    assert api_state("sinhvien", h) == before
    client.post(f"/api/users/sinhvien/proposals/{p.id}/approve", headers=h)
    assert api_state("sinhvien", h) == before  # duyệt chỉ mở màn Cần tiền gấp


def test_rule_change_remove_then_approve(mock_llm):
    _, h = seeded()
    st = api_state("sinhvien", h)
    idx = next(i for i, r in enumerate(st.rules) if r.type == "sweep_leftover")
    mock_llm(tool_use("propose_rule_change", {"change": "remove", "rule_index": idx,
                                              "reason": "Bạn muốn giữ tiền ở ví.",
                                              "if_not": "Phần dư vẫn được quét."}),
             LLMResponse(text="ok"))
    [p] = chat("sinhvien", h, "Đừng quét phần dư nữa").proposals
    assert p.kind == "remove_rule" and api_state("sinhvien", h).rules == st.rules
    r = client.post(f"/api/users/sinhvien/proposals/{p.id}/approve", headers=h)
    assert r.status_code == 200
    after = api_state("sinhvien", h)
    assert not any(r.type == "sweep_leftover" for r in after.rules)
    assert total(after) == total(st)


# ---------- Duyệt / bỏ qua ----------


def test_approve_raise_autonomy_changes_level():
    uid, h = seeded()
    for i in range(RAISE_AFTER):
        get_store().save_proposal(uid, Proposal(
            id=f"p-x{i}", kind="transfer", status=ProposalStatus.APPROVED,
            payload={"from_fund": WALLET_ID, "to_fund": "du-phong", "amount": 1_000,
                     "rule_type": "sweep_leftover"}, reason="r"))
    client.get("/api/users/sinhvien/autonomy", headers=h)
    r = client.post("/api/users/sinhvien/proposals/p-raise-sweep_leftover-1/approve", headers=h)
    assert r.status_code == 200
    assert api_state("sinhvien", h).autonomy.level_for("sweep_leftover") == "auto_notify"


def _grabmart(h: dict, amount: int = 60_000) -> dict:
    r = client.post("/api/users/sinhvien/simulate-payment", headers=h, json={
        "merchant": "Grab", "raw_desc": "GrabMart - đơn tạp hóa", "amount": amount})
    return r.json()


def test_routing_confirm_reroutes_and_remembers():
    uid, h = seeded()
    before = api_state("sinhvien", h)
    pay = _grabmart(h)
    assert pay["status"] == "applied" and pay["proposals"][0]["kind"] == "routing_confirm"
    pid = pay["proposals"][0]["id"]
    mid = api_state("sinhvien", h)
    assert bal(mid, "chi-tieu") == bal(before, "chi-tieu") - 60_000
    # vui-choi chỉ có 33k, chưa đủ 60k: 422, không rút ví, không nhớ override
    r = client.post(f"/api/users/sinhvien/proposals/{pid}/approve", headers=h,
                    json={"fund_id": "vui-choi"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Quỹ Vui chơi tự do chỉ còn 33k, chưa đủ 60k — chọn Quỹ khác nha"
    assert api_state("sinhvien", h) == mid
    # bạn tự nạp thêm 27k từ ví vào vui-choi (bảo toàn tiền) rồi chọn lại
    funds = [f.model_copy(update={"balance": f.balance + 27_000}) if f.id == "vui-choi" else f
             for f in mid.funds]
    mid = mid.model_copy(update={"funds": funds, "wallet_balance": mid.wallet_balance - 27_000})
    get_store().save_state(mid)
    r = client.post(f"/api/users/sinhvien/proposals/{pid}/approve", headers=h,
                    json={"fund_id": "vui-choi"})
    assert r.status_code == 200 and r.json()["payload"]["chosen_fund"] == "vui-choi"
    after = api_state("sinhvien", h)
    assert bal(after, "chi-tieu") == bal(before, "chi-tieu")
    assert bal(after, "vui-choi") == 0
    assert after.wallet_balance == mid.wallet_balance
    assert total(after) == total(mid)
    assert any(o.match == "grabmart" and o.fund_id == "vui-choi" for o in after.overrides)
    tx = next(t for t in get_store().list_appended_transactions(uid))
    assert tx.fund_id == "vui-choi"
    # Nhật ký: Đổi Quỹ hoàn tác được; việc trừ cũ bị chặn khi Đổi Quỹ còn hiệu lực
    log = client.get("/api/users/sinhvien/actions-log", headers=h).json()
    change = next(a for a in log if a["action"] == "routing_change")
    old = next(a for a in log if a["action"] == "payment_routing")
    assert old["undo_until"] and old["payload"]["superseded_by"] == change["id"]
    r = client.post(f"/api/users/sinhvien/actions-log/{old['id']}/undo", headers=h)
    assert r.status_code == 409 and "Đổi Quỹ" in r.json()["detail"]
    assert api_state("sinhvien", h) == after
    r = client.post(f"/api/users/sinhvien/actions-log/{change['id']}/undo", headers=h)
    assert r.status_code == 200
    assert api_state("sinhvien", h).model_dump(exclude={"overrides"}) == \
        mid.model_dump(exclude={"overrides"})
    tx = next(t for t in get_store().list_appended_transactions(uid))
    assert tx.fund_id == "chi-tieu"
    # Hoàn tác Đổi Quỹ → lần trừ gốc hoàn tác lại được (undo_until cũ, hết đánh dấu)
    log = client.get("/api/users/sinhvien/actions-log", headers=h).json()
    restored = next(a for a in log if a["id"] == old["id"])
    assert restored["undo_until"] == old["undo_until"]
    assert "superseded_by" not in restored["payload"]
    r = client.post(f"/api/users/sinhvien/actions-log/{old['id']}/undo", headers=h)
    assert r.status_code == 200
    final = api_state("sinhvien", h)
    assert bal(final, "chi-tieu") == bal(before, "chi-tieu")
    assert total(final) == total(mid)


def test_undo_payment_updates_confirm_proposal_then_approve_refills_wallet():
    uid, h = seeded()
    pay = _grabmart(h)
    pid = pay["proposals"][0]["id"]
    assert pid == f"p-{pay['transaction']['id']}-confirm"
    aid = pay["action"]["id"]
    assert client.post(f"/api/users/sinhvien/actions-log/{aid}/undo", headers=h).status_code == 200
    p = next(p for p in client.get("/api/users/sinhvien/proposals", headers=h).json()
             if p["id"] == pid)
    assert p["payload"]["charged_fund"] is None and "tạm trừ" not in p["if_not"]
    mid = api_state("sinhvien", h)
    r = client.post(f"/api/users/sinhvien/proposals/{pid}/approve", headers=h,
                    json={"fund_id": "chi-tieu", "remember": False})
    assert r.status_code == 200
    after = api_state("sinhvien", h)
    assert bal(after, "chi-tieu") == bal(mid, "chi-tieu") - 60_000
    assert after.wallet_balance == mid.wallet_balance + 60_000
    assert after.overrides == mid.overrides  # không nhớ
    tx = get_store().list_appended_transactions(uid)[0]
    assert tx.fund_id == "chi-tieu"


def test_approve_payment_transfer_and_insufficient_409():
    autonomy = AutonomySettings(per_action={"payment_routing": AutonomyLevel.ASK_FIRST})
    uid, h = seeded(autonomy=autonomy)
    pay = client.post("/api/users/sinhvien/simulate-payment", headers=h, json={
        "merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn", "amount": 50_000}).json()
    assert pay["status"] == "pending"
    [p] = pay["proposals"]
    mid = api_state("sinhvien", h)
    r = client.post(f"/api/users/sinhvien/proposals/{p['id']}/approve", headers=h)
    assert r.status_code == 200
    after = api_state("sinhvien", h)
    assert bal(after, "chi-tieu") == bal(mid, "chi-tieu") - 50_000
    assert after.wallet_balance == mid.wallet_balance + 50_000
    assert get_store().list_appended_transactions(uid)[0].fund_id == "chi-tieu"
    log = client.get("/api/users/sinhvien/actions-log", headers=h).json()
    assert log[0]["action"] == "payment_routing" and log[0]["payload"]["fund_id"] == "chi-tieu"
    # Quỹ không đủ → 409, không đổi gì
    get_store().save_proposal(uid, Proposal(
        id="p-big", kind="transfer", reason="r",
        payload={"from_fund": "vui-choi", "to_fund": WALLET_ID, "amount": 1_000_000}))
    r = client.post("/api/users/sinhvien/proposals/p-big/approve", headers=h)
    assert r.status_code == 409 and "chưa đủ" in r.json()["detail"]
    assert api_state("sinhvien", h) == after


def test_transfer_without_source_needs_choice():
    uid, h = seeded()
    get_store().save_proposal(uid, Proposal(
        id="p-bill-short", kind="transfer", reason="Quỹ Nhà còn thiếu",
        payload={"from_fund": None, "to_fund": "nha", "amount": 100_000,
                 "rule_type": "bill_reserve"}))
    base = "/api/users/sinhvien/proposals/p-bill-short/approve"
    assert client.post(base, headers=h).status_code == 422
    assert client.post(base, headers=h, json={"fund_id": "du-phong"}).status_code == 422
    before = api_state("sinhvien", h)
    assert client.post(base, headers=h, json={"fund_id": "chi-tieu"}).status_code == 200
    after = api_state("sinhvien", h)
    assert bal(after, "nha") == bal(before, "nha") + 100_000
    assert total(after) == total(before)


def test_reject_records_decided_on_and_snooze_counts_from_it():
    uid, h = seeded()
    client.post("/api/users/sinhvien/clock", headers=h, json={"date": "2026-11-10"})
    get_store().save_proposal(uid, Proposal(id="p-r", kind="restock_reminder", payload={},
                                            reason="r"))
    r = client.post("/api/users/sinhvien/proposals/p-r/reject", headers=h).json()
    assert r["status"] == "rejected" and r["decided_on"] == "2026-11-10"
    assert client.get("/api/users/sinhvien/proposals?status=pending",
                      headers=h).json() == [p for p in client.get(
                          "/api/users/sinhvien/proposals", headers=h).json()
                          if p["status"] == "pending"]

    # raise_autonomy: tạo 1/11, bỏ qua 5/11 → snooze 7 ngày tính từ 5/11 (tới 12/11)
    s = AutonomySettings()
    ten = [Proposal(id=f"t{i}", kind="transfer", status=ProposalStatus.APPROVED, reason="r",
                    payload={"rule_type": "sweep_leftover"}) for i in range(RAISE_AFTER)]
    [asked] = raise_autonomy_proposals(s, ten, date(2026, 11, 1))
    rejected = reject_proposal(asked, date(2026, 11, 5))
    more = [p.model_copy(update={"id": f"m{p.id}"}) for p in ten]
    assert raise_autonomy_proposals(s, [*ten, rejected, *more], date(2026, 11, 9)) == []
    assert raise_autonomy_proposals(s, [*ten, rejected, *more], date(2026, 11, 12))
    assert is_snoozed([rejected.model_copy(update={"payload": {"key": "k"}})], "k",
                      date(2026, 11, 11), 7) == date(2026, 11, 12)


def test_apply_proposal_never_creates_money_and_rejects_non_pending():
    st = fixture_state("sinhvien")
    p = Proposal(id="p-x", kind="create_fund", reason="r", payload={
        "fund": {"id": "tai-nghe", "name": "Quỹ Tai nghe", "type": "goal", "balance": 999_999}})
    res = apply_proposal(st, p, NOW)
    assert next(f for f in res.state.funds if f.id == "tai-nghe").balance == 0
    assert total(res.state) == total(st)
    with pytest.raises(ApplyError) as e:
        apply_proposal(st, res.proposal, NOW)
    assert e.value.status == 409
    dup = Proposal(id="p-y", kind="create_fund", reason="r", payload={
        "fund": {"id": "chi-tieu-2", "name": "X", "type": "spending", "categories": ["an_uong"]}})
    with pytest.raises(ApplyError):  # danh mục trùng Quỹ khác → validator chặn
        apply_proposal(st, dup, NOW)


def test_run_chat_without_llm_uses_code():
    created = []
    st = fixture_state("sinhvien")
    ctx = AgentContext(state=st, proposals=[], now=NOW, user_text="Cơm trưa 55k",
                       save_proposal=created.append, route=lambda tx: None,
                       simulate=lambda: None, analysis=lambda: None)
    res = run_chat(ctx, "Sao quỹ hết nhanh vậy?", [], None, 10)
    assert res.llm_calls == 0 and "Momchi" in res.message.text and created == []


# ---------- Sửa lỗi review ----------


def _llm_day() -> date:
    from app.api.routes import VN_TZ

    return datetime.now(VN_TZ).date()


def _limit(monkeypatch, n: int) -> None:
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "llm_daily_limit_per_user", n)


def test_repay_first_clamped_to_owed_and_undo_restores():
    from app.models import InternalAdvance

    adv = InternalAdvance(id="adv1", from_fund="nha", amount=800_000, repaid=600_000,
                          repay_by=date(2026, 12, 19))
    uid, h = seeded(advances=[adv], wallet_balance=600_000)
    for pid in ("p-in1-0-repay-adv1", "p-in2-0-repay-adv1"):
        get_store().save_proposal(uid, Proposal(
            id=pid, kind="transfer", reason="r",
            payload={"from_fund": WALLET_ID, "to_fund": "nha", "amount": 500_000,
                     "rule_type": "repay_first"}))
    before = api_state("sinhvien", h)
    r = client.post("/api/users/sinhvien/proposals/p-in1-0-repay-adv1/approve", headers=h)
    assert r.status_code == 200
    after = api_state("sinhvien", h)
    assert bal(after, "nha") == bal(before, "nha") + 200_000  # chỉ phần còn nợ
    assert after.wallet_balance == before.wallet_balance - 200_000
    assert after.advances[0].repaid == 800_000 and total(after) == total(before)
    [act] = [a for a in client.get("/api/users/sinhvien/actions-log", headers=h).json()
             if a["id"] == "a-in1-0-repay-adv1"]
    assert act["payload"]["amount"] == 200_000
    # đã hoàn đủ → Lời dặn thứ hai 409, không đổi gì
    r = client.post("/api/users/sinhvien/proposals/p-in2-0-repay-adv1/approve", headers=h)
    assert r.status_code == 409 and "hoàn đủ" in r.json()["detail"]
    assert api_state("sinhvien", h) == after
    # hoàn tác trừ đúng số đã kẹp
    assert client.post(f"/api/users/sinhvien/actions-log/{act['id']}/undo",
                       headers=h).status_code == 200
    undone = api_state("sinhvien", h)
    assert undone.advances[0].repaid == 600_000
    assert bal(undone, "nha") == bal(before, "nha") and total(undone) == total(before)


def test_approve_failed_payment_completes_it_once():
    autonomy = AutonomySettings(per_action={"payment_routing": AutonomyLevel.ASK_FIRST})
    uid, h = seeded(autonomy=autonomy, wallet_balance=10_000)
    before = api_state("sinhvien", h)
    pay = client.post("/api/users/sinhvien/simulate-payment", headers=h, json={
        "merchant": "Grab", "raw_desc": "GrabFood - đơn đồ ăn", "amount": 50_000}).json()
    assert pay["status"] == "failed" and pay["transaction"] is None
    [p] = pay["proposals"]
    assert p["kind"] == "transfer" and p["payload"]["payment"]["amount"] == 50_000
    assert get_store().list_appended_transactions(uid) == []
    r = client.post(f"/api/users/sinhvien/proposals/{p['id']}/approve", headers=h)
    assert r.status_code == 200, r.text
    after = api_state("sinhvien", h)
    assert bal(after, "chi-tieu") == bal(before, "chi-tieu") - 50_000
    assert after.wallet_balance == before.wallet_balance >= 0
    assert total(after) == total(before) - 50_000
    [tx] = get_store().list_appended_transactions(uid)
    assert tx.amount == 50_000 and tx.fund_id == "chi-tieu"
    log = client.get("/api/users/sinhvien/actions-log", headers=h).json()
    routed = [a for a in log if a["action"] == "payment_routing"]
    assert len(routed) == 1 and routed[0]["payload"]["tx_id"] == tx.id
    # không có Lời dặn chuyển tiền thứ hai cho cùng giao dịch
    pending = client.get("/api/users/sinhvien/proposals?status=pending", headers=h).json()
    assert not [q for q in pending if q["payload"].get("tx_id") == tx.id]
    # Lời dặn cũ (không có payload.payment) cho giao dịch chưa ghi → 409, không ghi khoản ma
    get_store().save_proposal(uid, Proposal(
        id="p-ghost-transfer", kind="transfer", reason="r",
        payload={"from_fund": "chi-tieu", "to_fund": WALLET_ID, "amount": 20_000,
                 "tx_id": "ghost"}))
    r = client.post("/api/users/sinhvien/proposals/p-ghost-transfer/approve", headers=h)
    assert r.status_code == 409
    assert api_state("sinhvien", h) == after
    assert len(client.get("/api/users/sinhvien/actions-log", headers=h).json()) == len(log)


def test_cash_amount_only_from_current_message(mock_llm):
    uid, h = seeded()
    mock_llm(
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000}),
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000}, "t2"),
        LLMResponse(text="Ghi rồi."),
    )
    chat("sinhvien", h, "Cơm trưa 55k")
    assert len(get_store().list_appended_transactions(uid)) == 1  # cùng lượt: chỉ ghi 1 lần
    llm = mock_llm(
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000}),
        LLMResponse(text="Bạn chi khoản nào nhỉ?"),
    )
    chat("sinhvien", h, "ok")
    err = llm.calls[1]["messages"][-1]["content"][0]["toolResult"]
    assert err["status"] == "error"
    assert len(get_store().list_appended_transactions(uid)) == 1
    # số xuất hiện 2 lần trong tin → ghi được 2 lần
    mock_llm(
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 30_000}),
        tool_use("log_cash_expense", {"description": "Cơm tối", "amount": 30_000}, "t2"),
        LLMResponse(text="Ghi rồi."),
    )
    chat("sinhvien", h, "Cơm trưa 30k, cơm tối 30k")
    assert len(get_store().list_appended_transactions(uid)) == 3
    # start_rescue cũng chỉ lấy số trong tin hiện tại
    llm = mock_llm(tool_use("start_rescue", {"amount": 55_000, "reason": "x"}),
                   LLMResponse(text="?"))
    assert chat("sinhvien", h, "giúp mình với").proposals == []
    # propose_fund vẫn dùng được số trong lịch sử gần đây
    mock_llm(LLMResponse(text="Đi khi nào nhỉ?"),
             tool_use("propose_fund", {"name": "Quỹ Đà Lạt", "type": "goal",
                                       "target": 3_000_000, "reason": "r", "if_not": "n"}),
             LLMResponse(text="ok"))
    chat("sinhvien", h, "Mình muốn đi Đà Lạt 3 triệu")
    assert chat("sinhvien", h, "Tháng sau nha").proposals


@pytest.mark.parametrize("text", ["Nhận lương 5tr", "Hoàn tiền 50k", "Mẹ chuyển vào 500k",
                                  "Được cho 200k", "Thưởng tết 1tr", "Linh tinh 40k"])
def test_offline_quick_reply_ignores_income_and_unclear(text):
    """Tiền vào không bao giờ bị ghi thành khoản chi. Câu "vừa nhận" rõ ràng thì chỉ được soạn
    Lời dặn record_income (chờ duyệt, tests/test_chat_income.py)."""
    uid, h = seeded()
    before = api_state("sinhvien", h)
    msg = chat("sinhvien", h, text)
    if msg.proposals:
        assert [p.kind for p in msg.proposals] == ["record_income"]
    else:
        assert "ghi" not in msg.text.lower() or "chưa hiểu" in msg.text
    assert get_store().list_appended_transactions(uid) == []
    assert api_state("sinhvien", h) == before


def test_offline_quick_reply_cash_never_fails_or_rescues():
    uid, h = seeded()
    before = api_state("sinhvien", h)
    msg = chat("sinhvien", h, "Cơm trưa 900k")  # lớn hơn Quỹ 462k + ví 100k: vẫn chỉ ghi
    assert msg.text.startswith("Momchi ghi Cơm trưa 900k") and "Cần tiền gấp" not in msg.text
    assert msg.proposals == []
    [tx] = get_store().list_appended_transactions(uid)
    assert tx.amount == 900_000 and tx.channel == "cash" and tx.fund_id == "chi-tieu"
    assert api_state("sinhvien", h) == before
    assert [p for p in get_store().list_proposals(uid)] == []
    # Mô phỏng / tick không trừ khoản tiền mặt vào Quỹ
    sim = client.post("/api/users/sinhvien/simulate", headers=h)
    assert sim.status_code == 200
    sim = sim.json()
    assert sim["plan_end_balance"] == sim["baseline_end_balance"]


def test_time_budget_stops_loop_and_counts_each_call(mock_llm, monkeypatch):
    from app.agent import loop

    uid, h = seeded()
    ticks = iter([0.0, 0.0, 13.0])  # vòng 2: còn 7s < ROUND_RESERVE_S
    monkeypatch.setattr(loop, "_clock", lambda: next(ticks))
    llm = mock_llm(tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000}),
                   LLMResponse(text="không tới đây"))
    msg = chat("sinhvien", h, "Trưa nay ăn cơm 55k")
    assert len(llm.calls) == 1 and "ghi nhận" in msg.text
    assert get_store().llm_calls(uid, _llm_day()) == 1


def test_llm_calls_recorded_after_each_call_even_on_error(mock_llm):
    seen = []
    st = fixture_state("sinhvien")

    class Boom(MockLLM):
        def converse(self, *a, **k):
            raise RuntimeError("timeout")

    ctx = AgentContext(state=st, proposals=[], now=NOW, user_text="x", save_proposal=[].append,
                       route=lambda tx: None, simulate=lambda: None, analysis=lambda: None)
    res = run_chat(ctx, "chào", [], Boom(), 10, on_llm_calls=seen.append)
    assert seen == [1] and res.llm_calls == 1
    seen.clear()
    llm = MockLLM([tool_use("get_state", {}), tool_use("get_state", {}, "t2"),
                   LLMResponse(text="xong")])
    ctx.created.clear()
    res = run_chat(ctx, "chào", [], llm, 10, on_llm_calls=seen.append)
    assert seen == [1, 1, 1] and res.llm_calls == 3 and res.message.text == "xong"


@pytest.mark.parametrize("tool,args,start", [
    ("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000}, "Momchi ghi nhận"),
    ("propose_fund", {"name": "Quỹ Đà Lạt", "type": "goal", "target": 55_000, "reason": "r",
                      "if_not": "n"}, "Momchi soạn 1 việc cần bạn duyệt"),
])
def test_limit_mid_loop_keeps_summary(mock_llm, monkeypatch, tool, args, start):
    _, h = seeded()
    _limit(monkeypatch, 1)
    llm = mock_llm(tool_use(tool, args), LLMResponse(text="không tới đây"))
    msg = chat("sinhvien", h, "Cơm trưa 55k nhé")
    assert len(llm.calls) == 1
    assert msg.text.startswith(start) and msg.text.endswith(LIMIT_TEXT)


def test_cash_classification_respects_daily_limit(mock_llm, monkeypatch):
    from app.rules.routing_llm import clear_cache

    clear_cache()
    uid, h = seeded()
    _limit(monkeypatch, 1)
    llm = mock_llm(tool_use("log_cash_expense", {"description": "Đồ linh tinh", "amount": 40_000}),
                   LLMResponse(text="không tới đây"))
    chat("sinhvien", h, "Đồ linh tinh 40k")
    assert len(llm.calls) == 1  # hết lượt: không gọi LLM phân loại, dùng từ khóa
    assert len(get_store().list_appended_transactions(uid)) == 1
    assert get_store().llm_calls(uid, _llm_day()) == 1

    clear_cache()
    uid, h = seeded()
    _limit(monkeypatch, 10)
    llm = mock_llm(tool_use("log_cash_expense", {"description": "Đồ linh tinh", "amount": 40_000}),
                   LLMResponse(text="?"), LLMResponse(text="?"), LLMResponse(text="?"),
                   LLMResponse(text="Ghi rồi."))
    chat("sinhvien", h, "Đồ linh tinh 40k")
    assert len(llm.calls) > 2  # có gọi LLM phân loại
    assert get_store().llm_calls(uid, _llm_day()) == len(llm.calls)  # mọi lần gọi đều được đếm
    clear_cache()


def test_dynamo_llm_counter_is_atomic(monkeypatch):
    import boto3
    from moto import mock_aws

    from app.store.dynamo import DynamoStore

    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName="momchi-llm", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                  {"AttributeName": "sk", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}],
        )
        a, b = DynamoStore("momchi-llm"), DynamoStore("momchi-llm")  # 2 Lambda song song
        a.add_llm_calls("sinhvien:s", TODAY, 2)
        b.add_llm_calls("sinhvien:s", TODAY, 3)
        a.add_llm_calls("sinhvien:s", TODAY, 0)
        assert a.llm_calls("sinhvien:s", TODAY) == 5 == b.llm_calls("sinhvien:s", TODAY)
        item = a.table.get_item(Key={"pk": "user#sinhvien:s",
                                     "sk": f"usage#{TODAY.isoformat()}"})["Item"]
        assert int(item["calls"]) == 5 and int(item["ttl"]) > 0 and "data" not in item
        assert a.llm_calls("sinhvien:s", TODAY + timedelta(days=1)) == 0


# ---------- Model nói "đã làm" mà không gọi tool (eval Nova Lite 27/11) ----------


def test_claim_without_tool_gets_one_nudge_then_tool_runs(mock_llm):
    from app.agent.loop import CLAIM_NUDGE

    uid, h = seeded()
    llm = mock_llm(
        LLMResponse(text="Đã ghi nhận khoản chi 55k cho cơm trưa rồi nha."),
        tool_use("log_cash_expense", {"description": "Cơm trưa", "amount": 55_000,
                                      "category": "an_uong"}),
        LLMResponse(text="Momchi ghi Cơm trưa 55k rồi nha."),
    )
    msg = chat("sinhvien", h, "Trưa nay ăn cơm 55k")
    assert llm.calls[1]["messages"][-1]["content"][0]["text"] == CLAIM_NUDGE
    assert msg.text == "Momchi ghi Cơm trưa 55k rồi nha."
    [tx] = get_store().list_appended_transactions(uid)
    assert tx.amount == 55_000


def test_repeated_false_claim_is_never_shown(mock_llm):
    uid, h = seeded()
    llm = mock_llm(LLMResponse(text="Đã ghi nhận rồi nha."),
                   LLMResponse(text="Momchi đã ghi lại cho bạn."))
    msg = chat("sinhvien", h, "Sao quỹ ăn uống tháng này hết nhanh vậy?")
    assert len(llm.calls) == 2  # chỉ nhắc một lần
    assert "đã ghi" not in msg.text.lower() and "ghi nhận rồi" not in msg.text.lower()
    assert get_store().list_appended_transactions(uid) == []
    assert msg.text == CLAIM_FAIL_TEXT  # nói thật là chưa làm được, không "chưa hiểu"


def test_unclear_spend_asks_by_code_then_followup_uses_previous_amount(mock_llm):
    """Demo 30/11: "Đi đám cưới 500k" bị tạo Quỹ; "Đi bonding 200k" → hỏi hạn → trả lời ngày thì
    mất ý. Giờ code hỏi "đã chi hay sắp chi", và câu trả lời dùng được số tiền ở tin trước."""
    uid, h = seeded()
    llm = mock_llm()
    ask = chat("sinhvien", h, "Đi đám cưới 500k")
    assert "đã chi rồi, hay sắp tới" in ask.text and ask.proposals == []
    assert llm.calls == []  # code hỏi, không gọi AI
    mock_llm(tool_use("log_cash_expense", {"description": "Đi đám cưới", "amount": 500_000}),
             LLMResponse(text="Momchi ghi 500k đi đám cưới rồi nha."))
    chat("sinhvien", h, "Đã chi rồi")
    [tx] = get_store().list_appended_transactions(uid)
    assert tx.amount == 500_000


def test_previous_amount_only_after_a_question(mock_llm):
    uid, h = seeded()
    mock_llm(tool_use("log_cash_expense", {"description": "Cơm", "amount": 55_000}),
             LLMResponse(text="Momchi ghi Cơm 55k rồi nha."))
    chat("sinhvien", h, "Cơm trưa 55k")
    # Momchi không hỏi gì: tin sau không được ghi lại 55k lần nữa
    mock_llm(tool_use("log_cash_expense", {"description": "Cơm", "amount": 55_000}),
             LLMResponse(text="ok"))
    chat("sinhvien", h, "ừ")
    assert len(get_store().list_appended_transactions(uid)) == 1


def test_claims_action_only_flags_momchi_claims():
    from app.agent.loop import claims_action

    assert claims_action("Đã ghi nhận khoản chi 55k rồi.")
    assert claims_action("Momchi đã soạn Lời dặn, bạn duyệt nhé.")
    assert claims_action("Ok bạn. Đã chuyển 2tr sang Quỹ Nhà.")
    assert not claims_action("Tháng trước bạn đã chuyển 2tr vào Quỹ Nhà.")
    assert not claims_action("Momchi soạn Lời dặn tạo Quỹ Đà Lạt, bạn duyệt nhé?")


# ---------- Mời duyệt Lời dặn chưa được tạo (deploy 1/12: chưa duyệt kế hoạch) ----------


def test_claims_proposal_flags_invites_to_approve():
    from app.agent.loop import claims_proposal

    assert claims_proposal("Momchi soạn Quỹ để dành \"Quỹ Bonding\" 200k, bạn duyệt nhé.")
    assert claims_proposal("Momchi đã soạn Lời dặn mở 'Cần tiền gấp' 1tr7. Bạn hãy duyệt nhé.")
    assert claims_proposal("Lời dặn ở dưới, bạn duyệt giúp Momchi nha.")
    assert not claims_proposal("Momchi soạn sẵn tin nhắn cho gia đình, bạn tự gửi nha.")
    assert not claims_proposal("Momchi có thể soạn Quỹ Đà Lạt nếu bạn muốn.")
    assert not claims_proposal("Quỹ Ăn uống còn 300k, đủ tới ngày lương.")


def test_invite_to_approve_without_plan_says_approve_plan_first(mock_llm):
    from app.agent.loop import NO_PLAN_TEXT, PROPOSAL_NUDGE

    uid, h = seeded(plan_approved=False, funds=[], rules=[])
    claim = "Momchi soạn Lời dặn mở 'Cần tiền gấp' cho bạn, bạn duyệt nhé."
    llm = mock_llm(LLMResponse(text=claim), LLMResponse(text=claim))
    msg = chat("sinhvien", h, "Sao tiền mình hết nhanh vậy?")
    assert len(llm.calls) == 2  # nhắc một lần
    assert llm.calls[1]["messages"][-1]["content"][0]["text"] == PROPOSAL_NUDGE
    assert msg.proposals == [] and msg.text == NO_PLAN_TEXT
    assert get_store().list_proposals(uid) == []


def test_invite_to_approve_after_failed_tool_is_not_shown(mock_llm):
    """Tool lỗi (không tạo gì) rồi model vẫn mời duyệt: nhắc, model nói thật thì giữ câu đó."""
    from app.agent.loop import PROPOSAL_NUDGE

    uid, h = seeded()
    honest = "Momchi chưa tạo được Quỹ này vì thiếu số tiền. Bạn muốn để dành bao nhiêu?"
    llm = mock_llm(tool_use("propose_fund", {"name": "Sinh nhật mẹ", "type": "sai"}),
                   LLMResponse(text="Momchi soạn Quỹ Sinh nhật mẹ rồi, bạn duyệt nha."),
                   LLMResponse(text=honest))
    msg = chat("sinhvien", h, "Mình muốn để dành cho sinh nhật mẹ")
    assert llm.calls[2]["messages"][-1]["content"][0]["text"] == PROPOSAL_NUDGE
    assert msg.proposals == [] and msg.text == honest


def test_invite_to_approve_kept_when_proposal_exists(mock_llm):
    uid, h = seeded()
    mock_llm(tool_use("propose_fund", {"name": "Đà Lạt", "type": "goal", "target": 3_000_000,
                                       "reason": "Đi Đà Lạt", "if_not": "Dễ thiếu tiền"}),
             LLMResponse(text="Momchi soạn Quỹ Đà Lạt rồi nè, bạn duyệt nhé."))
    msg = chat("sinhvien", h, "Tháng sau mình muốn đi Đà Lạt 3 triệu")
    assert [p.kind for p in msg.proposals] == ["create_fund"]
    assert "bạn duyệt" in msg.text
