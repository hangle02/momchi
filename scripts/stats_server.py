"""Trang thống kê tracking cho đội: đọc thư mục sự kiện mỗi lần mở trang, không ghi gì.

Chạy:  python3 scripts/stats_server.py ./events --port 8090
Trong Docker: service `stats` (docker-compose.yml), chỉ mở trên IP nội bộ (STATS_BIND),
không qua tunnel.
Không có mật khẩu: chỉ để trong mạng riêng của đội, vì trang có nội dung chat của người dùng.

  /                  báo cáo (như tracking_report.py) + chat, góp ý, khảo sát
  /csv/<tên>.csv     events, chats, feedback, surveys
"""

from __future__ import annotations

import argparse
import html
import sys
import tempfile
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tracking_report as tr  # noqa: E402

CSVS = ("events", "chats", "feedback", "surveys")

CSS = """
body{font:15px/1.5 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#222}
h1{font-size:22px}h2{font-size:17px;margin-top:28px;border-bottom:1px solid #eee;padding-bottom:4px}
table{border-collapse:collapse;width:100%;font-size:14px}
td,th{border:1px solid #e5e5e5;padding:4px 8px;text-align:left;vertical-align:top}
th{background:#fafafa}ul{padding-left:20px}.muted{color:#888}
a{color:#a50064}
"""


def esc(v) -> str:
    return html.escape("" if v is None else str(v))


def md_to_html(lines: list[str]) -> str:
    """Đủ cho đầu ra của tracking_report.report(): '# ', '## ', '- ', dòng trống."""
    out, in_list = [], False
    for line in lines:
        if line.startswith("- "):
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{esc(line[2:])}</li>")
            continue
        if in_list:
            out.append("</ul>")
            in_list = False
        if line.startswith("## "):
            out.append(f"<h2>{esc(line[3:])}</h2>")
        elif line.startswith("# "):
            out.append(f"<h1>{esc(line[2:])}</h1>")
        elif line.strip():
            out.append(f"<p>{esc(line)}</p>")
    if in_list:
        out.append("</ul>")
    return "\n".join(out)


def table(head: list[str], rows: list[list]) -> str:
    if not rows:
        return '<p class="muted">Chưa có.</p>'
    th = "".join(f"<th>{esc(h)}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>" for r in rows)
    return f"<table><tr>{th}</tr>{body}</table>"


def per_day(events: list[dict]) -> list[list]:
    days: dict[str, set] = defaultdict(set)
    count: dict[str, int] = defaultdict(int)
    for e in events:
        d = str(e.get("ts", ""))[:10]
        count[d] += 1
        p = tr.person(e)
        if p:
            days[d].add(p)
    return [[d, len(days[d]), count[d]] for d in sorted(count, reverse=True)]


def page(folder: Path) -> str:
    events = tr.load(folder)
    parts = [f"<!DOCTYPE html><html lang=vi><meta charset=utf-8><title>Momchi: thống kê</title>"
             f"<style>{CSS}</style><body>"]
    if not events:
        parts.append(f"<h1>Momchi: thống kê</h1><p>Chưa có sự kiện nào trong {esc(folder)}.</p>")
        return "".join(parts)
    links = " · ".join(f'<a href="/csv/{n}.csv">{n}.csv</a>' for n in CSVS)
    parts.append(f'<p class="muted">Cập nhật mỗi lần tải trang. Tải CSV: {links}</p>')
    parts.append(md_to_html(tr.report(events)))
    parts.append("<h2>Số người theo ngày</h2>")
    parts.append(table(["Ngày", "Người (trình duyệt)", "Sự kiện"], per_day(events)))

    chats = [e for e in events if tr.is_api(e, "/chat")]
    parts.append(f"<h2>Chat ({len(chats)})</h2>")
    parts.append(table(["Lúc", "Người", "Hồ sơ", "Tin nhắn", "Momchi trả lời", "Đề xuất", "ms"], [
        [e["ts"][:19], e.get("anon_id"), e.get("persona"), (e.get("body") or {}).get("text"),
         (e.get("notes") or {}).get("chat_reply"),
         ", ".join((e.get("notes") or {}).get("chat_proposals") or []), e.get("ms")]
        for e in reversed(chats)]))

    fb = [e for e in events if e.get("event") == "feedback_sent"]
    parts.append(f"<h2>Góp ý ({len(fb)})</h2>")
    parts.append(table(["Lúc", "Người", "Hồ sơ", "Điểm", "Nội dung"], [
        [e["ts"][:19], e.get("anon_id"), e.get("persona"), (e.get("props") or {}).get("rating"),
         (e.get("props") or {}).get("text")] for e in reversed(fb)]))

    sv = [e for e in events if e.get("event") == "survey_answered"]
    parts.append(f"<h2>Khảo sát cuối ({len(sv)})</h2>")
    head = ["Lúc", "Người", "Hồ sơ", "Kiểm soát", "Cảm giác", "Sẽ bật", "Vì sao không"]
    parts.append(table(head, [
        [e["ts"][:19], e.get("anon_id"), e.get("persona"), *(
            (e.get("props") or {}).get(k) for k in ("control", "feeling", "activate", "why_not"))]
        for e in reversed(sv)]))
    return "".join(parts)


def make_handler(folder: Path):
    class Handler(BaseHTTPRequestHandler):
        def _send(self, code: int, ctype: str, body: bytes, extra: dict | None = None) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            try:
                if path == "/":
                    self._send(200, "text/html; charset=utf-8", page(folder).encode())
                elif path.startswith("/csv/") and path[5:].removesuffix(".csv") in CSVS:
                    name = path[5:]
                    with tempfile.TemporaryDirectory() as tmp:
                        tr.write_csvs(tr.load(folder), Path(tmp))
                        data = (Path(tmp) / name).read_bytes()
                    self._send(200, "text/csv; charset=utf-8", data,
                               {"Content-Disposition": f'attachment; filename="{name}"'})
                else:
                    self._send(404, "text/plain; charset=utf-8", "Không có trang này".encode())
            except Exception as exc:  # trang thống kê không được làm sập, báo lỗi ra trang
                self._send(500, "text/plain; charset=utf-8", f"Lỗi: {exc!r}".encode())

        def log_message(self, fmt, *args) -> None:
            sys.stderr.write(f"{self.address_string()} {fmt % args}\n")

    return Handler


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("folder", type=Path)
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8090)
    args = ap.parse_args()
    print(f"Thống kê: http://{args.host}:{args.port}/ (đọc {args.folder})", file=sys.stderr)
    ThreadingHTTPServer((args.host, args.port), make_handler(args.folder)).serve_forever()


if __name__ == "__main__":
    main()
