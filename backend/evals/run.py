"""Eval LLM thật cho Momchi (implementation-plan §10.2): planner, câu chữ rescue, chat.

Chạy từ backend/:
    uv run python -m evals.run --provider mock --runs 1            # miễn phí: thử harness
    uv run python -m evals.run --provider replay --parts chat      # miễn phí: phát lại cassette
    LLM_PROVIDER=bedrock uv run python -m evals.run --yes           # TỐN TIỀN: hỏi chủ dự án trước
    LLM_PROVIDER=bedrock uv run python -m evals.run --yes --parts chat --max-calls 80
    uv run python -m evals.run --provider gemini --yes --parts chat  # TỐN TIỀN (gói trả phí)
    uv run python -m evals.run --provider local --parts chat   # miễn phí: llama-server tự host

Chạy Bedrock thì mọi lượt Converse được ghi vào evals/cassettes/<model>/ (khóa = hash request);
`--provider replay` trả lời từ đó, request không có cassette → case "no_cassette" (bỏ qua).

Mọi lần gọi LLM đi qua `Recorder`: đếm token (kể cả prompt cache), đo thời gian, chặn cứng ở
`--max-calls`. Báo cáo ghi vào docs/eval/<ngày>-<model>.{md,json}.
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from datetime import date, datetime
from pathlib import Path
from typing import Any

from app.analyzer import analyze, label_transactions
from app.config import get_settings
from app.llm import client as llm_client
from app.llm.client import (
    BedrockLLM,
    LLMClient,
    LLMLimitReached,
    LLMResponse,
    LLMUnavailable,
    MockLLM,
)
from app.llm.trace import call_label, prices_for
from app.models import Direction, OnIncomeSplit, PaymentChannel, UserState
from app.planner import planner
from app.planner.prompt import TOOL_NAME as PLAN_TOOL
from app.rules import rescue as R
from app.rules.engine import category_daily_average
from app.rules.routing import suggest_wallet_float
from app.store.personas import persona_transactions
from evals import cassette as C
from evals.cases import PLAN_GOAL
from evals.chat import chat_report_lines, chat_summary, eval_chat, select_cases
from evals.checks import banned_terms, collect_amounts, messages_text, ungrounded_amounts

BACKEND = Path(__file__).resolve().parents[1]
DATA = BACKEND / "data"
OUT_DIR = BACKEND.parent / "docs" / "eval"
PERSONAS = ["sinhvien", "vanphong", "freelancer"]
TODAY = get_settings().demo_today
PLAN_LATENCY_LIMIT_S = 20.0

# Chỉ dùng để ƯỚC TÍNH khi chạy mock (không có token thật): output trung bình theo loại lượt gọi.
MOCK_OUT_TOKENS = {PLAN_TOOL: 1800, R.TOOL_NAME: 500, "chat": 250, "classify_transactions": 300}
WORST_CALL_USD = 0.04  # trần mỗi lượt để in giới hạn trên trước khi chạy thật


price_for = prices_for  # giá chung với AI Lab (app/llm/trace.py)


class Recorder:
    """Bọc client LLM: ghi từng lượt gọi, chặn cứng sau `max_calls` (bên gọi tự fallback)."""

    def __init__(self, inner: LLMClient, max_calls: int, mock: bool) -> None:
        self.inner = inner
        self.max_calls = max_calls
        self.mock = mock
        self.part = ""
        self.records: list[dict[str, Any]] = []
        self.capped = 0  # số lần chặn vì chạm --max-calls
        self.auth_down = False  # khóa AWS hết hạn / sai: dừng eval, không chạy tiếp vô ích

    def converse(self, system, messages, tools=None, max_tokens=None, tool_choice=None):
        label = call_label(tools, tool_choice)
        if self.auth_down:  # khóa đã hỏng: không gọi tiếp (tốn --max-calls, kết quả vô nghĩa)
            raise LLMUnavailable("auth", "evals: khóa AWS đã hỏng ở lượt trước")
        if len(self.records) >= self.max_calls:
            self.capped += 1
            raise LLMLimitReached("evals: chạm --max-calls")
        rec: dict[str, Any] = {
            "part": self.part, "label": label, "messages": list(messages),
            "est_in_tokens": (len(system) + len(json.dumps(messages, ensure_ascii=False))
                              + len(json.dumps(tools or [], ensure_ascii=False))) // 3,
        }
        self.records.append(rec)
        t0 = time.monotonic()
        try:
            resp: LLMResponse = self.inner.converse(system, messages, tools=tools,
                                                    max_tokens=max_tokens, tool_choice=tool_choice)
        except Exception as exc:
            rec.update(latency_s=time.monotonic() - t0, error=f"{type(exc).__name__}: {exc}")
            if isinstance(exc, LLMUnavailable) and exc.reason == "auth":
                self.auth_down = True
            raise
        rec.update(
            latency_s=round(time.monotonic() - t0, 2), stop_reason=resp.stop_reason,
            in_tokens=resp.input_tokens, out_tokens=resp.output_tokens,
            cache_read=resp.cache_read_tokens, cache_write=resp.cache_write_tokens,
            tool_calls=[tc.get("name") for tc in resp.tool_calls], text=resp.text,
        )
        return resp

    def since(self, start: int, label: str | None = None) -> list[dict[str, Any]]:
        return [r for r in self.records[start:] if label is None or r["label"] == label]


def cost(rec: dict[str, Any], prices: tuple[float, float, float, float], mock: bool) -> float:
    p_in, p_out, p_cr, p_cw = prices
    if mock:
        return (rec["est_in_tokens"] * p_in + MOCK_OUT_TOKENS.get(rec["label"], 300) * p_out) / 1e6
    return (rec.get("in_tokens", 0) * p_in + rec.get("out_tokens", 0) * p_out
            + rec.get("cache_read", 0) * p_cr + rec.get("cache_write", 0) * p_cw) / 1e6


# ---------- planner ----------


def _plan_allowed(calls: list[dict], plan_json: dict, income: int) -> set[int]:
    allowed = collect_amounts(*(messages_text(c["messages"]) for c in calls), plan_json)
    for r in plan_json.get("rules", []):
        if r.get("type") == OnIncomeSplit.model_fields["type"].default:
            for ratio in r.get("allocations", {}).values():
                monthly = round(ratio * income)
                allowed |= {monthly, round(monthly / 4.33), round(monthly / 30)}
    return allowed


def eval_plan(rec: Recorder, personas: list[str], runs: int, goal_runs: int) -> list[dict]:
    rows = []
    rec.part = "plan"
    for persona in personas:
        txs = [t for t in persona_transactions(persona) if t.date <= TODAY]
        linked = any(t.direction == Direction.OUT and t.channel == PaymentChannel.LINKED
                     for t in txs)
        wf = suggest_wallet_float(txs) if linked else None
        analysis = analyze(txs, TODAY)  # phân loại merchant lạ cũng qua Recorder (nhãn riêng)
        variants = [(None, runs), (PLAN_GOAL, goal_runs)]
        for goal, n in variants:
            for i in range(n):
                planner.clear_cache()
                start = len(rec.records)
                t0 = time.monotonic()
                res = planner.generate_plan(analysis, TODAY, goal, wf, persona=persona, llm=rec)
                latency = time.monotonic() - t0
                calls = rec.since(start, PLAN_TOOL)
                plan_json = res.plan.model_dump(mode="json")
                texts = [plan_json["summary"], *(f["reason"] for f in plan_json["funds"])]
                allowed = _plan_allowed(calls, plan_json, res.plan.expected_monthly_income)
                rows.append({
                    "persona": persona, "goal": goal, "run": i + 1, "source": res.source,
                    "attempts": res.attempts, "errors": res.errors[:8],
                    "latency_s": round(latency, 2), "llm_calls": len(calls),
                    "funds": [f["fund"]["name"] for f in plan_json["funds"]],
                    "banned": sorted({b for t in texts for b in banned_terms(t)}),
                    "ungrounded": sorted({a for t in texts for a in ungrounded_amounts(t, allowed)})
                    if res.source == "llm" else [],
                    "sample": texts[:3] if res.source == "llm" else [],
                    "wallet_float": wf, "plan": plan_json,
                })
                print(f"  plan {persona} goal={bool(goal)} #{i + 1}: {res.source} "
                      f"attempts={res.attempts} {latency:.1f}s", flush=True)
    return rows


def write_plan_cache(rows: list[dict], model: str) -> list[Path]:
    """Mỗi persona: kế hoạch LLM đầu tiên (không mục tiêu) sạch từ cấm và số liệu bịa."""
    from app.models import Plan

    written = []
    for persona in dict.fromkeys(r["persona"] for r in rows):
        best = next((r for r in rows if r["persona"] == persona and r["goal"] is None
                     and r["source"] == "llm" and not r["banned"] and not r["ungrounded"]), None)
        if best is None:
            print(f"  {persona}: không có kế hoạch LLM đủ sạch để lưu")
            continue
        written.append(planner.save_plan(persona, Plan.model_validate(best["plan"]), TODAY,
                                         best["wallet_float"], model))
    return written


# ---------- phân loại (bộ eval khó, data/eval/messy.json) ----------


def eval_categorize(rec: Recorder) -> list[dict]:
    """Từ khóa thuần vs từ khóa + LLM trên tập giữ riêng (không chỉnh từ khóa theo tập này)."""
    from app.analyzer import categorize as C
    from app.models import Transaction

    rec.part = "categorize"
    data = json.loads((DATA / "eval" / "messy.json").read_text("utf-8"))
    txs = [Transaction(**t) for t in data["transactions"]]
    gold = {k: v["category"] for k, v in data["labels"].items()}
    kw = {t.id: C.classify(t) for t in txs}
    C.clear_cache()
    start = len(rec.records)
    t0 = time.monotonic()
    labeled, uncertain = C.categorize(txs, llm=rec)
    latency = time.monotonic() - t0
    final = {t.id: t.category.value for t in labeled}
    n = len(txs)
    confident_wrong = [i for i, (c, conf) in kw.items()
                       if conf >= C.CONFIRM_THRESHOLD and c.value != gold[i]]
    wrong = [{"merchant": t.merchant, "desc": t.raw_desc, "gold": gold[t.id],
              "got": final[t.id]} for t in txs if final[t.id] != gold[t.id]]
    row = {
        "n": n, "keyword_acc": round(sum(c.value == gold[i] for i, (c, _) in kw.items()) / n, 3),
        "final_acc": round(sum(final[i] == gold[i] for i in final) / n, 3),
        "sent_to_llm": sum(conf < C.CONFIRM_THRESHOLD for _, conf in kw.values()),
        "still_uncertain": len(uncertain), "keyword_confident_wrong": len(confident_wrong),
        "llm_calls": len(rec.since(start)), "latency_s": round(latency, 2),
        "wrong": list({(w["merchant"], w["desc"]): w for w in wrong}.values())[:25],
    }
    print(f"  categorize: từ khóa {row['keyword_acc']:.1%} → +LLM {row['final_acc']:.1%} "
          f"({row['llm_calls']} lượt)", flush=True)
    return [row]


# ---------- rescue ----------


def eval_rescue(rec: Recorder, personas: list[str], runs: int) -> list[dict]:
    rows = []
    rec.part = "rescue"
    for persona in personas:
        data = json.loads((DATA / "personas" / f"{persona}.json").read_text("utf-8"))
        sc = data["rescue_scenario"]
        day = date.fromisoformat(sc["date"])
        state = UserState.model_validate_json(
            (DATA / "fixtures" / persona / "state-rescue.json").read_text("utf-8"))
        txs = [t for t in persona_transactions(persona) if t.date <= day]
        labeled, _ = label_transactions(txs, day)
        analysis = analyze(txs, day)
        base = R.plan_rescue(state, analysis, sc["amount"], sc["reason"], sc["is_need"], day,
                             plan_id=f"eval-{persona}",
                             daily_by_category=category_daily_average(labeled, day))
        for i in range(runs):
            R.clear_cache()
            start = len(rec.records)
            t0 = time.monotonic()
            out, n = R.write_texts(base, state, llm=rec)
            latency = time.monotonic() - t0
            calls = rec.since(start, R.TOOL_NAME)
            changed = (out.summary, out.question) != (base.summary, base.question)
            texts = [out.question or "", out.summary or "",
                     *(s.message or "" for s in out.sources)]
            allowed = collect_amounts(*(messages_text(c["messages"]) for c in calls))
            rows.append({
                "persona": persona, "run": i + 1, "llm_calls": n,
                "source": "llm" if changed else "template", "latency_s": round(latency, 2),
                "banned": sorted({b for t in texts for b in banned_terms(t)}),
                "ungrounded": sorted({a for t in texts for a in ungrounded_amounts(t, allowed)})
                if changed else [],
                "sample": [t for t in texts if t][:3] if changed else [],
            })
            print(f"  rescue {persona} #{i + 1}: {'llm' if changed else 'template'} "
                  f"calls={n} {latency:.1f}s", flush=True)
    return rows


# ---------- báo cáo ----------


def _p95(xs: list[float]) -> float:
    if not xs:
        return 0.0
    xs = sorted(xs)
    return xs[min(len(xs) - 1, round(0.95 * (len(xs) - 1)))]


def summarize(rec: Recorder, model: str, results: dict[str, list[dict]]) -> dict:
    prices = price_for(model)
    by_label: dict[str, dict] = {}
    for r in rec.records:
        s = by_label.setdefault(r["label"], {"calls": 0, "usd": 0.0, "in": 0, "out": 0,
                                             "cache_read": 0, "cache_write": 0, "errors": 0})
        s["calls"] += 1
        s["usd"] += cost(r, prices, rec.mock)
        s["in"] += r.get("in_tokens", 0) or (r["est_in_tokens"] if rec.mock else 0)
        s["out"] += r.get("out_tokens", 0)
        s["cache_read"] += r.get("cache_read", 0)
        s["cache_write"] += r.get("cache_write", 0)
        s["errors"] += "error" in r
    out: dict[str, Any] = {
        "model": model, "mock": rec.mock, "at": datetime.now().isoformat(timespec="seconds"),
        "total_calls": len(rec.records),
        "total_usd": round(sum(s["usd"] for s in by_label.values()), 4),
        "by_label": {k: {**v, "usd": round(v["usd"], 4),
                         "usd_per_call": round(v["usd"] / v["calls"], 5)}
                     for k, v in by_label.items()},
        "errors": [r["error"] for r in rec.records if "error" in r][:10],
    }
    if rows := results.get("plan"):
        ok = [r for r in rows if r["source"] == "llm"]
        out["plan"] = {
            "runs": len(rows), "llm_pass_rate": round(len(ok) / len(rows), 3),
            "mean_attempts_when_pass": round(statistics.mean(r["attempts"] for r in ok), 2)
            if ok else None,
            "p95_latency_s": _p95([r["latency_s"] for r in rows]),
            "over_latency_limit": sum(r["latency_s"] > PLAN_LATENCY_LIMIT_S for r in rows),
            "with_banned": sum(bool(r["banned"]) for r in rows),
            "with_ungrounded": sum(bool(r["ungrounded"]) for r in rows),
        }
    if rows := results.get("rescue"):
        out["rescue"] = {
            "runs": len(rows),
            "llm_rate": round(sum(r["source"] == "llm" for r in rows) / len(rows), 3),
            "with_banned": sum(bool(r["banned"]) for r in rows),
            "with_ungrounded": sum(bool(r["ungrounded"]) for r in rows),
        }
    if rows := results.get("categorize"):
        out["categorize"] = {k: v for k, v in rows[0].items() if k != "wrong"}
    if rows := results.get("chat"):
        out["chat"] = chat_summary(rows)
    # Một phiên demo điển hình: 1 kế hoạch + 1 rescue + 5 tin chat (+ phân loại lúc khởi động).
    cost_estimate = demo_session_usd(out["by_label"], results)
    if cost_estimate is not None:
        out["usd_per_demo_session"] = cost_estimate
    return out


def demo_session_usd(by_label: dict[str, dict], results: dict[str, list[dict]]) -> float | None:
    """1 kế hoạch + 1 rescue + 5 tin chat. Thiếu một phần → None (không coi phần đó là miễn phí).
    Kế hoạch lấy từ cache không tính vào mẫu chia: không gọi LLM thì không đo được giá."""
    per_req = {}
    for part, label in (("plan", PLAN_TOOL), ("rescue", R.TOOL_NAME), ("chat", "chat")):
        rows = results.get(part) or []
        if part == "plan":
            rows = [r for r in rows if r.get("source") != "cache"]
        lab = by_label.get(label)
        if not rows or not lab:
            return None
        n = sum(len(r["turns"]) for r in rows) if part == "chat" else len(rows)
        per_req[part] = lab["usd"] / n
    return round(per_req["plan"] + per_req["rescue"] + 5 * per_req["chat"], 4)


def write_report(summary: dict, results: dict[str, list[dict]], out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    tag = "mock" if summary["mock"] else summary["model"].split(".")[-1].split(":")[0]
    if set(results) == {"chat"}:
        tag += "-chat"
    if summary.get("replay"):
        tag += "-replay"
    stem = out_dir / f"{date.today().isoformat()}-{tag}"
    stem.with_suffix(".json").write_text(json.dumps({"summary": summary, "results": results},
                                                    ensure_ascii=False, indent=1), "utf-8")
    mock_note = (" (MOCK, chi phí là ước tính)" if summary["mock"] else
                 " (REPLAY từ cassette: không tốn tiền, chi phí là của lần ghi)"
                 if summary.get("replay") else "")
    lines = [f"# Eval LLM — {summary['model']}{mock_note}",
             "", f"- Thời điểm: {summary['at']}",
             f"- Tổng lượt gọi: {summary['total_calls']} · chi phí: ${summary['total_usd']}",
             f"- Ước tính / phiên demo (1 kế hoạch + 1 rescue + 5 tin chat): "
             f"${summary.get('usd_per_demo_session', '—')}", "",
             "| Loại lượt gọi | Lượt | $ | $/lượt | in | out | cache read | cache write | lỗi |",
             "|---|---|---|---|---|---|---|---|---|"]
    for k, v in summary["by_label"].items():
        lines.append(f"| {k} | {v['calls']} | {v['usd']} | {v['usd_per_call']} | {v['in']} | "
                     f"{v['out']} | {v['cache_read']} | {v['cache_write']} | {v['errors']} |")
    if summary.get("cassette"):
        lines.insert(4, f"- Cassette: {summary['cassette']}")
    if auth := summary.get("auth_error"):
        lines.insert(4, "- **Khóa AWS hết hạn / bị từ chối**: số liệu các phần sau KHÔNG phản ánh "
                     "model (partial = hỏng giữa chừng, skipped = không chạy): "
                     + ", ".join(f"{k} {v}" for k, v in auth.items()))
    for part in ("categorize", "plan", "rescue"):
        if part in summary:
            lines += ["", f"## {part}", "", "```json",
                      json.dumps(summary[part], ensure_ascii=False, indent=1), "```"]
    if wrong := (results.get("categorize") or [{}])[0].get("wrong"):
        lines += ["", "## Phân loại sai (bộ messy)", "", "| merchant | mô tả | đúng | ra |",
                  "|---|---|---|---|",
                  *(f"| {w['merchant']} | {w['desc']} | {w['gold']} | {w['got']} |" for w in wrong)]
    if "chat" in summary:
        lines += chat_report_lines(summary["chat"], results["chat"])
    flagged = [(p, r) for p, rows in results.items() if p in ("plan", "rescue") for r in rows
               if r.get("banned") or r.get("ungrounded") or r.get("fails")
               or (p == "plan" and r["source"] != "llm")]
    if flagged:
        lines += ["", "## Cần xem lại", ""]
        for part, r in flagged[:40]:
            who = f"{r['persona']}/{r.get('case') or r.get('goal') or r.get('run')}"
            detail = {k: r[k] for k in ("source", "errors", "fails", "banned", "ungrounded",
                                        "reply", "sample") if r.get(k)}
            lines.append(f"- **{part} {who}**: `{json.dumps(detail, ensure_ascii=False)[:600]}`")
    if summary["errors"]:
        lines += ["", "## Lỗi gọi LLM", "", *(f"- `{e[:300]}`" for e in summary["errors"])]
    stem.with_suffix(".md").write_text("\n".join(lines) + "\n", "utf-8")
    return stem


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--parts", default="categorize,plan,rescue,chat")
    ap.add_argument("--personas", default=",".join(PERSONAS))
    ap.add_argument("--runs", type=int, default=3,
                    help="số lần chạy planner (không mục tiêu) / rescue")
    ap.add_argument("--goal-runs", type=int, default=1, help="số lần chạy planner có mục tiêu")
    ap.add_argument("--max-calls", type=int, default=120, help="chặn cứng tổng lượt gọi LLM")
    ap.add_argument("--provider", choices=["mock", "bedrock", "gemini", "local", "replay"],
                    default=get_settings().llm_provider)
    ap.add_argument("--model", default=None, help="model id (replay: thư mục cassette)")
    ap.add_argument("--cassettes", type=Path, default=C.ROOT,
                    help="thư mục gốc cassette (mặc định evals/cassettes)")
    ap.add_argument("--no-record", action="store_true", help="Bedrock: không ghi cassette")
    ap.add_argument("--cases", default="", help="chat: chỉ chạy các case id (phẩy)")
    ap.add_argument("--groups", default="", help="chat: chỉ chạy các nhóm (phẩy)")
    ap.add_argument("--yes", action="store_true", help="xác nhận chạy Bedrock (tốn tiền)")
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--write-plan-cache", action="store_true",
                    help="lưu kế hoạch LLM tốt nhất (không mục tiêu) vào data/plan_cache/")
    args = ap.parse_args(argv)

    parts = [p for p in args.parts.split(",") if p]
    personas = [p for p in args.personas.split(",") if p]
    s = get_settings()
    mock = args.provider == "mock"
    replay = args.provider == "replay"
    gemini = args.provider == "gemini"
    local = args.provider == "local"
    if local and args.write_plan_cache:
        print("Không dùng --write-plan-cache với --provider local: kế hoạch đã lưu là của "
              "model Nova, không ghi đè bằng model local.", file=sys.stderr)
        return 2
    model = "mock" if mock else (args.model or (
        s.gemini_model if gemini else s.local_llm_model if local else s.bedrock_model_id))
    cases = select_cases(personas, [c for c in args.cases.split(",") if c],
                         [g for g in args.groups.split(",") if g])
    planned = {"categorize": 15, "plan": len(personas) * (args.runs + args.goal_runs) * 3,
               "rescue": len(personas) * args.runs * 2,
               "chat": sum(len(c.turns) for c in cases) * 3}
    worst = min(args.max_calls, sum(planned[p] for p in parts if p in planned))
    print(f"Model: {model} · phần: {parts} · persona: {personas}")
    print(f"Tối đa {worst} lượt gọi (--max-calls {args.max_calls}) · trần chi phí ≈ "
          f"${worst * WORST_CALL_USD:.2f} (thực tế thường thấp hơn nhiều)")
    if not mock and not replay and not local and not args.yes:
        print("Chưa chạy: thêm --yes để xác nhận gọi AI thật (tốn tiền thật).")
        return 2

    tape: C.CassetteLLM | None = None
    inner: LLMClient
    if mock:
        inner = MockLLM()
    elif replay:
        inner = tape = C.CassetteLLM(C.model_dir(model, args.cassettes))
    else:
        if local:
            from app.llm.local import LocalLLM

            # Không bọc FallbackLLM: eval phải đo đúng model local.
            try:
                inner = LocalLLM(s.local_llm_base_url, model, s.llm_max_tokens,
                                 api_key=s.local_llm_api_key, timeout_s=s.local_llm_timeout_s)
            except LLMUnavailable as exc:
                print(f"Chưa chạy: {exc}", file=sys.stderr)
                return 2
        elif gemini:
            from app.llm.gemini import GeminiLLM

            inner = GeminiLLM(s.gemini_api_key, model, s.llm_max_tokens,
                              thinking_level=s.gemini_thinking_level,
                              min_output_tokens=s.gemini_min_output_tokens)
        else:
            inner = BedrockLLM(model, s.bedrock_region, s.llm_max_tokens,
                               prompt_cache=s.llm_prompt_cache)
        if not args.no_record:
            inner = tape = C.CassetteLLM(C.model_dir(model, args.cassettes), inner)
    rec = Recorder(inner, args.max_calls, mock)
    saved = llm_client._client
    llm_client._client = rec  # đường gọi qua get_llm() (phân loại, route chat) cũng được ghi
    results: dict[str, list[dict]] = {}
    # Phần nào chạy lúc / sau khi khóa AWS hỏng: kết quả không phản ánh model → đánh dấu.
    auth_parts: dict[str, str] = {}
    runners = {
        "categorize": lambda: eval_categorize(rec),
        "plan": lambda: eval_plan(rec, personas, args.runs, args.goal_runs),
        "rescue": lambda: eval_rescue(rec, personas, args.runs),
        "chat": lambda: eval_chat(rec, tape, cases),
    }
    try:
        for part in [p for p in runners if p in parts]:
            if rec.auth_down:
                auth_parts[part] = "skipped"
                print(f"  BỎ QUA {part}: khóa AWS hết hạn / bị từ chối", flush=True)
                continue
            results[part] = runners[part]()
            if rec.auth_down:
                auth_parts[part] = "partial"
    finally:
        llm_client._client = saved
    if args.write_plan_cache and not mock and not replay:
        for path in write_plan_cache(results.get("plan", []), model):
            print(f"  đã lưu {path.relative_to(BACKEND)}")
    summary = summarize(rec, model, results)
    if auth_parts:
        summary["auth_error"] = auth_parts
        for part, how in auth_parts.items():
            if part in summary:
                summary[part]["auth_error"] = how
    if tape is not None:
        summary["replay"] = replay
        summary["cassette"] = {"dir": str(tape.root.relative_to(BACKEND))
                               if tape.root.is_relative_to(BACKEND) else str(tape.root),
                               "hits": tape.hits, "misses": tape.misses, "writes": tape.writes}
    stem = write_report(summary, results, args.out)
    if rec.auth_down:
        print("\nDỪNG: khóa AWS hết hạn / bị từ chối (ExpiredToken…). Dán khóa mới vào "
              "~/.aws/credentials rồi chạy lại; cassette đã ghi được vẫn giữ.")
    print(f"\nTổng {summary['total_calls']} lượt · ${summary['total_usd']}"
          f"{' (ước tính)' if mock else ' (phát lại, không tốn tiền)' if replay else ''}"
          f" · báo cáo: {stem}.md")
    return 3 if rec.auth_down else 0


if __name__ == "__main__":
    sys.exit(main())
