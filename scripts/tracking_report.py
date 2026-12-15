"""Đọc sự kiện tracking (docs/tracking-plan.md) và in báo cáo: số người, phễu, H1–H7, độ trễ AI, lỗi.

Lấy dữ liệu từ server:   docker compose cp api:/data/events ./events-$(date +%F)
Chạy:                    python3 scripts/tracking_report.py ./events-2026-12-20 [--out ./bao-cao]

Chỉ dùng thư viện chuẩn. `--out` ghi thêm events.csv, chats.csv, feedback.csv, surveys.csv để đội đọc.
Lưu ý: file sự kiện có nội dung chat của người dùng: không đưa lên chỗ công khai.
"""

from __future__ import annotations

import argparse
import csv
import json
import statistics
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path


def load(folder: Path) -> list[dict]:
    events = []
    for f in sorted(folder.glob("*.jsonl")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            try:
                events.append(json.loads(line))
            except ValueError:
                print(f"  bỏ dòng hỏng {f.name}:{n}", file=sys.stderr)
    events.sort(key=lambda e: e.get("ts", ""))
    return events


def person(e: dict) -> str | None:
    """Một người = một trình duyệt (anon_id); thiếu thì dùng user (uid_hash)."""
    return e.get("anon_id") or e.get("uid_hash")


def ts(e: dict) -> datetime:
    return datetime.fromisoformat(e["ts"])


def pct(a: int, b: int) -> str:
    return f"{a}/{b} ({round(100 * a / b)}%)" if b else "0/0"


def pctl(values: list[float], q: float) -> int:
    if not values:
        return 0
    s = sorted(values)
    return round(s[min(len(s) - 1, int(q * len(s)))])


def is_api(e: dict, route_end: str, method: str = "POST", ok: bool = True) -> bool:
    return (e.get("event") == "api" and e.get("method") == method
            and str(e.get("route", "")).endswith(route_end)
            and (not ok or 200 <= int(e.get("status", 0)) < 300))


def fund_key(f: dict) -> tuple:
    return (f.get("type"), f.get("name"))


# Phần quy tắc chung do app tự tính lại khi người dùng sửa thẻ khác: không tính là một lần sửa.
_DERIVED = {"keep_in_wallet"}
_PER_FUND = ("allocations", "fill_to")  # quy tắc chia tiền về: tách phần của từng Quỹ


def _rule_card(rule: dict) -> str | None:
    """Thẻ Quỹ hiện quy tắc này (như `ruleFundId` ở frontend/src/lib/ruleSentence.ts)."""
    for k in ("fund_id", "to_fund", "from_fund", "top_up_from"):
        if rule.get(k):
            return rule[k]
    return None


def _cards(funds: list[dict], rules: list[dict]) -> dict:
    """Mỗi thẻ Quỹ (theo id) -> những gì người dùng sửa được trên thẻ đó."""
    cards: dict = {f["id"]: {"fund": [f.get("type"), f.get("name"), f.get("target"),
                                      sorted(f.get("categories") or [])], "rules": [], "split": []}
                   for f in funds}
    for r in rules:
        if any(k in r for k in _PER_FUND):
            for k in _PER_FUND:
                for fid, v in (r.get(k) or {}).items():
                    card = cards.setdefault(fid, {"fund": None, "rules": [], "split": []})
                    card["split"].append((k, v))
            continue
        key = _rule_card(r) or f"rule:{r.get('type')}"
        body = json.dumps({k: v for k, v in r.items() if k not in _DERIVED},
                          sort_keys=True, ensure_ascii=False)
        cards.setdefault(key, {"fund": None, "rules": [], "split": []})["rules"].append(body)
    for c in cards.values():
        c["rules"].sort()
        c["split"].sort()
    return cards


def plan_edits(proposed: list[dict], approved: list[dict],
               proposed_rules: list[dict] | None = None,
               approved_rules: list[dict] | None = None) -> int:
    """Số thẻ Quỹ người dùng đổi so với đề xuất (H1): thêm, xóa, đổi tên / mục tiêu / danh mục,
    sửa quy tắc trên thẻ, sửa số tiền mỗi tháng.

    Sự kiện cũ (trước khi ghi id Quỹ và quy tắc) chỉ so được Quỹ: lượt sửa quy tắc bị bỏ sót, nên
    `report` đếm riêng các lượt này. Sửa số tiền một Quỹ làm app tự bù / bớt ở Quỹ Dự phòng: phần
    tự bù đó không tính thêm một thẻ.
    """
    if proposed_rules is None or approved_rules is None or not all(
            "id" in f for f in [*proposed, *approved]):
        p = {fund_key(f): f for f in proposed}
        a = {fund_key(f): f for f in approved}
        changed = sum(1 for k in p.keys() & a.keys()
                      if (p[k].get("target"), sorted(p[k].get("categories") or []))
                      != (a[k].get("target"), sorted(a[k].get("categories") or [])))
        return changed + len(p.keys() - a.keys()) + len(a.keys() - p.keys())
    p, a = _cards(proposed, proposed_rules), _cards(approved, approved_rules)
    edited = {k for k in p.keys() | a.keys() if p.get(k) != a.get(k)}
    buffers = {f["id"] for f in [*proposed, *approved] if f.get("type") == "buffer"}
    split_only = {k for k in edited & buffers
                  if p.get(k, {}).get("fund") == a.get(k, {}).get("fund")
                  and p.get(k, {}).get("rules") == a.get(k, {}).get("rules")}
    if edited - buffers:  # Quỹ Dự phòng chỉ đổi phần chia vì Quỹ khác được sửa
        edited -= split_only
    return len(edited)


def report(events: list[dict]) -> list[str]:
    out: list[str] = []
    w = out.append
    people: dict[str, list[dict]] = defaultdict(list)
    for e in events:
        if (p := person(e)) is not None:
            people[p].append(e)
    days = sorted({e["ts"][:10] for e in events})
    w(f"# Báo cáo tracking Momchi ({days[0] if days else '?'} → {days[-1] if days else '?'})")
    w("")
    w(f"- Sự kiện: {len(events)}, người (trình duyệt): {len(people)}")
    personas = Counter(next((e.get("persona") for e in es if e.get("persona")), "chưa chọn")
                       for es in people.values())
    w(f"- Theo hồ sơ: {dict(personas)}")
    kinds = Counter(next((e.get("user_kind") for e in es if e.get("user_kind")), "chưa rõ")
                    for es in people.values())
    w(f"- Theo loại: {dict(kinds)}")
    back = sum(1 for es in people.values() if len({e['ts'][:10] for e in es}) >= 2)
    w(f"- Quay lại vào ngày khác: {pct(back, len(people))}")

    # ---- Phễu ----
    steps = [
        ("Mở app", lambda e: True),
        ("Có kế hoạch", lambda e: is_api(e, "/plan")),
        ("Duyệt kế hoạch", lambda e: is_api(e, "/plan/approve")),
        ("Thanh toán thử", lambda e: is_api(e, "/simulate-payment")),
        ("Hỏi Momchi (chat)", lambda e: is_api(e, "/chat")),
        ("Mở Cần tiền gấp", lambda e: is_api(e, "/rescue")),
        ("Kiểm trước khi chuyển", lambda e: is_api(e, "/transfer-check")),
    ]
    w("")
    w("## Phễu (số người đã làm bước đó ít nhất một lần)")
    for name, pred in steps:
        n = sum(1 for es in people.values() if any(pred(e) for e in es))
        w(f"- {name}: {pct(n, len(people))}")

    # ---- H1, H2 ----
    w("")
    w("## H1 tin kế hoạch, H2 tự trừ đúng Quỹ")
    approvals = 0
    small_edits = 0
    full = full_small = 0  # lượt duyệt so được cả quy tắc
    auto_route = 0
    edits_hist: Counter = Counter()
    sources: Counter = Counter()
    for es in people.values():
        last_plan = None
        for e in es:
            notes = e.get("notes") or {}
            if is_api(e, "/plan") and notes.get("plan_funds") is not None:
                last_plan = (notes["plan_funds"], notes.get("plan_rules"))
                sources[notes.get("plan_source", "?")] += 1
            if is_api(e, "/plan/approve") and notes.get("approved_funds") is not None:
                approvals += 1
                if last_plan is not None:
                    n = plan_edits(last_plan[0], notes["approved_funds"],
                                   last_plan[1], notes.get("approved_rules"))
                    edits_hist[n] += 1
                    small_edits += n <= 1
                    if last_plan[1] is not None and notes.get("approved_rules") is not None:
                        full += 1
                        full_small += n <= 1
                auto = notes.get("autonomy") or {}
                level = (auto.get("per_action") or {}).get("payment_routing", "auto_notify")
                auto_route += (not auto.get("paused")) and level == "auto_notify"
    compared = sum(edits_hist.values())
    w(f"- Lượt duyệt kế hoạch: {approvals}")
    w(f"- H1 sửa tối đa 1 thẻ: {pct(small_edits, compared)} (phân bố số thẻ sửa: "
      f"{dict(sorted(edits_hist.items()))})")
    w(f"  - Trong đó so đủ cả quy tắc: {pct(full_small, full)}; "
      f"{compared - full} lượt cũ chỉ so được Quỹ (bỏ sót sửa quy tắc)")
    w(f"- H2 bật tự trừ đúng Quỹ khi duyệt: {pct(auto_route, approvals)} "
      "(màn duyệt chưa có lựa chọn, `oneTapApproval` luôn gửi bật: số này chỉ đo mặc định)")
    w(f"- Nguồn kế hoạch: {dict(sources)}")

    # ---- H3, H6 ----
    w("")
    w("## H3 ứng cứu, H6 chốt chặn chuyển tiền")
    offered = [e for e in events if is_api(e, "/rescue")]
    confirmed = [e for e in events if e.get("event") == "api" and "/rescue" in e.get("route", "")
                 and e.get("route", "").endswith("/confirm") and e.get("status") == 200]
    w(f"- Mở ứng cứu: {len(offered)}, xác nhận: {len(confirmed)} "
      f"({pct(len({person(e) for e in confirmed}), len({person(e) for e in offered}))} người)")
    caution = 0
    went_on = 0
    for es in people.values():
        for i, e in enumerate(es):
            if is_api(e, "/transfer-check") and (e.get("notes") or {}).get("transfer_level") == "caution":
                caution += 1
                limit = ts(e) + timedelta(minutes=10)
                went_on += any(is_api(x, "/funds/transfer") or is_api(x, "/simulate-payment")
                               for x in es[i + 1:] if ts(x) <= limit)
    w(f"- Thẻ cảnh báo chuyển tiền hiện: {caution}, vẫn chuyển / trả trong 10 phút: "
      f"{pct(went_on, caution)}")

    # ---- Khảo sát ----
    w("")
    w("## Khảo sát cuối (H4, H5, H7)")
    answers = [e["props"] for e in events
               if e.get("event") == "survey_answered" and (e.get("props") or {}).get("survey") == "final"]
    shown = len({person(e) for e in events if e.get("event") == "survey_shown"})
    w(f"- Trả lời: {len(answers)} (đã hiện cho {shown} người)")
    if answers:
        control = [a["control"] for a in answers if isinstance(a.get("control"), int)]
        activate = [a["activate"] for a in answers if isinstance(a.get("activate"), int)]
        feeling = Counter(a.get("feeling") for a in answers)
        w(f"- H4 điểm kiểm soát (1–5): TB {statistics.mean(control):.1f}, phân bố "
          f"{dict(sorted(Counter(control).items()))}")
        w(f"- H5 được chăm sóc: {pct(feeling.get('cared', 0), len(answers))}, bị quản lý: "
          f"{feeling.get('managed', 0)}")
        w(f"- H7 sẽ bật (4–5/5): {pct(sum(v >= 4 for v in activate), len(activate))}")
        for a in answers:
            if a.get("why_not"):
                w(f"  - Lý do chưa bật: {a['why_not']}")

    # ---- AI ----
    w("")
    w("## AI (model local)")
    by_label: dict[str, list[dict]] = defaultdict(list)
    for e in events:
        for c in e.get("llm") or []:
            by_label[c.get("label") or "?"].append(c)
    for label, calls in sorted(by_label.items()):
        ms = [c["ms"] for c in calls if c.get("ms") is not None]
        errors = sum(1 for c in calls if not c.get("ok"))
        w(f"- {label}: {len(calls)} lượt, p50 {pctl(ms, 0.5)} ms, p95 {pctl(ms, 0.95)} ms, "
          f"lỗi {pct(errors, len(calls))}")
    slow = [e for e in events if e.get("event") == "api" and e.get("llm")]
    for route, es in sorted(_group(slow, "route").items()):
        ms = [e["ms"] for e in es]
        w(f"- Request {route}: p50 {pctl(ms, 0.5)} ms, p95 {pctl(ms, 0.95)} ms ({len(es)} lượt)")

    # ---- Lỗi ----
    w("")
    w("## Lỗi")
    api = [e for e in events if e.get("event") == "api"]
    errs = Counter((e["route"], e["status"]) for e in api if int(e.get("status", 0)) >= 400)
    for (route, status), n in errs.most_common(10):
        w(f"- {status} {route}: {n}")
    for msg, n in Counter((e.get("props") or {}).get("message") for e in events
                          if e.get("event") == "client_error").most_common(5):
        w(f"- Lỗi giao diện: {msg} ({n})")

    # ---- Màn hình ----
    w("")
    w("## Màn hình")
    times: dict[str, list[int]] = defaultdict(list)
    for e in events:
        if e.get("event") == "screen_time":
            p = e.get("props") or {}
            times[str(p.get("screen"))].append(int(p.get("ms_visible") or 0))
    for screen, ms in sorted(times.items(), key=lambda kv: -statistics.median(kv[1]))[:12]:
        w(f"- {screen}: trung vị {round(statistics.median(ms) / 1000)} s ({len(ms)} lượt)")
    last = Counter(next((e["props"].get("screen") for e in reversed(es)
                         if e.get("event") == "screen_view" and e.get("props")), None)
                   for es in people.values())
    w(f"- Màn cuối cùng trước khi rời app: {dict(last.most_common(8))}")

    clicks = Counter(((e.get("props") or {}).get("screen"), (e.get("props") or {}).get("label"))
                     for e in events if e.get("event") == "ui_click")
    w("")
    w(f"## Nút bấm: {sum(clicks.values())} lượt")
    for (screen, label), n in clicks.most_common(20):
        w(f"- {screen} · {label or '(không tên)'}: {n}")

    fb = [e for e in events if e.get("event") == "feedback_sent"]
    w("")
    w(f"## Góp ý: {len(fb)}")
    for e in fb:
        p = e.get("props") or {}
        w(f"- [{p.get('rating') or '-'}/5] {p.get('text') or ''}")
    return out


def _group(events: list[dict], key: str) -> dict[str, list[dict]]:
    g: dict[str, list[dict]] = defaultdict(list)
    for e in events:
        g[str(e.get(key))].append(e)
    return g


def write_csvs(events: list[dict], out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    base = ["ts", "event", "anon_id", "session", "user_kind", "persona", "uid_hash"]
    with open(out / "events.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow([*base, "route", "method", "status", "ms", "detail"])
        for e in events:
            detail = e.get("props") if e.get("event") != "api" else e.get("notes")
            wr.writerow([*(e.get(k) for k in base), e.get("route"), e.get("method"),
                         e.get("status"), e.get("ms"),
                         json.dumps(detail, ensure_ascii=False) if detail else ""])
    with open(out / "chats.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow(["ts", "anon_id", "persona", "ms", "text", "reply", "proposals"])
        for e in events:
            if is_api(e, "/chat"):
                n = e.get("notes") or {}
                wr.writerow([e["ts"], e.get("anon_id"), e.get("persona"), e.get("ms"),
                             (e.get("body") or {}).get("text"), n.get("chat_reply"),
                             ",".join(n.get("chat_proposals") or [])])
    with open(out / "feedback.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow(["ts", "anon_id", "persona", "rating", "text"])
        for e in events:
            if e.get("event") == "feedback_sent":
                p = e.get("props") or {}
                wr.writerow([e["ts"], e.get("anon_id"), e.get("persona"), p.get("rating"),
                             p.get("text")])
    with open(out / "surveys.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow(["ts", "anon_id", "persona", "control", "feeling", "activate", "why_not"])
        for e in events:
            if e.get("event") == "survey_answered":
                p = e.get("props") or {}
                wr.writerow([e["ts"], e.get("anon_id"), e.get("persona"), p.get("control"),
                             p.get("feeling"), p.get("activate"), p.get("why_not")])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("folder", type=Path, help="thư mục chứa các file YYYY-MM-DD.jsonl")
    ap.add_argument("--out", type=Path, help="ghi thêm báo cáo .md và các file CSV vào đây")
    args = ap.parse_args()
    events = load(args.folder)
    if not events:
        sys.exit(f"Không có sự kiện nào trong {args.folder}")
    lines = report(events)
    print("\n".join(lines))
    if args.out:
        write_csvs(events, args.out)
        (args.out / "bao-cao.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"\nĐã ghi {args.out}/bao-cao.md và các file CSV.", file=sys.stderr)


if __name__ == "__main__":
    main()
