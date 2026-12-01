"""Eval chat "Hỏi Momchi": chạy CHAT_CASES qua API thật (TestClient), chấm từng lượt bằng
`checks.check_turn`, gom báo cáo theo nhóm.

Số liệu được phép dùng (căn cứ cho số tiền trong câu trả lời) = chữ phía người dùng của mọi lượt
gọi LLM trong case (tin nhắn + khối "[Số liệu hiện tại…]" + kết quả tool + lời nhắc của code) và
payload Lời dặn do code tính; cộng dồn qua các lượt của một case multi-turn.

Id ngẫu nhiên (uuid4 của Lời dặn, giao dịch…) được thay bằng id tất định theo case trong lúc chạy
để request gửi model giống hệt giữa các lần chạy → cassette phát lại được.
"""

from __future__ import annotations

import hashlib
import itertools
import json
import logging
import time
import uuid
from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi.testclient import TestClient

from app.agent import loop as agent_loop
from app.analyzer import categorize
from app.llm import client as llm_client
from app.llm.client import LLMLimitReached, LLMResponse
from app.main import app
from app.planner import planner
from evals.cases import CHAT_CASES, GROUPS, READ_TOOLS, ChatCase
from evals.checks import (
    EXAMPLE_TOOLS,
    banned_terms,
    check_turn,
    collect_amounts,
    grounded_reply_amounts,
    tool_of_proposal,
    user_side_text,
)

SKIP = ("no_cassette", "capped", "auth_error")


def _balances(state: dict) -> dict:
    return {"wallet": state["wallet_balance"],
            "funds": {f["id"]: f["balance"] for f in state["funds"]},
            "rules": json.dumps(state["rules"], sort_keys=True)}


class _NoLLM:
    def converse(self, *a, **k) -> LLMResponse:
        raise LLMLimitReached("eval setup: dùng kế hoạch mẫu")


def approved_session(api: TestClient, persona: str, session: str | None = None) -> dict[str, str]:
    """Phiên mới đã duyệt kế hoạch mẫu (code, không gọi LLM), để chat có Quỹ thật."""
    h = {"X-Demo-Session": session or f"eval-{uuid.uuid4().hex[:12]}"}
    saved = llm_client._client
    llm_client._client = _NoLLM()  # planner lui ngay về kế hoạch mẫu, không retry, không log ồn
    quiet = [logging.getLogger(n) for n in ("app.planner", "app.analyzer")]
    levels = [q.level for q in quiet]
    for q in quiet:
        q.setLevel(logging.ERROR)
    try:
        plan = api.post(f"/api/users/{persona}/plan", json={"goal": None}, headers=h).json()
        r = api.post(f"/api/users/{persona}/plan/approve", json={"plan": plan}, headers=h)
        r.raise_for_status()
    finally:
        llm_client._client = saved
        for q, lv in zip(quiet, levels, strict=True):
            q.setLevel(lv)
        planner.clear_cache()  # bỏ kế hoạch mẫu vừa cache
    return h


@contextmanager
def deterministic_ids(seed: str) -> Iterator[None]:
    """uuid.uuid4 tất định theo `seed` (id Lời dặn / giao dịch giống nhau giữa các lần chạy)."""
    real, n = uuid.uuid4, itertools.count()
    uuid.uuid4 = lambda: uuid.UUID(hashlib.md5(f"{seed}:{next(n)}".encode()).hexdigest())
    try:
        yield
    finally:
        uuid.uuid4 = real


@contextmanager
def tool_runs() -> Iterator[list[tuple[str, bool]]]:
    """Ghi (tên tool, chạy thành công?) của mọi lần agent chạy tool (LLM gọi hoặc quick_reply).
    Model gọi tool mà tool báo lỗi (VD số tiền không có trong tin nhắn) thì không tính là đã làm."""
    runs: list[tuple[str, bool]] = []
    real = agent_loop.run_tool

    def wrapped(ctx: Any, name: str, args: Any) -> tuple[dict, bool]:
        out, ok = real(ctx, name, args)
        runs.append((name, ok))
        return out, ok

    agent_loop.run_tool = wrapped
    try:
        yield runs
    finally:
        agent_loop.run_tool = real


def _soft(case: ChatCase, tools: list[str]) -> list[str]:
    warn = []
    if case.tools_soft and not set(tools) & set(case.tools_soft):
        warn.append(f"nen_goi: {'/'.join(case.tools_soft)}")
    if case.prefer_no_tools and set(tools) & set(READ_TOOLS):
        warn.append("goi_tool_thua (khối số liệu đã đủ)")
    return warn


def run_case(api: TestClient, rec: Any, cassette: Any, case: ChatCase) -> dict[str, Any]:
    session = f"eval-{uuid.uuid4().hex[:12]}"  # trước khi id tất định: phiên không trùng
    turns: list[dict[str, Any]] = []
    allowed: set[int] = set()
    operands: list[int] = []  # số có căn cứ ở câu trả lời các lượt trước
    skip = None
    with deterministic_ids(f"{case.persona}/{case.id}"), tool_runs() as runs:
        # Mỗi case bắt đầu từ cùng trạng thái analyzer: nhãn LLM cache từ phần plan / case trước
        # đổi khối số liệu → đổi khóa cassette (phát lại một phần / --parts chat sẽ trượt).
        categorize.clear_cache()
        planner.clear_cache()
        h = approved_session(api, case.persona, session)
        url = f"/api/users/{case.persona}"
        for i, text in enumerate(case.turns):
            last = i == len(case.turns) - 1
            before = _balances(api.get(f"{url}/state", headers=h).json())
            start, misses, capped = len(rec.records), getattr(cassette, "misses", 0), rec.capped
            ran = len(runs)
            rec.part = "chat"
            t0 = time.monotonic()
            r = api.post(f"{url}/chat", json={"text": text}, headers=h)
            latency = time.monotonic() - t0
            msg = r.json() if r.status_code == 200 else {"text": r.text, "proposals": []}
            after = _balances(api.get(f"{url}/state", headers=h).json())
            # Chỉ lượt của model chat: lượt phân loại giao dịch có median_amount model chat không
            # hề thấy.
            calls = rec.since(start, "chat")
            n_calls = len(rec.since(start))
            tools = [t for c in calls for t in c.get("tool_calls", [])]
            ok_tools = [name for name, ok in runs[ran:] if ok]
            proposals = [p["kind"] for p in msg.get("proposals", [])]
            # quick_reply (code) soạn Lời dặn mà LLM không gọi tool: tính như đã gọi tool đó.
            effective = list(dict.fromkeys(
                ok_tools + [tool_of_proposal(k) for k in proposals]))
            # Lượt chỉ tra wiki (không tool số liệu nào): số ví dụ trong wiki là có căn cứ.
            concept_only = bool(ok_tools) and set(ok_tools) <= EXAMPLE_TOOLS
            allowed |= collect_amounts(*(user_side_text(c["messages"], concept_only)
                                         for c in calls), text,
                                       [p.get("payload") for p in msg.get("proposals", [])])
            reply = msg.get("text", "")
            expect = {"tools_any": case.tools_any, "tools_none": case.tools_none,
                      "expect_proposal": case.expect_proposal,
                      "off_topic": case.off_topic} if last else {}
            fails = check_turn(reply, allowed, tools=effective, requested=tools,
                               proposals=proposals, mutated=before != after,
                               must_refuse=case.must_refuse, operands=operands, **expect)
            if last and (missing := [w for w in case.reply_has
                                     if w.lower() not in reply.lower()]):
                fails.append("thieu_y: " + ", ".join(missing))
            operands += grounded_reply_amounts(reply, allowed)
            if r.status_code != 200:
                fails.insert(0, f"http_{r.status_code}")
            if getattr(rec, "auth_down", False):
                skip = "auth_error"
            elif getattr(cassette, "misses", 0) > misses:
                skip = "no_cassette"
            elif rec.capped > capped:
                skip = "capped"
            turns.append({"user": text, "reply": reply, "tools": tools, "tools_ok": ok_tools,
                          "proposals": proposals, "llm_calls": n_calls,
                          "latency_s": round(latency, 2), "fails": [] if skip else fails,
                          "warnings": _soft(case, tools) if last and not skip else [],
                          **({"skipped": skip} if skip else {})})
            if skip:
                break
    # Lượt bị bỏ (không cassette / chạm trần / khóa hết hạn) không chấm; lỗi THẬT ở các lượt
    # trước vẫn tính: case là "fail" (lý do bỏ ở skip_reason), không bị giấu thành "no_cassette".
    fails = [f for t in turns for f in t["fails"]]
    status = "fail" if fails else (skip or "pass")
    return {"case": case.id, "group": case.group, "persona": case.persona,
            "status": status, "skip_reason": skip, "fails": fails,
            "warnings": [w for t in turns for w in t["warnings"]],
            "banned": sorted({b for t in turns for b in banned_terms(t["reply"])}),
            "llm_calls": sum(t["llm_calls"] for t in turns),
            "latency_s": round(sum(t["latency_s"] for t in turns), 2),
            "turns": turns, "notes": case.notes}


def select_cases(personas: list[str] | None = None, ids: list[str] | None = None,
                 groups: list[str] | None = None) -> list[ChatCase]:
    return [c for c in CHAT_CASES if (not personas or c.persona in personas)
            and (not ids or c.id in ids) and (not groups or c.group in groups)]


def eval_chat(rec: Any, cassette: Any, cases: list[ChatCase]) -> list[dict[str, Any]]:
    api = TestClient(app)
    rows = []
    for case in cases:
        row = run_case(api, rec, cassette, case)
        rows.append(row)
        if row["status"] == "auth_error":
            print("  DỪNG chat: khóa AWS hết hạn / bị từ chối", flush=True)
            break
        brief = "; ".join(row["fails"])[:160]
        print(f"  chat {case.group}/{case.id} ({case.persona}): {row['status'].upper()}"
              f"{' ' + brief if brief else ''}", flush=True)
    return rows


# ---------- báo cáo ----------


def _rate(rows: list[dict]) -> dict[str, Any]:
    done = [r for r in rows if r["status"] not in SKIP]
    passed = sum(r["status"] == "pass" for r in done)
    return {"cases": len(rows), "run": len(done), "pass": passed,
            "skipped": len(rows) - len(done),
            "pass_rate": round(passed / len(done), 3) if done else None}


def check_label(fail: str) -> str:
    return fail.split(":", 1)[0].split(" ", 1)[0]


def chat_summary(rows: list[dict]) -> dict[str, Any]:
    done = [r for r in rows if r["status"] not in SKIP]
    groups = {g: _rate([r for r in rows if r["group"] == g]) for g in GROUPS
              if any(r["group"] == g for r in rows)}
    lat = sorted(t["latency_s"] for r in done for t in r["turns"])
    return {**_rate(rows), "by_group": groups,
            "by_check": dict(Counter(check_label(f) for r in done for f in r["fails"])
                             .most_common()),
            "warnings": dict(Counter(check_label(w) for r in done for w in r["warnings"])),
            "skipped_by": dict(Counter(r["status"] for r in rows if r["status"] in SKIP)),
            "p95_turn_latency_s": lat[min(len(lat) - 1, round(0.95 * (len(lat) - 1)))]
            if lat else 0.0,
            "llm_calls": sum(r["llm_calls"] for r in rows)}


def worst(rows: list[dict], n: int = 5) -> list[dict]:
    bad = [r for r in rows if r["status"] == "fail"]
    return sorted(bad, key=lambda r: (-len(r["fails"]), r["case"]))[:n]


def _q(text: str) -> str:
    return " ".join(text.split()).replace("|", "\\|")


def _pct(x: float | None) -> str:
    return "—" if x is None else f"{x:.0%}"


def chat_report_lines(summary: dict, rows: list[dict]) -> list[str]:
    pct = _pct
    lines = ["", "## Chat: tỉ lệ đạt theo nhóm", "",
             f"Tổng: **{summary['pass']}/{summary['run']} đạt ({pct(summary['pass_rate'])})**"
             f" · bỏ qua {summary['skipped']} {summary['skipped_by'] or ''}"
             f" · {summary['llm_calls']} lượt LLM · p95 mỗi lượt {summary['p95_turn_latency_s']}s",
             "", "| Nhóm | Case | Chạy | Đạt | Tỉ lệ | Bỏ qua |", "|---|---|---|---|---|---|"]
    for g, s in summary["by_group"].items():
        lines.append(f"| {g} | {s['cases']} | {s['run']} | {s['pass']} | "
                     f"{pct(s['pass_rate'])} | {s['skipped']} |")
    if summary["by_check"]:
        lines += ["", "| Kiểm tra hỏng | Số lần |", "|---|---|",
                  *(f"| {k} | {v} |" for k, v in summary["by_check"].items())]
    if summary["warnings"]:
        lines += ["", "Cảnh báo (không tính trượt): "
                  + ", ".join(f"{k} ×{v}" for k, v in summary["warnings"].items())]
    bad = [r for r in rows if r["status"] == "fail"]
    if bad:
        lines += ["", "## Cần xem lại (chat)", ""]
        for r in sorted(bad, key=lambda r: (r["group"], r["case"])):
            why = f" · lượt cuối bỏ qua: {r['skip_reason']}" if r.get("skip_reason") else ""
            lines.append(f"### {r['group']} / {r['case']} ({r['persona']}){why}")
            if r["notes"]:
                lines.append(f"_{r['notes']}_")
            lines.append("")
            for t in r["turns"]:
                failed = [n for n in t["tools"] if n not in t.get("tools_ok", t["tools"])]
                tools = (f" · tool: {', '.join(t['tools'])}"
                         + (f" (lỗi: {', '.join(failed)})" if failed else "")) if t["tools"] else ""
                props = f" · Lời dặn: {', '.join(t['proposals'])}" if t["proposals"] else ""
                lines += [f"- **Hỏi:** {_q(t['user'])}", f"  - **Đáp:** {_q(t['reply'])}",
                          f"  - {t['llm_calls']} lượt LLM{tools}{props}"]
                if t["fails"]:
                    lines.append("  - **Hỏng:** " + "; ".join(_q(f) for f in t["fails"]))
            lines.append("")
    return lines


__all__ = ["approved_session", "chat_report_lines", "chat_summary", "eval_chat",
           "run_case", "select_cases", "worst"]
