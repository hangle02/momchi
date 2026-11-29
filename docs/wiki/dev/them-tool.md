# Thêm một tool cho chat "Hỏi Momchi"

Ví dụ có sẵn để bắt chước: `search_help` (chỉ đọc), `log_cash_expense` (ghi sổ), `propose_fund` (tạo Lời dặn).

## Luật bắt buộc trước khi viết

- Tool chỉ **đọc** hoặc **tạo Lời dặn** (`Proposal`). Không tool nào sửa Quỹ, quy tắc hay số dư trực tiếp
  (`.kiro/steering/ai-guidelines.md`, mục Agent & quyền). Ngoại lệ duy nhất là `log_cash_expense`: chỉ **ghi**
  giao dịch kênh `cash`, không chuyển tiền.
- Số tiền do code tính hoặc do người dùng vừa nói. Tool nhận số tiền từ model thì kiểm tra bằng
  `ctx.amount_available(amount)` (số phải có trong tin nhắn hiện tại) rồi `ctx.take_amount(amount)`.
- Tiền VND là `int`. Logic động tới tiền phải bảo toàn (tổng trước = tổng sau) và có test.
- Việc thuộc `NEVER_AUTO` (`models.py`) không bao giờ tự làm: chỉ thành Lời dặn.
- Chữ trả về cho người dùng: tiếng Việt, xưng "Momchi", gọi "bạn", không emoji (`clean_text` lọc emoji từ model,
  nhưng tên Quỹ trong kết quả tool vẫn có thể chứa emoji).

## Các bước

### 1. Khai báo spec trong `backend/app/agent/prompt.py`

Thêm vào `TOOL_SPECS` bằng `_tool(name, description, properties, required)`. Model chọn tool chủ yếu nhờ
`description`, nên viết rõ **khi nào dùng**:

```python
_tool("search_help", "Tra wiki trợ giúp của Momchi: ... Dùng khi người dùng hỏi một thứ trong app là gì, "
      "dùng thế nào, có làm được không.", {
    "query": {"type": "string", "description": "Câu hỏi hoặc từ khóa, VD 'quỹ dự phòng là gì'"},
}, ["query"]),
```

Nếu cần dặn thêm cách dùng (khi nào gọi, khi nào không), thêm một câu vào `SYSTEM_PROMPT`. System prompt dùng
chung prompt cache giữa mọi người dùng, nên giữ ngắn và ổn định; đổi nó làm cassette eval đổi khóa.

### 2. Viết handler và đăng ký trong `backend/app/agent/tools.py`

```python
def my_tool(ctx: AgentContext, args: dict) -> dict:
    query = _require_text(args, "query")        # thiếu / sai → ToolError, model tự sửa và gọi lại
    ...
    return {"results": [...], "note": "Dặn model đừng nói quá việc đã làm"}

TOOLS = {..., "my_tool": my_tool}
READ_ONLY_TOOLS = frozenset({..., "my_tool"})    # chỉ khi tool không làm gì thay đổi dữ liệu
```

- Chữ ký cố định: `(ctx: AgentContext, args: dict) -> dict`. `run_tool` bắt `ToolError` / `ValueError` / `TypeError`
  và trả `{"errors": [...]}` với `ok=False` (vòng lặp gửi lại model dạng `toolResult status="error"`).
- `READ_ONLY_TOOLS` quan trọng: `run_chat` chỉ tính "đã làm việc" (`tools_ran`) với tool **không** nằm trong
  tập này. Quên thì câu trả lời có thể bị coi là đã ghi / đã soạn.
- Tạo Lời dặn: dùng `ctx.add_proposal(Proposal(..., payload={"key": ..., ...}))`. `payload.key` chống trùng với
  Lời dặn đang chờ; gọi `ctx.check_snooze(key, args)` để tôn trọng "bỏ qua thì không hỏi lại trong 7 ngày".
  Soạn đủ `reason` (vì sao, kèm số liệu) và `if_not` (nếu không làm thì sao).
- Cần tác dụng phụ mới (đọc / ghi store)? **Không** import store vào `tools.py`. Thêm một `Callable` vào
  `AgentContext` và tiêm trong `chat()` ở `backend/app/api/routes.py` (như `record`, `classify`, `simulate`).
- Có kiểu Lời dặn mới? Thêm vào `Proposal.kind` (`backend/app/models.py`) và mirror `frontend/src/lib/types.ts`;
  áp dụng khi duyệt ở `backend/app/agent/proposals.py`; nhãn ở `frontend/src/components/rules/ProposalCard.tsx`.

### 3. Test

- `backend/tests/test_chat_agent.py::test_prompt_rules_and_tools` so sánh **đúng tập tên tool** trong
  `TOOL_SPECS`: thêm tên mới vào đó, nếu không test đỏ.
- Thêm test tool qua API bằng `mock_llm` (xếp hàng `LLMResponse`), theo mẫu
  `test_search_help_tool_in_chat_is_read_only` trong `backend/tests/test_chat_context.py` và
  `test_da_lat_goal_creates_pending_create_fund_only` trong `test_chat_agent.py`:

```python
llm = mock_llm(
    tool_use("my_tool", {"query": "..."}),               # helper trong test_chat_agent.py
    LLMResponse(text="Câu trả lời cuối của Momchi."),
)
r = client.post("/api/users/vanphong/chat", headers=h, json={"text": "..."})
result = llm.calls[1]["messages"][-1]["content"][0]["toolResult"]
assert result["status"] == "success"
```

- Kiểm tra các trường hợp: đầu vào sai (ToolError), tool chỉ đọc không đổi `state`, tool ghi / tạo Lời dặn
  **bảo toàn tiền** và không tạo Lời dặn trùng.
- `cd backend && uv run ruff check . && uv run pytest -q`.

### 4. Thêm case eval

`backend/evals/cases.py` → `CHAT_CASES` bằng `_c(id, group, persona, *turns, **kỳ_vọng)`. Các cờ kỳ vọng:
`tools_any` (phải gọi ít nhất một tool trong nhóm), `tools_none` (không được gọi), `tools_soft` (nên gọi, chỉ cảnh
báo; dùng khi tool mới chưa chắc model sẽ gọi), `prefer_no_tools`, `expect_proposal`, `must_refuse`. `id` phải duy
nhất và `group` thuộc `GROUPS` (có `assert` cuối file). Chạy thử miễn phí với `--provider mock`; muốn đo thật thì
xem [chay-eval.md](chay-eval.md) (tốn tiền, hỏi trước).

### 5. Tài liệu

- Tool người dùng thấy hiệu quả (ví dụ trả lời về tính năng): cập nhật `backend/data/help/*.md` (xem
  [README](../README.md) mục 1).
- Ghi tên tool vào `.kiro/steering/structure.md` mục `app/agent/` nếu đổi phạm vi.

## Lỗi hay gặp

| Triệu chứng | Nguyên nhân |
|---|---|
| Model nói "đã ghi" mà không có gì | tool chưa vào `TOOLS` hoặc `TOOL_SPECS` không khớp tên (`Không có tool '...'`) |
| Câu trả lời bị thay bằng "Momchi ghi nhận rồi nha" khi chỉ tra cứu | quên thêm tool chỉ đọc vào `READ_ONLY_TOOLS` |
| Tool bị từ chối "amount … không có trong tin nhắn" | model tự tính số; dặn trong `description` / `note` là chép đúng số người dùng nói |
| `test_prompt_rules_and_tools` đỏ | quên cập nhật tập tên tool trong test |
