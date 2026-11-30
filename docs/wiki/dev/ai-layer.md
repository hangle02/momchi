# Tầng AI của Momchi

Nguyên tắc (`.kiro/steering/ai-guidelines.md`): **code tính số, AI diễn giải**. Mọi chỗ gọi LLM đều có đường
lui bằng code (từ khóa, kế hoạch mẫu, câu mẫu). Chỉ gọi LLM qua `app.llm.client.get_llm()`.

## 1. Một lượt chat "Hỏi Momchi"

```
POST /api/users/{id}/chat            backend/app/api/routes.py  chat()
  └─ load_state, list_chat, list_proposals
  └─ AgentContext(...)               backend/app/agent/tools.py
       state, proposals, now, user_text, current_text,
       save_proposal, route, simulate, analysis, record (ghi tiền mặt),
       classify (LLM phân loại, tôn trọng lượt), real_clock, quick_analysis
  └─ left = LLM_DAILY_LIMIT_PER_USER - store.llm_calls(uid, ngày thật VN)
  └─ llm = get_llm()                 lỗi → llm=None (trả lời bằng code)
  └─ run_chat(ctx, text, history, llm, left, on_llm_calls)   backend/app/agent/loop.py
       1. context_note(ctx) → context.snapshot(...)           backend/app/agent/context.py
          ghép vào cuối tin nhắn user:  f"{text}\n{note}"     (history_messages)
       2. vòng ≤ MAX_ROUNDS = 5:
            llm.converse(SYSTEM_PROMPT, messages, tools=TOOL_SPECS, max_tokens=1024)
            không có tool_calls → câu trả lời, thoát
            có tool_calls → run_tool(ctx, name, input) → toolResult (success / error) → vòng sau
       3. không có câu trả lời → câu tóm tắt việc đã làm, hoặc câu mẫu (mục 2)
  └─ trace.note(chat_llm_calls, chat_proposals); append_chat(user + assistant)
```

- **Khối số liệu** (`context.snapshot`, ≈ 600–900 ký tự): ngày hôm nay, số dư ví và các Quỹ (`[khóa]` nếu
  `ai_locked`), lần có tiền chắc chắn tiếp theo, "Còn tiêu được tới …", khoản cố định sắp tới, trung bình
  thu/chi vài tháng, chi nhiều nhất tháng. Tính bằng `analyze(..., allow_llm=False)` (`ctx.quick_analysis`), tức
  chỉ từ khóa + cache, **không** gọi LLM. Lỗi phân tích thì vẫn gửi phần trạng thái. Đặt trong tin nhắn user
  (không phải system) để system prompt + tool schema giữ nguyên prefix cho prompt cache. System prompt dặn
  model chép nguyên số trong khối, không tự cộng trừ, không nhắc tới khối với người dùng.
- **Lịch sử**: `HISTORY_SENT = 6` tin gần nhất, chỉ chữ, role xen kẽ, bắt đầu bằng user.
- **Tool** (`backend/app/agent/prompt.py` `TOOL_SPECS`, `backend/app/agent/tools.py` `TOOLS`):
  chỉ đọc `get_state`, `get_analysis`, `simulate`, `search_help` (tra `backend/data/help`, không tốn LLM);
  tạo Lời dặn `propose_fund`, `propose_rule_change`, `start_rescue` (không tool nào sửa Quỹ trực tiếp);
  ghi sổ `log_cash_expense` (kênh `cash`, không chuyển tiền). `READ_ONLY_TOOLS` không tính là "đã làm gì".
- **Số tiền**: `start_rescue`, `log_cash_expense` chỉ nhận số có trong tin nhắn hiện tại (`amount_available`);
  `propose_fund` nhận số trong vài tin gần đây. Số bịa → `ToolError` → toolResult `error` để model sửa.
- **Chống nói "đã làm" khi chưa làm**: nếu câu trả lời khớp `claims_action` mà chưa có tool ghi nào chạy,
  `run_chat` nhắc một lần (`CLAIM_NUDGE`); vẫn sai thì bỏ câu đó và dùng câu của code.
- **Làm sạch chữ** (`clean_text` trong `llm/client.py`): bỏ `<thinking>…</thinking>`, thẻ `<response>`, emoji.

## 2. Khi AI không trả lời được: câu mẫu

Mọi nhánh đều qua `quick_reply(ctx, text)` trước (nhận 2 câu mẫu bằng code: ghi tiền mặt kiểu "Cơm trưa 55k"
và mục tiêu kiểu "Tháng sau mình đi Đà Lạt 3 triệu"); không nhận ra thì mới dùng câu mẫu. Hằng số ở
`backend/app/agent/loop.py`.

| Hằng số | Khi nào |
|---|---|
| `LIMIT_TEXT` | Hết lượt: `calls_left <= 0` lúc đầu, hoặc `budget.left <= 0` giữa vòng, hoặc `GuardedLLM` ném `LLMLimitReached` (hết lượt toàn hệ thống). Nếu đã soạn Lời dặn / ghi sổ thì câu tóm tắt đứng trước `LIMIT_TEXT`. |
| `AI_DOWN_TEXT` | `converse` ném lỗi khác (khóa AWS hết hạn `LLMUnavailable`, mạng, throttle, thiếu quyền). Báo rõ "tạm mất kết nối", không giả vờ "chưa hiểu ý". |
| `TIMEOUT_TEXT` | Trước một vòng, thời gian còn lại `TOTAL_BUDGET_S (20s) - đã dùng < ROUND_RESERVE_S (8s)` (Lambda timeout 29s). |
| `OFFLINE_TEXT` | Không có LLM (`llm=None`, VD `get_llm()` lỗi) hoặc MockLLM trả `{"mock": true}` (`_is_placeholder`), và `quick_reply` không nhận ra. |

Câu tóm tắt khi model không viết được lời: "Momchi soạn N Lời dặn rồi nè, bạn xem và duyệt giúp Momchi nhé." (có
`ctx.created`) hoặc "Momchi ghi nhận rồi nha…" (có tool ghi chạy xong).

## 3. Planner

`backend/app/planner/planner.py` `generate_plan`: cache trong process (`_CACHE`) → `plan_cache/<persona>.json`
(`load_saved_plan`, chỉ khi cùng ngày demo, cùng ví đệm, không mục tiêu và còn qua validator) → LLM (tool ép
`submit_plan`, parse Pydantic) → `planner/validator.py` → lỗi thì gửi lại kèm danh sách lỗi, **tối đa 2 lần retry**
(`MAX_RETRIES = 2`, tức ≤ 3 lần gọi) → vẫn lỗi thì `fallback_plan` (khoản cố định + 50/30/20). Ngân sách thời gian
`TOTAL_BUDGET_S = 20s`; còn dưới `MIN_RETRY_REMAINING_S = 8s` thì không retry, trả bản nháp (không cache để lần sau
thử lại). Lỗi mạng cũng về fallback, không cache. Route `/plan` tính lượt vào giới hạn mỗi user qua `BudgetedLLM`.
Kết quả (`PlanResult.source`: `llm` / `cache` / `fallback`) ghi vào trace (`plan_source`, `plan_attempts`).

## 4. Rescue (Cần tiền gấp)

Mọi con số do `backend/app/rules/rescue.py` tính (`plan_rescue`). LLM chỉ viết câu hỏi lại, tóm tắt và tin nhắn
để người dùng tự gửi (`write_texts`, tool `submit_rescue_text`): parse Pydantic + `texts_errors`, **retry ≤ 1 lần**
kèm lỗi, vẫn lỗi hoặc LLM lỗi thì giữ câu mẫu của `fallback_texts`. Có cache theo hash số liệu phương án
(`_CACHE`, cache trúng thì 0 lượt). Hết lượt (`max_calls <= 0`) thì dùng câu mẫu ngay. Route `/rescue` trừ lượt
vào cùng bộ đếm như chat và ghi `rescue_text_llm_calls`, `rescue_layer` vào trace.

## 5. Phân loại giao dịch lạ

Thứ tự (`.kiro/steering/ai-guidelines.md` mục Routing): `RoutingOverride` của người dùng → từ khóa
(`rules/routing.classify`, `CONFIRM_THRESHOLD = 0.7`) → LLM.

- **Phân tích lịch sử** (`analyzer/categorize.py`): nhóm (merchant, mô tả) có độ tin cậy < 0.7 gửi LLM **một lô**
  (tối đa `MAX_BATCH = 60` nhóm, tool `classify_transactions`, retry ≤ 2 kèm lỗi). Kết quả vào `_CACHE`
  dùng chung trong process (khóa `(merchant, mô tả)`, giá trị `(danh mục, do LLM?)`). Lỗi gọi LLM thì **không cache**
  để lần sau thử lại, dùng kết quả từ khóa và đánh dấu chưa chắc. **`allow_llm=False`** chỉ dùng từ khóa + cache,
  không gọi mạng: chat dùng chế độ này để dựng khối số liệu (`quick_analysis`).
- **Khoản chi mới khi thanh toán** (`rules/routing_llm.classify_unknown`, gọi từ `routes._classify`): chỉ giao dịch
  chưa có category, không khớp override và `classify(...)` ra độ tin cậy 0.0. Cache theo merchant (chữ thường);
  LLM trả danh mục thì nhớ với `LLM_CONFIDENCE = 0.75` (đủ để tự trừ, có nút "Đổi Quỹ"); output hỏng hết lượt thì nhớ
  `khac` với 0.0 (Momchi hỏi người dùng, không gọi lại tốn tiền). Từ chat, lượt gọi đi qua `BudgetedLLM` nên trừ vào
  ngân sách của tin nhắn; hết lượt thì dùng từ khóa.
- Độ tin cậy < 0.7 thì tạo Lời dặn `routing_confirm`; người dùng chọn thì lưu `RoutingOverride`.

## 6. Giới hạn lượt gọi LLM

| Lớp | Cấu hình | Nơi thực thi |
|---|---|---|
| Mỗi user mỗi ngày (ngày thật giờ VN) | `LLM_DAILY_LIMIT_PER_USER` = 30 | `routes.py`: `chat`, `/plan`, `/rescue` đọc `store.llm_calls(uid, day)`, truyền `LLMBudget`; mỗi lần converse trừ 1 và ghi store ngay (`on_use`), kể cả khi lỗi giữa chừng |
| Toàn hệ thống mỗi ngày | `LLM_GLOBAL_DAILY_LIMIT` = 300, chỉ khi `LLM_PROVIDER=bedrock` | `GuardedLLM` (`llm/client.py`): tăng bộ đếm (`GLOBAL_USAGE_ID`) **trước**, rồi mới so với giới hạn, để nhiều Lambda song song không cùng lọt qua lượt cuối; vượt thì ném `LLMLimitReached` |
| Mỗi tin chat | `MAX_ROUNDS = 5` vòng, `TOTAL_BUDGET_S = 20s` | `loop.py` |

Bên gọi bắt `LLMLimitReached` và dùng đường lui. `infra/template.yaml` đặt `LLM_GLOBAL_DAILY_LIMIT: "300"`.

## 7. Prompt caching

`BedrockLLM._kwargs` đặt `cachePoint` sau system prompt và sau tool schema khi `LLM_PROMPT_CACHE` bật (mặc định
bật). Nova nhận `cachePoint` ở system nhưng báo lỗi nếu nằm trong `toolConfig.tools`, nên với model id chứa
`nova` chỉ đặt ở system. Model không nhận → Bedrock trả `ValidationException` → `converse` tắt caching cho
instance đó (`self._prompt_cache = False`) và gọi lại một lần. Token cache đọc / ghi được ghi vào
`LLMResponse.cache_read_tokens / cache_write_tokens` và tính giá riêng trong `llm/trace.py` (`PRICES`).

## 8. Khóa AWS hết hạn (`BedrockLLM`)

`_call` bắt mã lỗi trong `AUTH_ERROR_CODES` (`ExpiredToken`, `ExpiredTokenException`,
`UnrecognizedClientException`, `InvalidClientTokenId`, `InvalidSignatureException`, `AccessDeniedException`) hoặc
thiếu khóa (`NoCredentials`): gọi `_connect()` dựng lại client với `boto3.DEFAULT_SESSION = None` (đọc lại
`~/.aws/credentials` từ đầu) rồi thử lại **đúng một lần**. Vẫn lỗi khóa → `_mark(False, "auth:<mã>")` và ném
`LLMUnavailable("auth", mã)`. Kết quả là chat trả `AI_DOWN_TEXT`, planner / rescue về fallback. Dán khóa mới là
dùng được, **không cần khởi động lại backend** (xem `aws-local.md`). Connect timeout 3s, read timeout 15s,
không retry của botocore (`max_attempts: 1`).

## 9. `/api/health` và trace

`GET /api/health` → `{"status", "llm_provider", "store", "ai"}`. `ai` là `{"status": "mock"}` khi mock; khi bedrock
là `AI_STATUS`: `status` = `unknown` (chưa gọi lần nào) / `ok` / `down`, kèm `reason` (`auth:<mã>` hoặc
`error:<mã>`) và `at` (giờ VN). Health **không** tự gọi LLM nên không tốn tiền; phải có một lượt gọi thật trước.

**Trace / AI Lab** (`backend/app/llm/trace.py`, `backend/app/api/devtrace.py`, `frontend/src/pages/AiLab.tsx`):
request có header `X-Momchi-Trace: 1` được `TraceMiddleware` bọc; `get_llm()` trả `TracedLLM` khi có trace đang
mở. Mỗi lượt gọi ghi nhãn (`call_label`), `ms`, token in/out/cache, `text`, `tool_calls`, `usd` (giá `PRICES`
theo model id). `trace.note(...)` thêm nguồn kế hoạch, số lượt chat… Đọc lại qua
`GET /api/users/{id}/dev/trace` (tối đa 30 request mỗi user; `DELETE` để xóa). Giới hạn:
- chỉ bật khi `STORE_BACKEND=memory` (trên Lambda, dynamodb, trả 404 "Chỉ có khi chạy local");
- trang `/ai-lab` chỉ có trong `vite` dev (`import.meta.env.DEV`), không có trong bản build.

## 10. Nơi sửa khi đổi hành vi

| Muốn đổi | Sửa ở | Chạy lại |
|---|---|---|
| Giọng, quy tắc trả lời của chat | `agent/prompt.py` `SYSTEM_PROMPT` | `pytest tests/test_chat_agent.py`, eval chat |
| Số liệu model được thấy | `agent/context.py` `snapshot` | `tests/test_chat_context.py`, eval chat (đổi khối → cassette đổi khóa) |
| Câu mẫu khi lỗi | `agent/loop.py` | `tests/test_chat_agent.py` |
| Wiki trợ giúp | `backend/data/help/*.md` | `tests/test_chat_context.py` |
| Prompt planner / validator | `planner/` | `evals.run --parts plan`; đổi analyzer / planner làm `plan_cache` hết hợp lệ → `test_committed_plan_cache_still_valid` đỏ → `--write-plan-cache` |
