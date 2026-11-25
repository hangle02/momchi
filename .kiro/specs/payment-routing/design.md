# Design: payment-routing

## Module
| File | Vai trò |
|---|---|
| `app/rules/routing.py` (mở rộng) | `route_payment(..., classification=None)`; chỉ Quỹ `spending`/`bills` theo danh mục, override không trỏ vào `buffer`; `match_key`, `find_override`; `suggest_wallet_float` |
| `app/rules/routing_llm.py` (mới) | `classify_unknown(txs, overrides, llm)` → `{tx_id: (category, confidence)}`, cache theo merchant |
| `app/rules/payment.py` (mới) | `process_payment(state, tx, now, classification)` → `RouteResult`. Thuần, không gọi store/LLM |
| `app/api/routes.py` | `/route`, `/simulate-payment`, `/routing-overrides` (thay STUB): LLM → `process_payment` → lưu giao dịch, state, Proposal, ActionLog |
| `app/models.py` | `RouteResult`, `SimulatePaymentRequest`, `ActionLog.payload` |
| FE `src/lib/types.ts`, `api.ts` | mirror model, `api.route` trả `RouteResult`, `api.simulatePayment` |

## Luồng
```
tx ─► classify_unknown (chỉ confidence 0) ─► route_payment(số dư ví thật) ─► process_payment
        └─ get_llm(), cache merchant              │                         ├─ shortfall>0 → failed + rescue
                                                  │                         ├─ không có Quỹ → ví trả (applied)
                                                  │                         ├─ auto_notify & ≤ hạn mức → applied + ActionLog
                                                  │                         └─ thấp hơn → pending + Proposal (ví không đủ → failed)
store: append_transaction (409 nếu trùng, trước khi lưu state) → save_state → save_proposal → append_action
```

## Tiền
| Trường hợp | Quỹ X | Ví |
|---|---|---|
| applied (mọi timing) | −fund_part | −(amount − fund_part) |
| pending | 0 | −amount |
| failed | 0 | 0 |

`fund_part = topup_before + refill_after` (LINKED) hoặc phần Quỹ trong `sources` (CONFIRM). Ví
không bao giờ âm: route_payment chỉ trả `shortfall == 0` khi ví + Quỹ đủ.

## Payload Proposal (để spec chat-agent cài approve)
- `transfer`: `{from_fund, to_fund: "vi", amount, tx_id, merchant}`; duyệt = chuyển `amount` Quỹ → ví.
- `routing_confirm`: `{tx_id, merchant, raw_desc, amount, candidates, charged_fund, remember_match}`;
  duyệt với Quỹ Y = chuyển `amount` từ Y về `charged_fund` (hoặc ví nếu `charged_fund` null), và
  nếu user tick "Lần sau cũng vậy" thì gọi `/routing-overrides {remember_match, Y}`.

## ActionLog
`action="payment_routing"`, `at` = giờ hiện tại (UTC+7) đặt vào ngày "hôm nay" của phiên,
`undo_until = at + 24h`, `payload = {tx_id, fund_id, amount, wallet_amount, timing, topup_before,
refill_after}` để spec autonomy cài hoàn tác.

## Quyết định
- Thanh toán là việc của user; quyền chỉ áp lên việc Momchi chuyển tiền giữa Quỹ và ví. Vì vậy
  mức "Hỏi trước" vẫn ghi giao dịch (ví trả), còn phần Quỹ thành Lời dặn.
- Hạn mức `max_auto_amount` so với phần Quỹ chịu.
- Chưa duyệt kế hoạch (chưa có Quỹ) thì ví trả toàn bộ: `/simulate-payment` chạy được ngay từ đầu demo.
- `vnd()` trong payment.py viết gọn "85k", "1,5tr" cho câu chữ.
