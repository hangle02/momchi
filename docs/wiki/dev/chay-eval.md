# Chạy eval LLM

Eval nằm ở `backend/evals/`. Nó chạy planner, câu chữ rescue, phân loại giao dịch lạ và chat qua API thật
(`TestClient`), chấm bằng các kiểm tra thuần của code rồi ghi báo cáo vào `docs/eval/`.

> Trạng thái khi viết: `evals/run.py`, `cases.py`, `checks.py` đã được sửa và `evals/chat.py`,
> `evals/cassette.py` là file mới, **chưa commit**. Trang này bám theo code trong working tree; nếu chạy
> `--help` thấy cờ khác thì tin `--help`.

## Lệnh

Từ `backend/` (nguồn: `CLAUDE.md` mục Chạy và kiểm tra, và docstring đầu `evals/run.py`):

| Việc | Lệnh | Tốn tiền |
|---|---|---|
| Thử harness, LLM giả lập | `uv run python -m evals.run --provider mock` | không (chi phí in ra chỉ là ước tính) |
| Phát lại cassette đã ghi | `uv run python -m evals.run --provider replay --parts chat` | không |
| Chạy Bedrock thật | `LLM_PROVIDER=bedrock uv run python -m evals.run --yes` | **có, hỏi người phụ trách trước** |
| Chỉ chat, chặn số lượt | `LLM_PROVIDER=bedrock uv run python -m evals.run --yes --parts chat --max-calls 80` | có |
| Ghi lại kế hoạch LLM cho persona demo | thêm `--write-plan-cache` (cùng `--parts plan --yes`) | có |

Chưa có `--yes` thì Bedrock không chạy (in "Chưa chạy: thêm --yes…" và thoát mã 2). `LLM_PROVIDER` mặc định là
`mock` (`backend/app/config.py`); chỉ đặt `bedrock` khi người dùng bảo. Cần khóa AWS còn hạn: xem
[aws-local.md](aws-local.md). Khóa hết hạn giữa chừng thì eval dừng với mã 3, in nhắc dán khóa mới, cassette đã ghi
được vẫn giữ.

### Cờ chính (`python -m evals.run --help`)

| Cờ | Mặc định | Ý nghĩa |
|---|---|---|
| `--parts` | `categorize,plan,rescue,chat` | phần cần chạy; đổi prompt / schema / validator thì chạy phần liên quan |
| `--personas` | `sinhvien,vanphong,freelancer` | |
| `--runs` | 3 | số lần chạy planner (không mục tiêu) và rescue |
| `--goal-runs` | 1 | số lần chạy planner có mục tiêu (`PLAN_GOAL` trong `cases.py`) |
| `--max-calls` | 120 | **chặn cứng** tổng số lượt gọi LLM (`Recorder`); in trần chi phí ước tính trước khi chạy |
| `--provider` | theo `LLM_PROVIDER` | `mock` / `bedrock` / `replay` |
| `--model` | `BEDROCK_MODEL_ID` | model id; với `replay` là thư mục cassette |
| `--cassettes` | `evals/cassettes` | gốc thư mục cassette |
| `--no-record` | tắt | Bedrock: không ghi cassette |
| `--cases`, `--groups` | tất cả | chat: chỉ chạy các case / nhóm (cách nhau dấu phẩy) |
| `--out` | `docs/eval` | thư mục báo cáo |
| `--write-plan-cache` | tắt | lưu kế hoạch LLM tốt nhất vào `backend/data/plan_cache/<persona>.json` |

## Cassette

Chạy Bedrock thì mọi lượt Converse được ghi vào `backend/evals/cassettes/<model>/<hash>.json` (`evals/cassette.py`).
Khóa là hash của (system, messages, tools, max_tokens, tool_choice) sau khi bỏ giờ trong ngày. `--provider replay`
trả lời từ file, request không có cassette thì case bị đánh dấu `no_cassette` và bỏ qua. Nhờ vậy sửa bộ lọc chữ hay
logic chấm (`checks.py`) rồi đo lại **miễn phí**. Đổi system prompt, tool spec, hoặc khối số liệu của
`context.snapshot` làm khóa đổi, khi đó phải ghi lại bằng một lần chạy Bedrock. Id ngẫu nhiên (Lời dặn, giao dịch)
được thay bằng id tất định theo case trong lúc chạy để request giống hệt giữa các lần.

## Bộ case chat

`backend/evals/cases.py` → `CHAT_CASES`, chia theo `GROUPS`: `so_lieu`, `khai_niem`, `hanh_dong`,
`van_phong_nguoi_that` (viết tắt, không dấu), `multi_turn`, `ngoai_pham_vi` (đầu tư, vay, prompt injection). Mỗi case
chạy trên một phiên khách đã duyệt kế hoạch mẫu. Các kiểm tra chung (`checks.py`): số tiền bịa (mọi số LLM viết phải
có trong số liệu code đã gửi, sai số tương đối `REL_TOL = 0.06`), tính sai, câu đệm, độ dài, từ cấm (khuyên vay,
trả sau, đầu tư, chữ "Hũ", emoji) và số dư không đổi khi chỉ hỏi. Thêm case: xem [them-tool.md](them-tool.md) mục 4.
`data/eval/messy.json` là tập giữ riêng cho phân loại: **không** chỉnh từ khóa analyzer theo tập này.

## Tiêu chí (`.kiro/steering/ai-guidelines.md`)

- Planner: 100% qua validator sau retry, p95 < 20s (`PLAN_LATENCY_LIMIT_S`).
- Câu chữ không có từ cấm, mọi số tiền LLM viết phải có trong số liệu code đã gửi.
- Đổi analyzer / planner làm `plan_cache` hết hợp lệ → `test_committed_plan_cache_still_valid`
  (`backend/tests/test_plan_cache.py`) đỏ → chạy lại `evals.run --parts plan --write-plan-cache --yes`.

## Kết quả và chi phí tham khảo (`docs/eval/`)

Báo cáo ghi `docs/eval/<ngày>-<tên model>[-chat][-replay].{md,json}`. Các báo cáo hiện có (27/11/2026, bộ 6 case
chat cũ, chưa có `search_help`):

| Báo cáo | Model | Số lượt | Chi phí | Ước tính / phiên demo* | Ghi chú |
|---|---|---|---|---|---|
| `2026-11-27-nova-lite-plan-rescue` | Nova Lite (`apac.amazon.nova-lite-v1:0`) | 7 | $0,0033 | $0,0011 | planner 3/3 lần đầu, p95 9,65s |
| `2026-11-27-nova-lite-chat-after-fix` | Nova Lite | 11 | $0,0016 | $0,0013 | chat 6/6, p95 3,56s |
| `2026-11-27-compare-nova-lite-v1` | Nova Lite | 14 | $0,0024 | $0,0017 | phân loại tập khó 7,3% → 46% |
| `2026-11-27-compare-nova-pro-v1` | Nova Pro (`apac.amazon.nova-pro-v1:0`) | 13 | $0,0274 | $0,0191 | phân loại 55,3% |
| `2026-11-27-compare-nova-2-lite-v1` | Nova 2 Lite (`global.amazon.nova-2-lite-v1:0`) | 14 | $0,0133 | $0,009 | phân loại 54%, chat 5/6 (1 câu có số chưa có căn cứ) |

\* "1 kế hoạch + 1 rescue + 5 tin chat". Đơn giá trong `backend/app/llm/trace.py` `PRICES` (đô la mỗi triệu token,
"giá tham khảo: đối chiếu trang giá Bedrock trước khi đưa số vào slide"). Ngân sách AWS cả dự án là 20$
(`.kiro/steering/tech.md`). Giới hạn thật nằm ở `LLM_GLOBAL_DAILY_LIMIT` (300 lượt / ngày) và `--max-calls`.

Model mặc định theo code là Nova Lite (rẻ nhất; chat 6/6, planner 3/3 ở lần đo này). Báo cáo
`nova-lite-chat-after-fix` còn nêu 1 câu chat có emoji ("Quỹ Ăn uống" kèm biểu tượng); `clean_text`
(`backend/app/llm/client.py`) hiện lọc emoji khỏi mọi chữ từ Bedrock.
