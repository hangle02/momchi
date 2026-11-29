""""Kiểm trước tin sau" trong Hỏi Momchi: nhận ra tin nhắn có dấu hiệu lừa đảo bằng code.

Người dùng kể "có người nhắn mượn tiền gấp", "công an bảo chuyển sang tài khoản an toàn", "định vay
app X"… → Momchi trả lời ngay bằng câu soạn sẵn (không gọi LLM, không tạo Lời dặn, không chuyển
tiền): nhắc cách xác minh, và với chuyện vay thì chỉ sang "Cần tiền gấp" (tiền của chính bạn trước).

Momchi KHÔNG phát hiện lừa đảo thay hệ thống của MoMo: đây chỉ là lời nhắc khi người dùng tự kể.
Thứ tự ưu tiên khi một câu khớp nhiều loại: giả cơ quan / OTP > vay > mượn tiền gấp.
"""

from __future__ import annotations

import re
from enum import StrEnum


class ScamKind(StrEnum):
    IMPERSONATION = "impersonation"  # giả công an / ngân hàng / MoMo, đòi OTP, "tài khoản an toàn"
    LOAN = "loan"                    # định vay app / vay online / tín dụng đen
    BORROW = "borrow"                # người quen (hoặc tự xưng người quen) nhắn mượn / chuyển gấp


_FLAGS = re.IGNORECASE

_IMPERSONATION_RE = re.compile(
    r"\b(?:mã\s*)?otp\b|tài khoản an toàn|"
    r"\b(?:công an|cảnh sát|viện kiểm sát|tòa án|nhân viên ngân hàng|tổng đài|nhân viên momo)\b"
    r".{0,60}\b(?:chuyển|nạp|cung cấp|gửi|đọc|xác minh|phong tỏa|khóa)\b|"
    r"\b(?:trúng thưởng|nhận quà)\b.{0,40}\b(?:chuyển|nạp|phí)\b",
    _FLAGS)

_LOAN_RE = re.compile(
    r"\b(?:app vay|ứng dụng vay|vay (?:app|online|nhanh|nóng|qua app|tiền nhanh|trên mạng)|"
    r"tín dụng đen|vay lãi ngày|bốc họ)\b|"
    r"\b(?:định|muốn|tính|phải|đi) vay\b",
    _FLAGS)

_BORROW_RE = re.compile(
    r"\b(?:nhắn|nhắn tin|gọi|zalo|messenger|facebook|fb)\b.{0,50}"
    r"\b(?:mượn|vay|chuyển (?:gấp|giúp|hộ|khoản)|cần tiền gấp|chuyển tiền gấp)\b|"
    r"\b(?:mượn|chuyển) (?:tiền )?gấp\b",
    _FLAGS)

REPLIES: dict[ScamKind, str] = {
    ScamKind.IMPERSONATION: (
        "Khoan chuyển nha bạn. Công an, ngân hàng hay MoMo không bao giờ bảo bạn chuyển tiền sang "
        "\"tài khoản an toàn\" hay đọc mã OTP qua điện thoại. Bạn cúp máy, tự gọi lại số tổng đài "
        "chính thức để hỏi, và đừng bấm link lạ. Kiểm trước, tin sau nhé. Tiền trong các Quỹ của "
        "bạn vẫn nằm yên, Momchi không bao giờ tự chuyển tiền ra ngoài."
    ),
    ScamKind.LOAN: (
        "Trước khi vay, mình thử xem tiền của chính bạn có xoay được không nha. Bấm "
        "\"Cần tiền gấp\" ở giữa thanh dưới: Momchi lập phương án ứng tạm từ các Quỹ chưa cần "
        "tới, có lịch tự hoàn trả. Nếu vẫn phải vay, bạn chỉ chọn nơi được cấp phép, đọc kỹ "
        "lãi và phí, và không đưa ảnh giấy tờ hay danh bạ cho app lạ nhé."
    ),
    ScamKind.BORROW: (
        "Nghe gấp vậy Momchi hiểu bạn sốt ruột, nhưng mình kiểm trước đã nha. Bạn gọi điện (gọi "
        "video càng tốt) đúng số bạn vẫn lưu của người đó để hỏi lại, đừng gọi số họ vừa gửi. Chỉ "
        "chuyển khi chắc chắn là người thật, và chuyển đúng tên người đó. Kiểm trước, tin sau nhé."
    ),
}


def detect_scam(text: str) -> ScamKind | None:
    """Loại dấu hiệu lừa đảo trong câu người dùng kể; None nếu không có."""
    t = " ".join(text.split())
    if _IMPERSONATION_RE.search(t):
        return ScamKind.IMPERSONATION
    if _LOAN_RE.search(t):
        return ScamKind.LOAN
    if _BORROW_RE.search(t):
        return ScamKind.BORROW
    return None


def safety_reply(text: str) -> str | None:
    """Câu trả lời "Kiểm trước tin sau" cho tin nhắn có dấu hiệu lừa đảo; None nếu không có."""
    kind = detect_scam(text)
    return REPLIES[kind] if kind else None


__all__ = ["REPLIES", "ScamKind", "detect_scam", "safety_reply"]
