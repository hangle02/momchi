# Design: chat-agent (backend)

## Module
```
app/agent/
  prompt.py     SYSTEM_PROMPT (giọng Momchi, luật cứng) + TOOL_SPECS (Converse toolSpec)
  tools.py      AgentContext + 7 tool; parse_vnd; slug; mức góp Mục tiêu do code tính
  loop.py       run_chat: ≤ 5 lần gọi LLM, thực thi tool, giới hạn lượt/ngày, fallback bằng code
  proposals.py  apply_proposal (thuần) · reject_proposal · uncharge_confirm · is_snoozed
```
`AgentContext` giữ `state`, `proposals` (đã có), `today/now`, và các hàm do routes tiêm vào:
`save_proposal`, `route(tx) → RouteResult` (= `_route_and_apply`, lo store), `simulate() →
SimulationResult` (= route `/simulate`, không nhân bản logic đang được sửa song song),
`analysis()` (lazy). Nhờ vậy agent không import `api.routes` (tránh vòng import) và test được
bằng hàm giả.

## Vòng lặp (loop.py)
1. Hết lượt (`store.llm_calls(uid, ngày VN) ≥ limit`) → `quick_reply` (code) hoặc câu thân thiện.
2. messages = 6 tin gần nhất (gộp role liền nhau, bắt đầu bằng user) + tin mới.
3. Lặp ≤ 5: `converse(SYSTEM, messages, TOOL_SPECS)`, log tokens. Có `tool_calls` → thêm
   assistant `{toolUse}`, chạy tool, thêm user `{toolResult: json, status}`; không có → text cuối.
4. Hết 5 vòng chưa có text → câu tóm tắt theo số Lời dặn mới.
5. Exception / text placeholder của MockLLM → `quick_reply`.

## Proposal payload (chat)
- `create_fund`: `{key, fund, rules:[goal_contribution?]}`
- `add_rule` / `update_rule` / `remove_rule`: `{key, index, rule?, old_rule?}`
- `rescue`: `{key, request: RescueRequest}`
- Mọi Lời dặn chat có `created_on`; duyệt/bỏ qua ghi `decided_on` (field mới của Proposal).

## Duyệt (proposals.py, thuần)
`apply_proposal(state, p, now, decision, tx, payment_action) → Applied(state, actions, tx,
superseded, overrides)`; lỗi → `ApplyError(status, message)`.
- transfer: kiểm tra số dư tích lũy từng nguồn; id Nhật ký `a-<key>` (từ `p-<key>`) để engine
  `seen` và `undo` repay khớp. Có `tx_id` → Nhật ký `payment_routing {tx_id, fund_id, amount}`
  (undo sẵn có đảo đúng), gắn `tx.fund_id`.
- routing_confirm:
  - đã tạm trừ Quỹ A (Nhật ký payment chưa hoàn tác) và chọn B ≠ A → B (rồi ví phần thiếu) trả lại
    A đúng phần A đã chịu; Nhật ký `routing_change {moves, prev_fund}` (undo đảo `moves`); Nhật ký cũ
    hết hoàn tác (`undo_until=None`) để không hoàn hai lần.
  - chưa trừ Quỹ nào, giao dịch đã ghi (ví trả) → B nạp lại ví `min(amount, số dư B)`, Nhật ký
    `payment_routing`.
  - thanh toán thất bại (chưa ghi giao dịch) → chỉ lưu override.
- Quỹ / quy tắc: dựng `Plan` từ state, áp thay đổi, `structural_errors(max_funds=10)`; lỗi mới → 409.

## Snooze
`decided_on` của Lời dặn bị bỏ qua + `snooze_days`. `raise_autonomy_proposals` dùng
`decided_on` (không có thì ngày tạo trong payload). Engine (đang sửa song song) chưa đọc snooze.

## Store
Thêm `list_chat/append_chat` (memory; dynamo `chat#<ns>`) và `llm_calls/add_llm_calls`
(dynamo `usage#<YYYY-MM-DD>`). `reset` xóa cả hai.
