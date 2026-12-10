"""Chốt chặn chuyển tiền (rules/transfer_guard.py + /transfer-check + simulate-payment fund_id).
Chấm dấu hiệu từ lịch sử + kế hoạch của chính user; không đổi state; chỉ cảnh báo, không chặn."""

from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from app.models import Direction, PaymentChannel, Transaction
from app.rules.transfer_guard import CHECKLIST, DEFAULT_UNUSUAL, check_transfer
from tests.test_chat_agent import api_state, fixture_state, seeded, total

client = TestClient(app)


def tx(merchant: str, amount: int, channel=PaymentChannel.TRANSFER, day: int = 1,
       direction=Direction.OUT) -> Transaction:
    return Transaction(id=f"t-{merchant}-{amount}-{day}", date=date(2026, 10, day), amount=amount,
                       direction=direction, merchant=merchant, raw_desc="", channel=channel)


def kinds(check) -> list[str]:
    return [s.kind for s in check.signals]


def test_new_recipient_and_big_amount_is_caution_with_checklist():
    st = fixture_state("vanphong")
    history = [tx("Chủ nhà anh Tuấn", 4_500_000, day=d) for d in (1, 2, 3)]
    c = check_transfer(st, history, "Nguyễn Văn Hùng", 1_500_000)
    assert kinds(c) == ["new_recipient", "unusual_amount"]
    assert c.level == "caution" and c.checklist == CHECKLIST


def test_one_signal_is_ok_and_no_checklist():
    st = fixture_state("vanphong")
    small = check_transfer(st, [], "Người lạ", 200_000)  # người mới nhưng số nhỏ
    assert kinds(small) == ["new_recipient"] and small.level == "ok" and small.checklist == []
    known = check_transfer(st, [tx("Mẹ", 2_000_000, day=d) for d in (1, 2, 3)], " mẹ ", 2_500_000)
    assert known.level == "ok" and "new_recipient" not in kinds(known)  # so tên không phân biệt hoa


def test_unusual_compares_with_one_off_transfers_only():
    st = fixture_state("vanphong")
    history = [tx("Bạn A", 800_000), *[tx("Chủ nhà", 4_500_000, day=d) for d in (1, 2, 3)]]
    assert "unusual_amount" in kinds(check_transfer(st, history, "B", 900_000))
    assert "unusual_amount" not in kinds(check_transfer(st, history, "B", 800_000))
    assert "unusual_amount" not in kinds(check_transfer(st, [], "B", DEFAULT_UNUSUAL))


def test_future_and_income_transactions_are_ignored():
    st = fixture_state("vanphong")  # hôm nay 2/11/2026
    later = Transaction(id="f", date=date(2026, 12, 1), amount=10_000, direction=Direction.OUT,
                        merchant="Hùng", raw_desc="", channel=PaymentChannel.TRANSFER)
    income = tx("Hùng", 5_000_000, direction=Direction.IN)
    assert "new_recipient" in kinds(check_transfer(st, [later, income], "Hùng", 100_000))


def test_bills_fund_adds_protected_and_plan_short():
    st = fixture_state("vanphong")  # Quỹ Nhà 1,836tr; tiền nhà 4,5tr + gửi mẹ 2tr ngày 6
    c = check_transfer(st, [], "Nguyễn Văn Hùng", 1_500_000, "nha")
    assert kinds(c) == ["new_recipient", "unusual_amount", "protected_fund", "plan_short"]
    short = c.signals[-1].text
    assert short == ("Chuyển xong, Quỹ Nhà & Hóa đơn chỉ còn 336k, trong khi hóa đơn sắp tới "
                     "cần 6,5tr (gần nhất: Tiền nhà 6/11).")


def test_spending_fund_has_no_protected_signal():
    st = fixture_state("vanphong")
    assert "protected_fund" not in kinds(check_transfer(st, [], "X", 100_000, "an-uong"))


def test_api_transfer_check_never_changes_state():
    uid, h = seeded("vanphong")
    before = api_state("vanphong", h)
    r = client.post("/api/users/vanphong/transfer-check", headers=h,
                    json={"recipient": "Nguyễn Văn Hùng", "amount": 1_500_000, "fund_id": "nha"})
    assert r.status_code == 200 and r.json()["level"] == "caution"
    after = api_state("vanphong", h)
    assert after.funds == before.funds and after.wallet_balance == before.wallet_balance
    bad = client.post("/api/users/vanphong/transfer-check", headers=h,
                      json={"recipient": "X", "amount": 1, "fund_id": "khong-co"})
    assert bad.status_code == 422


def test_confirmed_transfer_pays_from_chosen_fund_and_conserves_money():
    uid, h = seeded("vanphong")
    before = api_state("vanphong", h)
    nha = next(f.balance for f in before.funds if f.id == "nha")
    r = client.post("/api/users/vanphong/simulate-payment", headers=h, json={
        "merchant": "Nguyễn Văn Hùng", "raw_desc": "Chuyển tiền", "amount": 1_500_000,
        "channel": "confirm", "fund_id": "nha"})
    assert r.status_code == 200 and r.json()["status"] == "applied"
    after = api_state("vanphong", h)
    assert next(f.balance for f in after.funds if f.id == "nha") == nha - 1_500_000
    assert total(after) == total(before) - 1_500_000  # bảo toàn tiền: chỉ đúng khoản đã chuyển
    bad = client.post("/api/users/vanphong/simulate-payment", headers=h, json={
        "merchant": "X", "amount": 1_000, "channel": "confirm", "fund_id": "khong-co"})
    assert bad.status_code == 422 and total(api_state("vanphong", h)) == total(after)


def test_short_text_when_fund_emptied_and_odd_amounts():
    st = fixture_state("vanphong")
    c = check_transfer(st, [], "H", 2_000_000, "nha")  # lớn hơn số dư Quỹ Nhà
    assert "hết sạch tiền" in c.signals[-1].text and "0k" not in c.signals[-1].text
    odd = check_transfer(st, [], "H", 1_234_567)
    assert odd.signals[-1].text.startswith("1,23tr ")


# --- Người nhận bị báo cáo / người quen: thiếu tiền thì có gom từ Quỹ khác không ---

def test_reported_recipient_alone_is_caution_and_not_trusted():
    st = fixture_state("vanphong")
    history = [tx("Trần Minh Phát", 50_000, day=d) for d in (1, 2)]  # từng chuyển vẫn không tin
    c = check_transfer(st, history, " trần  Minh Phát ", 20_000)
    assert kinds(c) == ["reported"] and c.level == "caution" and c.checklist == CHECKLIST
    assert c.trusted is False and "báo cáo" in c.signals[0].text


def test_trusted_only_for_known_unreported_recipient():
    st = fixture_state("vanphong")
    history = [tx("Mẹ", 2_000_000, day=d) for d in (1, 2, 3)]
    assert check_transfer(st, history, "mẹ", 5_000_000).trusted is True
    assert check_transfer(st, history, "Nguyễn Văn Hùng", 100_000).trusted is False


def _short_transfer(h: dict, recipient: str, amount: int) -> dict:
    r = client.post("/api/users/vanphong/simulate-payment", headers=h, json={
        "merchant": recipient, "raw_desc": "Chuyển tiền", "amount": amount,
        "channel": "confirm", "fund_id": "an-uong"})
    assert r.status_code == 200, r.text
    return r.json()


def test_short_transfer_to_person_gathers_and_sends_conserving_money():
    uid, h = seeded("vanphong")
    before = api_state("vanphong", h)
    res = _short_transfer(h, "Mẹ", 1_200_000)  # Quỹ Ăn uống + ví không đủ
    assert res["status"] == "failed" and res["rescue"]["reason"].startswith("Chuyển cho Mẹ")
    assert total(api_state("vanphong", h)) == total(before)  # chưa đồng nào đi
    plan = client.post("/api/users/vanphong/rescue", headers=h, json=res["rescue"]).json()
    assert plan["payment"]["merchant"] == "Mẹ" and plan["shortfall"] == 0
    mid = api_state("vanphong", h)
    r = client.post("/api/users/vanphong/rescue/confirm", headers=h,
                    json={"plan": plan, "adjustments": {}})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["transaction"]["merchant"] == "Mẹ" and body["transaction"]["amount"] == 1_200_000
    assert "chuyển 1,2tr cho Mẹ" in body["message"]
    assert total(api_state("vanphong", h)) == total(mid) - 1_200_000  # bảo toàn tiền


def test_route_preview_names_the_fund_without_changing_state():
    """Màn xác nhận thanh toán hiện sẵn Quỹ sẽ bị trừ: cùng route_payment, không đổi tiền."""
    uid, h = seeded("vanphong")
    before = api_state("vanphong", h)
    food = next(f.id for f in before.funds if "an_uong" in f.categories)
    r = client.post("/api/users/vanphong/route-preview", headers=h, json={
        "merchant": "Phở Thìn", "raw_desc": "Quét QR - Phở Thìn (Quán ăn)", "amount": 60_000,
        "channel": "confirm"})
    assert r.status_code == 200 and r.json()["fund_id"] == food
    unknown = client.post("/api/users/vanphong/route-preview", headers=h, json={
        "merchant": "Petrolimex", "raw_desc": "Quét QR - Petrolimex (Xăng dầu)", "amount": 80_000,
        "channel": "confirm"})
    assert unknown.status_code == 200 and unknown.json()["fund_id"] is None
    after = api_state("vanphong", h)
    assert after.funds == before.funds and after.wallet_balance == before.wallet_balance
