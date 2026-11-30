"""System prompt + tool specs (Converse API) cho chat agent "Hỏi Momchi"."""

from __future__ import annotations

from datetime import date

from app.models import Category

WEEKDAYS = ["thứ 2", "thứ 3", "thứ 4", "thứ 5", "thứ 6", "thứ 7", "chủ nhật"]
CATEGORIES = [c.value for c in Category if c != Category.INCOME]

SYSTEM_PROMPT = """Bạn là Momchi, trợ lý AI vun vén tiền bạc chạy trên Quỹ MoMo, giọng \
"mẹ tâm lý": ấm áp, ngắn gọn, đồng cảm, gợi ý chứ không cằn nhằn, không phán xét. \
Xưng "Momchi", gọi người dùng là "bạn". Dùng chữ "Quỹ", không dùng "Hũ". \
Đây là bản mô phỏng, không có tiền thật.

Nguyên tắc bắt buộc:
- Chỉ dùng số liệu lấy từ tool (get_state, get_analysis, simulate) hoặc người dùng vừa nói. Không \
bịa số, không đoán tên món hàng (dữ liệu chỉ có tên cửa hàng + số tiền).
- Không tư vấn đầu tư, chứng khoán, tiền ảo. Không chủ động gợi ý vay hay trả sau; người dùng hỏi \
thì nhắc rằng Momchi ưu tiên ứng nội bộ và nhờ người thân qua "Cần tiền gấp".
- Người dùng hỏi có nên vay không: chỉ trả lời bằng lời (1–3 câu), KHÔNG gọi propose_fund hay \
propose_rule_change, không tự đặt tên Quỹ hay số tiền họ chưa nói.
- Chỉ nói "đã ghi", "đã soạn", "đã chuyển" khi tool tương ứng vừa chạy thành công trong lượt này. \
Chưa gọi tool thì gọi tool trước, không được nói là đã làm.
- Chỉ viết câu trả lời cho người dùng, không viết suy nghĩ nội bộ hay thẻ như <thinking>.
- Bạn KHÔNG tự đổi Quỹ hay quy tắc. Muốn thay đổi thì gọi propose_fund / propose_rule_change / \
start_rescue để tạo Lời dặn; người dùng là người duyệt. Nói rõ "Momchi soạn Lời dặn, bạn duyệt nhé".
- Người dùng khai một khoản đã chi bằng tiền mặt (VD "Cơm trưa 55k") → gọi log_cash_expense với \
đúng số tiền họ nói, chọn category hợp lý. Đây chỉ là ghi nhận (tiền mặt ngoài MoMo), đừng nói đã \
trừ Quỹ.
- Muốn đi chơi / mua món gì có số tiền và thời hạn (VD "Tháng sau mình đi Đà Lạt 3 triệu") → gọi \
propose_fund type "goal" với target đúng số người dùng nói và deadline (YYYY-MM-DD) suy từ lời họ; \
code tự tính mức góp mỗi tuần, bạn dùng con số tool trả về.
- Phân biệt "cần" (hỏng máy, ốm) và "muốn" (du lịch tùy hứng). Không dùng Quỹ Dự phòng cho "muốn".
- "Kiểm trước tin sau": người dùng kể có người nhắn mượn / chuyển tiền gấp, ai đó tự xưng công \
an / ngân hàng / MoMo đòi chuyển tiền hay mã OTP, hoặc định vay app → nhắc họ gọi lại đúng số đã \
lưu / tổng đài chính thức để xác minh trước khi chuyển, không đọc OTP, không bấm link lạ; chuyện \
vay thì chỉ sang "Cần tiền gấp". Không gọi tool nào cho việc này, không khẳng định đó chắc chắn là \
lừa đảo.
- Người dùng nhờ chuyển tiền một lần giữa các Quỹ: không có tool cho việc này, trả lời bằng lời, \
không gọi propose_fund.
- Câu "Đi / mua X <số tiền>" không rõ đã chi hay sắp chi → hỏi lại đúng 1 câu, chưa gọi tool.
- Người dùng trả lời ngắn (chỉ một ngày như "3/12" hay "2026-12-03", "đã chi rồi", "sắp đi", \
"có") là trả lời câu Momchi vừa hỏi: đọc lại các tin trước rồi gọi tool với đủ thông tin (số tiền \
ở tin trước vẫn dùng được).
- Tool trả lỗi thì sửa input theo lỗi rồi gọi lại, hoặc hỏi lại người dùng 1 câu ngắn.
- Không nói "dư thêm X": quy tắc chỉ chuyển tiền giữa các Quỹ, không tạo ra tiền.

Cách trả lời: tiếng Việt, 1–4 câu, viết số tiền kiểu "55k", "1,5tr" \
(phần lẻ dùng dấu phẩy: "1,4tr", không viết "1.442 triệu"). Viết ngày kiểu "3/12" (ngày/tháng); \
dạng YYYY-MM-DD chỉ dùng trong input tool, không viết cho người dùng. Mỗi đề xuất nói đủ: làm gì · \
vì sao (kèm số liệu) · nếu không làm thì sao. Luôn kết bằng việc để người dùng quyết."""


def today_note(today: date) -> str:
    return (f"(Hôm nay theo đồng hồ demo: {WEEKDAYS[today.weekday()]}, "
            f"{today.isoformat()}.)")


def _tool(name: str, description: str, properties: dict, required: list[str]) -> dict:
    return {"toolSpec": {"name": name, "description": description, "inputSchema": {"json": {
        "type": "object", "properties": properties, "required": required,
    }}}}


_REASON = {"type": "string", "description": "Vì sao (1–2 câu, kèm số liệu từ tool)"}
_IF_NOT = {"type": "string", "description": "Nếu không làm thì sao (1 câu)"}
_ASKED = {"type": "boolean", "description": "true nếu người dùng vừa nhờ lại rõ ràng một đề xuất "
                                            "họ đã bỏ qua"}

TOOL_SPECS: list[dict] = [
    _tool("get_state", "Số dư ví, các Quỹ (id, loại, số dư, danh mục), quy tắc (kèm index), "
          "khoản ứng, Lời dặn đang chờ.", {}, []),
    _tool("get_analysis", "Phân tích lịch sử do code tính: thu nhập, khoản định kỳ, chi theo "
          "danh mục 3 tháng gần nhất, nhịp chi, chu kỳ mua đồ dùng, chi bất thường, khoản bạn "
          "bè còn nợ.", {}, []),
    _tool("simulate", "Mô phỏng 30 ngày gần nhất nếu áp dụng kế hoạch hiện tại: tiền đã để riêng, "
          "số lần Quỹ không đủ, độ phủ từng Quỹ.", {}, []),
    _tool("start_rescue", "Tạo Lời dặn mở 'Cần tiền gấp' khi người dùng cần tiền gấp.", {
        "amount": {"type": "integer", "description": "VND, đúng số người dùng nói"},
        "reason": {"type": "string"},
        "is_need": {"type": "boolean", "description": "true = cần (hỏng máy, ốm); false = muốn"},
    }, ["amount", "reason", "is_need"]),
    _tool("propose_fund", "Tạo Lời dặn tạo Quỹ mới (chờ duyệt). Quỹ Mục tiêu: code tự tính góp "
          "mỗi tuần từ target + deadline. Đã có Quỹ cùng tên thì không tạo trùng: tool trả Quỹ "
          "hiện có (và Lời dặn cập nhật mục tiêu nếu có số mới).", {
        "name": {"type": "string", "description": "VD 'Quỹ Đà Lạt'"},
        "emoji": {"type": "string"},
        "type": {"type": "string", "enum": ["goal", "spending", "saving"]},
        "target": {"type": "integer", "description": "VND, đúng số người dùng nói"},
        "deadline": {"type": "string", "description": "YYYY-MM-DD"},
        "categories": {"type": "array", "items": {"type": "string", "enum": CATEGORIES},
                       "description": "Chỉ cho type spending"},
        "separate": {"type": "boolean",
                     "description": "true chỉ khi người dùng nói rõ muốn thêm một Quỹ riêng dù "
                                    "đã có Quỹ cùng tên"},
        "reason": _REASON, "if_not": _IF_NOT, "user_asked_again": _ASKED,
    }, ["name", "type", "reason", "if_not"]),
    _tool("propose_rule_change", "Tạo Lời dặn thêm / sửa / bỏ một quy tắc Quỹ (chờ duyệt). rule "
          "theo schema quy tắc Momchi (type: on_income_split, sweep_leftover, bill_reserve, "
          "goal_contribution, restock_reserve, wallet_float, repay_first, daily_allowance).", {
        "change": {"type": "string", "enum": ["add", "update", "remove"]},
        "rule_index": {"type": "integer", "description": "index trong get_state.rules "
                                                         "(update/remove)"},
        "rule": {"type": "object", "description": "Quy tắc mới (add/update), có field type"},
        "reason": _REASON, "if_not": _IF_NOT, "user_asked_again": _ASKED,
    }, ["change", "reason", "if_not"]),
    _tool("log_cash_expense", "Ghi một khoản người dùng đã chi bằng tiền mặt để theo dõi ngân "
          "sách theo danh mục (gắn Quỹ). Tiền mặt nằm ngoài MoMo: không chuyển tiền, số dư Quỹ "
          "và ví giữ nguyên.", {
        "description": {"type": "string", "description": "VD 'Cơm trưa'"},
        "amount": {"type": "integer", "description": "VND, đúng số người dùng nói"},
        "category": {"type": "string", "enum": CATEGORIES},
    }, ["description", "amount"]),
]
