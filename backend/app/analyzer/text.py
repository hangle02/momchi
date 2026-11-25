"""Tiện ích chữ dùng chung cho analyzer."""

import unicodedata


def norm(text: str) -> str:
    """Chữ thường, bỏ dấu tiếng Việt ("Trả hộ" → "tra ho") để khớp cả mô tả gõ không dấu."""
    text = text.lower().replace("đ", "d")
    return "".join(c for c in unicodedata.normalize("NFD", text)
                   if unicodedata.category(c) != "Mn")
