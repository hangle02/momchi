"""Prompt + tool cho planner. Input cho LLM là TÓM TẮT do code tính (PlanContext) và bản nháp của
code, không gửi danh sách giao dịch."""

from __future__ import annotations

import copy
import json
from typing import Any

from app.models import FundType, Plan
from app.planner.context import PlanContext
from app.planner.fallback import FUND_META, WEEKDAYS, restock_monthly
from app.planner.validator import MAX_FUNDS, MIN_FUNDS

TOOL_NAME = "submit_plan"

SYSTEM_PROMPT = f"""Bạn là Momchi, trợ lý tài chính cá nhân chạy trên Quỹ MoMo, giọng "mẹ tâm lý": \
ấm áp, ngắn gọn, đồng cảm, không cằn nhằn, không phán xét. Xưng "Momchi", gọi người dùng là "bạn". \
Dùng chữ "Quỹ", không dùng "Hũ".

Việc của bạn: đề xuất kế hoạch {MIN_FUNDS}–{MAX_FUNDS} Quỹ MoMo + quy tắc cho người dùng, \
rồi gọi tool {TOOL_NAME} đúng một lần với kế hoạch đó (JSON đúng schema).

Nguyên tắc bắt buộc:
- Chỉ dùng số liệu được cung cấp trong tin nhắn. Không bịa số, không bịa khoản chi,
  không đoán tên món hàng.
- Không tư vấn đầu tư, chứng khoán, tiền ảo. Không gợi ý vay hay trả sau.
- Quy tắc chỉ chuyển tiền giữa các Quỹ của người dùng; người dùng là người duyệt.
- Không chia đều tiền ăn theo ngày; nhu cầu tính theo nhịp chi thật (VD đi chợ mỗi tuần).
- Không thêm daily_allowance trừ khi dữ liệu ghi "thich_han_muc_ngay": true.
- Chỉ thêm Quỹ Mục tiêu khi dữ liệu ghi "muon_quy_muc_tieu": true.
- Mỗi Quỹ có "reason" 1–3 câu tiếng Việt, trích số liệu của chính người dùng
  (VD "Tiền trọ 2,8tr ngày 5").
  Viết số tiền kiểu "2,8tr", "350k". "summary" 1–2 câu.
- Dùng id Quỹ chuẩn khi phù hợp: {", ".join(FUND_META)}.
- "Bản nháp" do code tính đã thỏa mọi ràng buộc. Bạn giữ cấu trúc nếu không có lý do đổi; điều chỉnh
  theo mục tiêu của người dùng (VD thêm Quỹ Mục tiêu loại goal có target/deadline lấy từ lời
  người dùng)
  và viết lại reason/summary cho tự nhiên. Mọi thay đổi vẫn phải thỏa ràng buộc.
- Số dư Quỹ, Sinh lời và thu nhập/tháng do code đặt: không cần gửi.

Ràng buộc luôn có (code sẽ kiểm tra):
- {MIN_FUNDS}–{MAX_FUNDS} Quỹ, id duy nhất, chữ thường và '-', không dùng 'vi'.
- Đúng 1 Quỹ type buffer (Quỹ Dự phòng), categories rỗng, chỉ dùng qua 'Cần tiền gấp'.
- Chỉ Quỹ spending/bills có categories; mỗi danh mục thuộc tối đa 1 Quỹ.
- Có đúng 1 on_income_split; tổng allocations ≤ 1; không số âm; mọi fund_id tồn tại.
- Quỹ bills KHÔNG có allocation: code tự đặt on_income_split.fill_to cho nó bằng tiền nhà \
+ hóa đơn dự đoán một tháng (mỗi khoản về chỉ bù tới mức đó, không dồn thừa). \
allocations là tỉ lệ của phần thu nhập còn lại sau khi bù Quỹ bills.
- Mọi khoản định kỳ thuộc một Quỹ.
- bill_reserve trỏ Quỹ bills; goal_contribution trỏ Quỹ goal; restock_reserve trỏ Quỹ spending."""

# Trường code ghi đè sau khi LLM trả lời (`_normalize`, `post_policies`) hoặc chỉ người dùng đặt
# (khóa): bỏ khỏi schema và bản nháp cho gọn. `expected_monthly_income` do `_parse` điền sẵn.
CODE_FUND_FIELDS = ("balance", "interest_on", "ai_locked", "saving_lock")
CODE_RULE_FIELDS = ("expires_on", "instant_topup")  # quy tắc tạm / tính năng đề xuất: không do LLM
CODE_PLAN_FIELDS = ("expected_monthly_income",)
_DROP = {"Fund": CODE_FUND_FIELDS, "Plan": CODE_PLAN_FIELDS}
_SKIP_KEYS = {"title", "description", "default", "discriminator"}


def _compact(node, defs: dict, owner: str = ""):
    """Bung `$ref`, bỏ title/description/default, `Optional[X]` → X (không bắt buộc thì bỏ trống),
    bỏ trường code ghi đè. Ra schema phẳng cho Converse, Gemini và grammar của llama.cpp."""
    if isinstance(node, list):
        return [_compact(x, defs) for x in node]
    if not isinstance(node, dict):
        return node
    if "$ref" in node:
        name = node["$ref"].rsplit("/", 1)[-1]
        return _compact(defs[name], defs, name)
    opts = node.get("anyOf")
    if opts and len(opts) == 2 and {"type": "null"} in opts:
        return _compact(next(o for o in opts if o != {"type": "null"}), defs)
    out: dict = {}
    if "const" in node.get("properties", {}).get("type", {}):  # quy tắc: discriminator bắt buộc
        node = {**node, "required": ["type", *node.get("required", [])]}
    for k, v in node.items():
        if k in _SKIP_KEYS or k == "$defs":
            continue
        if k == "oneOf":
            k = "anyOf"
        if k == "properties":
            is_rule = "const" in v.get("type", {})
            drop = _DROP.get(owner, CODE_RULE_FIELDS if is_rule else ())
            v = {f: _compact(sub, defs) for f, sub in v.items() if f not in drop}
        elif k == "required":
            v = [f for f in v if f not in _DROP.get(owner, ())]
        else:
            v = _compact(v, defs)
        out[k] = v
    return out


# Quy tắc/tùy chọn chỉ người dùng tự lập qua chat, planner không đề xuất (giữ schema planner
# như cũ, nên plan cache và cassette eval vẫn hợp lệ). Chu kỳ cất tiền thừa do code đặt sau
# validator (`sweep_period.py`, mặc định cuối tháng), nên LLM chọn gì cũng được.
CHAT_ONLY_RULES = ("sweep_surplus",)
CHAT_ONLY_PERIODS = ("monthly",)


def _planner_rules(schema: dict) -> dict:
    items = schema["properties"]["rules"]["items"]
    opts = [o for o in items["anyOf"]
            if o["properties"]["type"]["const"] not in CHAT_ONLY_RULES]
    for o in opts:
        period = o["properties"].get("period")
        if period and "enum" in period:
            period["enum"] = [p for p in period["enum"] if p not in CHAT_ONLY_PERIODS]
    items["anyOf"] = opts
    return schema


def plan_schema() -> dict:
    """Schema gọn của `Plan` chỉ cho planner (bản đầy đủ ~10k ký tự, phần lớn là $defs/mô tả)."""
    full = Plan.model_json_schema()
    return _planner_rules(_compact(full, full.get("$defs", {}), "Plan"))


_PLAN_TOOL = {"toolSpec": {
    "name": TOOL_NAME,
    "description": "Nộp kế hoạch Quỹ (Plan) cho Momchi. Gọi đúng một lần.",
    "inputSchema": {"json": plan_schema()},
}}


def plan_tool() -> dict:
    return copy.deepcopy(_PLAN_TOOL)


# Nova Lite hay nộp `funds: [{}, {}, …]` hoặc quên "reason" ở Quỹ cuối. Bung `$ref` trong schema
# ĐẦY ĐỦ đã thử và tệ hơn (3/18 đúng ngay lần đầu so với 11/18); câu nhắc này đo được 30/36 (29/11).
# Schema gọn (`plan_schema`, đã bung $ref) chưa đo lại với AI thật.
ITEM_SHAPE = ('Mỗi phần tử của "funds" phải điền đủ, KHÔNG để {}. Dạng: {"fund": {"id": "...", '
              '"name": "...", "type": "...", "categories": [...]}, "reason": "..."}. Chép đủ từ '
              'bản nháp rồi viết lại reason. Quỹ nào cũng phải có "reason", kể cả Quỹ cuối cùng.')


def constraints(ctx: PlanContext) -> list[str]:
    """Ràng buộc theo số liệu của người dùng; phần cố định nằm trong SYSTEM_PROMPT."""
    out = [
        f"Danh mục chi chính {[c.value for c in ctx.main_categories]} mỗi cái thuộc đúng 1 Quỹ.",
        f"Quỹ Dự phòng nhận ≥ {max(1, ctx.unexpected_monthly)}/tháng "
        "(allocation × phần thu nhập còn lại sau khi bù Quỹ bills).",
        f"Đúng 1 wallet_float target = {ctx.wallet_float}, top_up_from là Quỹ spending; đúng 1 "
        f"sweep_leftover keep_in_wallet = {ctx.wallet_float}, to_fund là Quỹ saving/buffer/goal.",
    ]
    if ctx.income_type != "regular":
        out.append("Thu nhập không đều: giữ on_income_split.fill_to của bản nháp (mức sàn bù trước "
                   "khi chia %, thứ tự: chi thiết yếu → hóa đơn → đồ dùng); chỉ trỏ Quỹ "
                   "spending/bills.")
    if ctx.cycles:
        out.append("Mỗi chu kỳ mua có restock_reserve với đúng expected_amount/next_date/"
                   "interval_days ở 'chu_ky_mua', fund_id là Quỹ chứa danh mục đó.")
    if ctx.wants_daily:
        out.append("Có thể thêm daily_allowance: amount × 30 ≤ allocation[from_fund] × phần "
                   "thu nhập còn lại sau khi bù Quỹ bills.")
    if not ctx.goal_fund:
        out.append("Người dùng chưa nói mục tiêu để dành: KHÔNG thêm Quỹ Mục tiêu (type goal) "
                   "và không thêm goal_contribution.")
    return out


def _weekday(i: int | None) -> str | None:
    return WEEKDAYS[i] if i is not None else None


def facts(ctx: PlanContext) -> dict:
    return {
        "hom_nay": ctx.today.isoformat(),
        "thu_nhap": {
            "trung_binh_thang": ctx.income, "loai": ctx.income_type,
            "thap_nhat": ctx.income_min, "cao_nhat": ctx.income_max,
            "lan_chac_chan_tiep_theo": (
                {"ngay": ctx.next_certain_income.date.isoformat(),
                 "so_tien": ctx.next_certain_income.amount,
                 "nguon": ctx.next_certain_income.source}
                if ctx.next_certain_income else None),
        },
        "so_thang_du_lieu": ctx.months,
        "khoan_dinh_ky": [{"ten": r.merchant, "so_tien": r.amount, "ngay": r.day_of_month,
                          "danh_muc": r.category.value} for r in ctx.recurring],
        "chi_trung_binh_thang_theo_danh_muc": {
            c.value: v for c, v in sorted(ctx.spend_avg.items(), key=lambda kv: -kv[1])},
        "nhip_chi": [{"danh_muc": r.category.value, "kieu": r.cadence,
                      "chi_le_moi_ngay": r.daily_baseline, "dot_lon": r.typical_lump,
                      "thu_dot_lon": _weekday(r.lump_weekday)} for r in ctx.rhythms],
        "chu_ky_mua": [{"cua_hang": c.merchant, "danh_muc": c.category.value,
                        "interval_days": c.interval_days, "expected_amount": c.typical_amount,
                        "next_date": c.next_date.isoformat(), "lan_cuoi": c.last_date.isoformat()}
                       for c in ctx.cycles],
        "tien_chu_ky_mua_moi_thang": restock_monthly(ctx),
        "chi_bat_thuong": {
            "so_khoan": len(ctx.unexpected), "tong": sum(t.amount for t in ctx.unexpected),
            "trung_binh_thang": ctx.unexpected_monthly,
            "cac_khoan": [{"ten": t.merchant, "so_tien": t.amount, "ngay": t.date.isoformat()}
                          for t in sorted(ctx.unexpected, key=lambda t: -t.amount)[:3]],
        },
        "muc_tieu_du_phong_goi_y": ctx.buffer_target,
        "vi_dem": ctx.wallet_float,
        "ban_be_con_no": ctx.receivables_total,
        "thich_han_muc_ngay": ctx.wants_daily,
        "han_muc_ngay_user_noi": ctx.daily_amount,
        "muon_quy_muc_tieu": ctx.goal_fund,
    }


SOURCE_DECLARED = ("code ước tính từ câu trả lời của người dùng mới, chưa có lịch sử thanh "
                   "toán thật; "
                   "không viết \"N tháng qua\", hãy nói \"theo câu trả lời của bạn\"")



def _source(ctx: PlanContext) -> str:
    if ctx.observed_days:
        return source_blended(ctx.observed_days)
    return SOURCE_DECLARED if ctx.declared else "do code tính từ lịch sử thanh toán"


def source_blended(days: int) -> str:
    """Tài khoản thật đã trộn dữ liệu tự ghi (planner/blend.py). Chuỗi riêng: khóa cassette eval
    của khách/demo và tài khoản chưa trộn không đổi."""
    return (f"code ước tính từ câu trả lời của người dùng mới, trộn với {days} ngày người dùng tự "
            "ghi chi tiêu (chi hằng ngày); không viết \"N tháng qua\", hãy nói \"theo câu trả "
            f"lời và {days} ngày bạn ghi lại\"")


def _dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def draft_payload(draft: Plan) -> dict:
    """Bản nháp gửi LLM: bỏ trường code ghi đè (CODE_*_FIELDS), mục tiêu Quỹ bills (`_fill_bills`
    đặt lại) và giá trị mặc định của quy tắc (giữ `type`)."""
    funds = []
    for item in draft.funds:
        fund = item.fund.model_dump(mode="json", exclude_none=True, exclude=set(CODE_FUND_FIELDS))
        if item.fund.type == FundType.BILLS:
            fund.pop("target", None)
        funds.append({"fund": fund, "reason": item.reason})
    rules = [{"type": r.type, **r.model_dump(mode="json", exclude_defaults=True,
                                             exclude=set(CODE_RULE_FIELDS))}
             for r in draft.rules]
    return {"summary": draft.summary, "funds": funds, "rules": rules}


def user_message(ctx: PlanContext, draft: Plan) -> str:
    goal = ctx.goal or "(không có)"
    return (
        f"Mục tiêu của người dùng: {goal}\n\n"
        f"Dữ liệu ({_source(ctx)}):\n"
        f"{_dumps(facts(ctx))}\n\n"
        "Ràng buộc riêng (code sẽ kiểm tra):\n" + "\n".join(f"- {c}" for c in constraints(ctx)) +
        f"\n\nBản nháp của code:\n{_dumps(draft_payload(draft))}\n\n"
        f"{ITEM_SHAPE}\n"
        f"Hãy gọi {TOOL_NAME} với kế hoạch cuối cùng."
    )


def retry_message(errors: list[str]) -> str:
    return ("Kế hoạch chưa hợp lệ:\n" + "\n".join(f"- {e}" for e in errors) +
            f"\nSửa đúng các lỗi trên và gọi lại {TOOL_NAME} với toàn bộ kế hoạch.")
