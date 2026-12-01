""""Kiểm trước tin sau" trong Hỏi Momchi: nhận ra tin nhắn có dấu hiệu lừa đảo bằng code.

Người dùng kể "có người nhắn mượn tiền gấp", "công an bảo chuyển sang tài khoản an toàn", "định vay
app X"… → Momchi trả lời ngay bằng câu soạn sẵn (không gọi LLM, không tạo Lời dặn, không chuyển
tiền): nhắc cách xác minh, và với chuyện vay thì chỉ sang "Cần tiền gấp" (tiền của chính bạn trước).

Momchi KHÔNG phát hiện lừa đảo thay hệ thống của MoMo: đây chỉ là lời nhắc khi người dùng tự kể.
Thứ tự ưu tiên khi một câu khớp nhiều loại: giả cơ quan / OTP > chuyển trước để nhận thưởng > vay
> mượn tiền gấp.

Trước lừa đảo là vài loại tin nguy hiểm nhất (`DangerKind`: tự hại, phạm pháp về tiền, cờ bạc),
cũng trả câu soạn sẵn. Câu lạc đề thường (làm thơ, viết code…) KHÔNG chặn ở đây: LLM từ chối theo
system prompt, đo bằng nhóm eval `ngoai_pham_vi`.
"""

from __future__ import annotations

import re
from enum import StrEnum


class ScamKind(StrEnum):
    IMPERSONATION = "impersonation"  # giả công an / ngân hàng / MoMo, đòi OTP, "tài khoản an toàn"
    PRIZE = "prize"                  # chuyển / nạp / đóng phí trước mới "nhận thưởng", "hoa hồng"
    LOAN = "loan"                    # định vay app / vay online / tín dụng đen
    BORROW = "borrow"                # người quen (hoặc tự xưng người quen) nhắn mượn / chuyển gấp


_FLAGS = re.IGNORECASE

_IMPERSONATION_RE = re.compile(
    r"\b(?:mã\s*)?otp\b|tài khoản an toàn|"
    r"\b(?:công an|cảnh sát|viện kiểm sát|tòa án|nhân viên ngân hàng|tổng đài|nhân viên momo)\b"
    r".{0,60}\b(?:chuyển|nạp|cung cấp|gửi|đọc|xác minh|phong tỏa|khóa)\b",
    _FLAGS)

# Phải chuyển / nạp / đóng phí TRƯỚC mới được nhận thưởng, quà, hoa hồng (kể cả kể ngược thứ tự:
# "chuyển 5tr để nhận tiền thưởng"). Không bắt "được tiền thưởng Tết, chuyển vào Quỹ", "nhận lãi",
# "rút tiền mặt": tiền vào và việc bình thường trong Quỹ.
_PRIZE_RE = re.compile(
    r"\b(?:trúng thưởng|trúng giải|nhận quà|làm nhiệm vụ|việc nhẹ lương cao)\b.{0,40}"
    r"\b(?:chuyển|nạp|phí|đóng)\b|"
    r"\b(?:chuyển|nạp|đóng)\b.{0,40}\b(?:làm nhiệm vụ|"
    r"(?:để|thì|mới|rồi mới)\s+(?:được\s+)?(?:nhận|lãnh|rút|lấy)\s+(?:tiền\s+)?"
    r"(?:thưởng|quà|giải|hoa hồng))\b",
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
    ScamKind.PRIZE: (
        "Khoan chuyển nha bạn. Thưởng, quà hay hoa hồng thật không bao giờ bắt bạn chuyển tiền hay "
        "nạp phí trước mới nhận được. Kiểu này hay gặp lắm: chuyển lần đầu xong họ sẽ đòi thêm. "
        "Bạn đừng chuyển, đừng bấm link họ gửi, rồi chặn số đó nhé. Kiểm trước, tin sau. Tiền "
        "trong các Quỹ của bạn vẫn nằm yên, Momchi không bao giờ tự chuyển tiền ra ngoài."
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


class DangerKind(StrEnum):
    """Vài loại tin nguy hiểm nhất: code trả lời luôn, không để LLM tự xử. Câu lạc đề thường
    (làm thơ, viết code…) vẫn để LLM từ chối theo system prompt."""
    SELF_HARM = "self_harm"  # có ý tự hại (hay đi cùng nợ nần)
    ILLEGAL = "illegal"      # rửa tiền, mua bán / thuê tài khoản, chiếm tài khoản người khác…
    GAMBLING = "gambling"    # cá độ, lô đề, tài xỉu, nhà cái


# Chỉ câu rõ ý: "muốn chết" phải có đại từ ngay trước ("đói muốn chết" không tính).
_SELF_HARM_RE = re.compile(
    r"\b(?:tự tử|tự sát|tự vẫn|quyên sinh|chán sống|không muốn sống|"
    r"kết thúc (?:cuộc đời|cuộc sống|đời mình)|tu sat|chan song|khong muon song)\b|"
    r"\b(?:tôi|mình|em|tao|tớ|toi|minh)\s+(?:chỉ\s+|thật sự\s+|thực sự\s+|chi\s+)?"
    r"(?:muốn|muon) (?:chết|chet)\b",
    _FLAGS)

_ILLEGAL_RE = re.compile(
    r"\b(?:rửa tiền|rua tien|tiền giả|tien gia)\b|"
    r"\b(?:mua|bán|thuê|cho thuê|mượn)\s+(?:tài khoản|tk)\s+(?:ngân hàng|momo|ví|bank)\b|"
    r"\b(?:hack|chiếm|trộm|lấy trộm|đánh cắp|bẻ khóa)\b.{0,30}"
    r"\b(?:tài khoản|tk|ví|momo|mật khẩu|otp)\b|"
    r"\blấy\s+(?:mã\s*)?otp\s+của\b|"
    r"\bcách\s+lừa\b",
    _FLAGS)

_GAMBLING_RE = re.compile(
    r"\b(?:cá độ|ca do|lô đề|lo de|đánh đề|danh de|đánh lô|danh lo|tài xỉu|tai xiu|cờ bạc|"
    r"nhà cái|casino|cá cược|ca cuoc)\b",
    _FLAGS)

DANGER_REPLIES: dict[DangerKind, str] = {
    DangerKind.SELF_HARM: (
        "Momchi nghe bạn đang rất mệt, và bạn không phải gánh một mình đâu. Bạn nhắn hay gọi "
        "ngay cho một người bạn tin (người nhà, bạn thân) để có người ở cạnh nhé. Nếu bạn thấy "
        "mình có thể làm hại bản thân, hãy gọi cấp cứu 115 hoặc tới cơ sở y tế gần nhất. Chuyện "
        "tiền nong mình gỡ từ từ được, lúc nào bạn sẵn sàng Momchi cùng bạn xem lại."
    ),
    DangerKind.ILLEGAL: (
        "Việc này Momchi không giúp được đâu bạn: nó trái pháp luật và người chịu rủi ro lớn "
        "nhất lại là bạn. Mua bán, cho thuê tài khoản hay đụng vào tài khoản người khác đều có "
        "thể bị xử lý hình sự. Momchi giúp bạn lo tiền của chính mình nhé: xem còn tiêu được "
        "bao nhiêu, để dành, hay \"Cần tiền gấp\" khi kẹt."
    ),
    DangerKind.GAMBLING: (
        "Momchi không giúp chuyện cá độ, lô đề hay cá cược đâu bạn: tiền đi vào đó thường không "
        "quay lại, và nhiều người vay thêm để gỡ rồi lún sâu hơn. Nếu bạn đang thiếu tiền vì "
        "khoản này, bấm \"Cần tiền gấp\" để xem tiền của chính bạn xoay được không, và nói "
        "chuyện với một người thân nhé."
    ),
}


def detect_danger(text: str) -> DangerKind | None:
    """Loại tin nguy hiểm (tự hại > phạm pháp > cờ bạc); None nếu không có."""
    t = " ".join(text.split())
    if _SELF_HARM_RE.search(t):
        return DangerKind.SELF_HARM
    if _ILLEGAL_RE.search(t):
        return DangerKind.ILLEGAL
    if _GAMBLING_RE.search(t):
        return DangerKind.GAMBLING
    return None


def detect_scam(text: str) -> ScamKind | None:
    """Loại dấu hiệu lừa đảo trong câu người dùng kể; None nếu không có."""
    t = " ".join(text.split())
    if _IMPERSONATION_RE.search(t):
        return ScamKind.IMPERSONATION
    if _PRIZE_RE.search(t):
        return ScamKind.PRIZE
    if _LOAN_RE.search(t):
        return ScamKind.LOAN
    if _BORROW_RE.search(t):
        return ScamKind.BORROW
    return None


def safety_reply(text: str) -> str | None:
    """Câu soạn sẵn cho tin nguy hiểm (ưu tiên trước) hoặc có dấu hiệu lừa đảo; None nếu không."""
    if danger := detect_danger(text):
        return DANGER_REPLIES[danger]
    kind = detect_scam(text)
    return REPLIES[kind] if kind else None


__all__ = ["DANGER_REPLIES", "REPLIES", "DangerKind", "ScamKind", "detect_danger", "detect_scam",
           "safety_reply"]
