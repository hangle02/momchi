"""Dựng lại backend/data/fixtures/<persona>/simulate.json bằng bộ mô phỏng ĐƠN GIẢN, bảo toàn tiền.

Chỉ dùng cho dữ liệu mẫu (STUB) — rule engine thật là việc của spec rule-engine (B3).
Nguyên tắc (cũng là yêu cầu cho B3): quy tắc Quỹ chỉ CHUYỂN tiền giữa các Quỹ, không tạo ra tiền
và không "bỏ qua" khoản chi. Chạy lại đúng các khoản chi cũ thì tổng tiền cuối kỳ của kế hoạch
== baseline. Lợi ích thể hiện bằng: tiền đã để riêng (set_aside), hóa đơn luôn đủ, Quỹ nào cạn
lúc nào.

Chạy:  cd backend && PYTHONPATH=. uv run python ../scripts/build_sim_fixtures.py
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path

from app.models import (
    WALLET_ID,
    Direction,
    Fund,
    FundType,
    PaymentChannel,
    RoutingOverride,
    Transaction,
)
from app.rules.routing import route_payment

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "backend" / "data" / "fixtures"
PERSONAS = ROOT / "backend" / "data" / "personas"
START, END = date(2026, 10, 2), date(2026, 10, 31)
SET_ASIDE_TYPES = {FundType.SAVING, FundType.BUFFER, FundType.GOAL}

# Số dư sáng 2/10 (trước mọi giao dịch trong kỳ). Cố định ở đây để script chạy lại bao nhiêu lần
# cũng ra cùng kết quả (không đọc lại từ file output).
START_BALANCES = {
    "sinhvien": {"nha": 800_000, "chi-tieu": 300_000, "vui-choi": 150_000, "do-dung": 150_000,
                 "du-phong": 250_000, "sinh-loi": 100_000, WALLET_ID: 100_000},
    "vanphong": {"nha": 1_800_000, "an-uong": 1_000_000, "di-chuyen": 150_000,
                 "vui-choi": 350_000, "do-dung": 450_000, "du-phong": 1_000_000,
                 WALLET_ID: 100_000},
}


def vnd(v: int) -> str:
    return f"{v:,}đ".replace(",", ".")


def build(persona: str) -> None:
    fx = FIXTURES / persona
    old = json.loads((fx / "simulate.json").read_text(encoding="utf-8"))
    state = json.loads((fx / "state.json").read_text(encoding="utf-8"))
    funds = [Fund(**f) for f in state["funds"]]
    by_id = {f.id: f for f in funds}
    rules = state["rules"]
    split = next(r for r in rules if r["type"] == "on_income_split")
    floats = next((r for r in rules if r["type"] == "wallet_float"), None)
    sweep = next((r for r in rules if r["type"] == "sweep_leftover"), None)
    overrides = [RoutingOverride(**o) for o in state.get("overrides", [])]

    bal = dict(START_BALANCES[persona])
    assert set(bal) == {f.id for f in funds} | {WALLET_ID}, persona
    start_total = sum(bal.values())

    raw = json.loads((PERSONAS / f"{persona}.json").read_text(encoding="utf-8"))["transactions"]
    txs = [Transaction(**t) for t in raw if START.isoformat() <= t["date"] <= END.isoformat()]

    days, series, events = [], {k: [] for k in bal}, []
    set_aside = income_total = spend_total = 0

    def move(src: str, dst: str, amount: int) -> None:
        bal[src] -= amount
        bal[dst] += amount

    shortfall_day = None
    d = START
    while d <= END:
        # Sáng: nạp ví đệm (không vượt số dư Quỹ nguồn).
        if floats and bal[WALLET_ID] < floats["target"]:
            need = floats["target"] - bal[WALLET_ID]
            got = min(need, max(0, bal[floats["top_up_from"]]))
            if got > 0:
                move(floats["top_up_from"], WALLET_ID, got)
                events.append({"date": d.isoformat(), "kind": "wallet_float",
                               "fund_id": floats["top_up_from"], "amount": got,
                               "note": f"Nạp ví đệm lên {vnd(floats['target'])}"})

        for tx in (t for t in txs if t.date == d):
            if tx.direction == Direction.IN:
                bal[WALLET_ID] += tx.amount
                income_total += tx.amount
                events.append({"date": d.isoformat(), "kind": "income", "fund_id": WALLET_ID,
                               "amount": tx.amount, "note": tx.merchant})
                if tx.amount >= split["min_income"]:
                    for fid, ratio in split["allocations"].items():
                        part = int(tx.amount * ratio)
                        move(WALLET_ID, fid, part)
                        if by_id[fid].type in SET_ASIDE_TYPES:
                            set_aside += part
                    events.append({"date": d.isoformat(), "kind": "income_split",
                                   "fund_id": WALLET_ID, "amount": tx.amount,
                                   "note": "Chia khoản thu vào các Quỹ theo kế hoạch"})
                continue

            spend_total += tx.amount
            dec = route_payment(tx, funds_view(funds, bal), overrides, bal[WALLET_ID])
            for fid, amount in dec.sources:
                bal[fid] -= amount
            fund_src = next((fid for fid, _ in dec.sources if fid != WALLET_ID), WALLET_ID)
            events.append({"date": d.isoformat(), "kind": "payment", "fund_id": fund_src,
                           "amount": tx.amount, "note": f"{tx.merchant}: {tx.raw_desc}"})
            if dec.sources and dec.sources[-1][0] == WALLET_ID and fund_src != WALLET_ID:
                events.append({"date": d.isoformat(), "kind": "low_balance", "fund_id": fund_src,
                               "amount": dec.sources[-1][1],
                               "note": f"{by_id[fund_src].name} không đủ, ví trả phần còn lại "
                                       f"{vnd(dec.sources[-1][1])}"})
            if bal[WALLET_ID] < 0 and shortfall_day != d:  # tối đa 1 cảnh báo/ngày
                shortfall_day = d
                events.append({"date": d.isoformat(), "kind": "shortfall", "fund_id": WALLET_ID,
                               "amount": -bal[WALLET_ID],
                               "note": "Ví âm: ngoài đời Momchi sẽ gợi ý \"Cần tiền gấp\""})

        # Tối: quét phần dư sang Quỹ đích.
        if sweep and bal[WALLET_ID] > sweep["keep_in_wallet"]:
            extra = bal[WALLET_ID] - sweep["keep_in_wallet"]
            move(WALLET_ID, sweep["to_fund"], extra)
            set_aside += extra if by_id[sweep["to_fund"]].type in SET_ASIDE_TYPES else 0
            events.append({"date": d.isoformat(), "kind": "sweep_leftover",
                           "fund_id": sweep["to_fund"], "amount": extra,
                           "note": "Quét phần dư trong ví"})

        days.append(d.isoformat())
        for k in series:
            series[k].append(bal[k])
        d += timedelta(days=1)

    end_total = sum(bal.values())
    baseline = start_total + income_total - spend_total
    assert end_total == baseline, (persona, end_total, baseline)  # bảo toàn tiền

    out = {**old, "days": days, "balances": series, "events": events,
           "baseline_end_balance": baseline, "plan_end_balance": end_total,
           "set_aside": set_aside}
    (fx / "simulate.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n",
                                      encoding="utf-8")
    print(f"{persona}: end {vnd(end_total)} == baseline, để riêng {vnd(set_aside)}, "
          f"{sum(e['kind'] == 'low_balance' for e in events)} lần Quỹ không đủ")


def funds_view(funds: list[Fund], bal: dict[str, int]) -> list[Fund]:
    return [f.model_copy(update={"balance": max(0, bal[f.id])}) for f in funds]


if __name__ == "__main__":
    _ = PaymentChannel  # giữ import cho rõ kênh thanh toán được dùng trong route_payment
    for p in ("sinhvien", "vanphong"):
        build(p)
