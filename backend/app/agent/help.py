"""Tra cứu wiki trợ giúp cho tool `search_help` của "Hỏi Momchi".

Nguồn: backend/data/help/*.md (đóng gói cùng Lambda; bản đọc cho người ở docs/wiki/README.md).
Mỗi file có frontmatter `title` + `keywords`, thân chia mục "## <câu hỏi>"; mỗi mục có thể có một
dòng `keywords: …` riêng (viết tắt, cách nói khác) ngay dưới tiêu đề. Tìm bằng từ khóa, không cần
embedding / không tốn LLM.

Điểm của một mục = Σ trọng số trường × điểm khớp từng từ của câu hỏi:
- trường: tiêu đề mục ×3, keywords của mục ×3, thân mục ×1, keywords + title của file ×1 (chỉ để
  phân định khi hòa, vì cùng một giá trị cho mọi mục trong file);
- từ khớp đúng cả dấu được 2, chỉ khớp sau khi bỏ dấu được 1 (người gõ không dấu vẫn tìm được,
  nhưng "dầu" không ngang hàng "đầu", "lãi" không ngang "lại").
Từ dừng so trên chữ CÓ dấu ("vậy" là từ dừng, "vay" thì không). Số tiền được chuẩn hóa
("300.000đ", "300 nghìn" → "300k"). Trả tối đa 2 mục, mỗi mục cắt ≤ 700 ký tự.

`page(slug)`: cả một trang (VD "viet-quy-tac" khi model cần đủ trường JSON của quy tắc), tổng
≤ `PAGE_MAX_CHARS` ký tự.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

HELP_DIR = Path(__file__).resolve().parents[2] / "data" / "help"
MAX_RESULTS = 2
MAX_CHARS = 700
PAGE_MAX_CHARS = 4000
W_HEADING, W_SECTION_KW, W_BODY, W_FILE_KW = 3, 3, 1, 1
EXACT, FOLDED = 2, 1
# So trên chữ thường CÓ dấu. Bản không dấu chỉ thêm khi không lẫn với từ có nghĩa: KHÔNG có
# "vay" (vay tiền), "the" (thẻ), "toi" (tối), "do" (đồ), "de" (đề), "momchi".
STOPWORDS = {
    "là", "gì", "thế", "nào", "có", "không", "của", "mình", "bạn", "tôi", "và", "thì", "sao",
    "làm", "để", "cho", "với", "một", "những", "các", "được", "ở", "à", "ạ", "nhé", "nha", "vậy",
    "hay", "này", "đó", "trong", "về", "khi", "nếu", "ko", "k", "v",
    "la", "gi", "nao", "co", "khong", "cua", "minh", "ban", "va", "thi", "lam", "voi", "mot",
    "nhung", "cac", "duoc", "o", "a", "nhe", "nay", "ve", "neu",
}
_SECTION_KW = re.compile(r"^keywords:(.*)$", re.MULTILINE | re.IGNORECASE)


def fold(text: str) -> str:
    """Chữ thường, bỏ dấu tiếng Việt (đ → d)."""
    text = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def _money(text: str) -> str:
    """Chuẩn hóa số tiền để "300k" khớp "300.000đ" / "300 nghìn"."""
    text = re.sub(r"(\d+)(?:[.,]000){2}(?!\d)\s*(?:vnđ|vnd|đ)?", r"\1tr", text)
    text = re.sub(r"(\d+)[.,]000(?!\d)\s*(?:vnđ|vnd|đ)?", r"\1k", text)
    text = re.sub(r"(\d+)\s*(?:nghìn|ngàn)\b", r"\1k", text)
    return re.sub(r"(\d+)\s*triệu\b", r"\1tr", text)


def _words(text: str) -> list[str]:
    text = _money(unicodedata.normalize("NFC", text.lower()))
    return re.findall(r"[^\W_]+", text)


def tokens(text: str) -> set[str]:
    """Từ không dấu (bỏ từ dừng) — dùng cho test / so khớp thô."""
    return {fold(w) for w in _words(text) if w not in STOPWORDS}


@dataclass(frozen=True)
class Field:
    exact: frozenset[str]
    folded: frozenset[str]

    @classmethod
    def of(cls, text: str) -> Field:
        words = _words(text)
        return cls(frozenset(words), frozenset(fold(w) for w in words))

    def score(self, query: list[tuple[str, str]]) -> int:
        return sum(EXACT if w in self.exact else FOLDED if f in self.folded else 0
                   for w, f in query)


@dataclass(frozen=True)
class Section:
    page: str
    title: str
    heading: str
    body: str
    keywords: frozenset[str]  # keywords của mục + của file (không dấu), để xem / debug
    f_heading: Field
    f_section_kw: Field
    f_body: Field
    f_file_kw: Field


def _parse(path: Path) -> list[Section]:
    raw = path.read_text(encoding="utf-8")
    title, keywords = path.stem, ""
    m = re.match(r"^---\n(.*?)\n---\n", raw, re.DOTALL)
    if m:
        for line in m.group(1).splitlines():
            key, _, value = line.partition(":")
            if key.strip() == "title":
                title = value.strip().strip('"')
            elif key.strip() == "keywords":
                keywords = value
        raw = raw[m.end():]
    file_kw = Field.of(f"{keywords} {title}")
    out = []
    for part in re.split(r"^## ", raw, flags=re.MULTILINE)[1:]:
        heading, _, body = part.partition("\n")
        section_kw = " ".join(k.group(1) for k in _SECTION_KW.finditer(body))
        body = _SECTION_KW.sub("", body).strip()
        out.append(Section(
            page=path.stem, title=title, heading=heading.strip(), body=body,
            keywords=frozenset(tokens(section_kw) | tokens(keywords) | tokens(title)),
            f_heading=Field.of(heading), f_section_kw=Field.of(section_kw), f_body=Field.of(body),
            f_file_kw=file_kw))
    return out


@lru_cache(maxsize=1)
def load(directory: str = str(HELP_DIR)) -> tuple[Section, ...]:
    return tuple(s for p in sorted(Path(directory).glob("*.md")) for s in _parse(p))


def _score(s: Section, q: list[tuple[str, str]]) -> int:
    return (W_HEADING * s.f_heading.score(q) + W_SECTION_KW * s.f_section_kw.score(q)
            + W_BODY * s.f_body.score(q) + W_FILE_KW * s.f_file_kw.score(q))


def search(query: str, sections: tuple[Section, ...] | None = None) -> list[dict]:
    q = sorted({(w, fold(w)) for w in _words(query) if w not in STOPWORDS})
    if not q:
        return []
    scored = []
    for s in sections if sections is not None else load():
        score = _score(s, q)
        if score > 0:
            scored.append((score, s))
    scored.sort(key=lambda x: -x[0])
    return [{"page": s.title, "question": s.heading, "answer": s.body[:MAX_CHARS]}
            for _, s in scored[:MAX_RESULTS]]


def page_names(sections: tuple[Section, ...] | None = None) -> list[str]:
    return list(dict.fromkeys(s.page for s in (sections if sections is not None else load())))


def page(name: str, sections: tuple[Section, ...] | None = None) -> list[dict] | None:
    """Các mục của một trang theo tên file (slug) hoặc tiêu đề trang, không phân biệt dấu. Cắt
    khi tổng vượt PAGE_MAX_CHARS. Không có trang đó → None."""
    key = fold(name.strip()).removesuffix(".md")
    found = [s for s in (sections if sections is not None else load())
             if key in (s.page, fold(s.title))]
    if not found:
        return None
    out, used = [], 0
    for s in found:
        body = s.body[:max(0, PAGE_MAX_CHARS - used - len(s.heading))]
        if not body:
            break
        out.append({"question": s.heading, "answer": body})
        used += len(s.heading) + len(body)
    return out


__all__ = ["HELP_DIR", "Section", "fold", "load", "page", "page_names", "search", "tokens"]
