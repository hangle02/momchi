// Cần tiền gấp (spec rescue-chat-permissions R1, design.md §7D). Thuần: mọi con số của phương án
// do backend tính (rules/rescue.py); ở đây chỉ tách nguồn, áp thanh kéo để hiển thị và dựng body.
import { addDays, daysBetween } from "./coverage";
import { apiDetailLines, apiStatus } from "./errors";
import { formatShortDate, formatShortVND } from "./format";
import type { Fund, Persona, RescuePlan, RescueRequest, RescueSource, UserState } from "./types";
import { WALLET_ID } from "./types";
import { lockedOn } from "./savingLock";
import { heldTotal } from "./holds";

/** "Hôm nay" mặc định của demo (backend Settings.demo_today). */
export const DEMO_TODAY = "2026-11-02";

/** "1,5tr" / "1.5 triệu" / "500k" / "1.500.000" / "1500000" → VND; null nếu không đọc được. */
export function parseAmount(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "").replace(/đồng|vnd|đ/g, "");
  if (!t) return null;
  const m = t.match(/^(\d+(?:[.,]\d+)?)(tr|triệu|trieu|m|k|nghìn|nghin|ngàn)?$/);
  if (m) {
    const unit = m[2];
    if (unit) {
      const n = Number(m[1].replace(",", "."));
      const mul = unit === "k" || unit.startsWith("ngh") || unit === "ngàn" ? 1_000 : 1_000_000;
      return Number.isFinite(n) && n > 0 ? Math.round(n * mul) : null;
    }
  }
  // Số có dấu chấm/phẩy ngăn cách hàng nghìn: 1.500.000 / 1,500,000.
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    return n > 0 ? n : null;
  }
  return null;
}

export function layer1Sources(plan: RescuePlan): RescueSource[] {
  return plan.sources.filter((s) => s.kind === "fund" && !!s.fund_id);
}

export function layer2Sources(plan: RescuePlan): RescueSource[] {
  return plan.sources.filter((s) => s.kind !== "fund");
}

/** Số tiền ban đầu của các nguồn lớp 1 (fund_id → số tiền). */
export function initialValues(plan: RescuePlan): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of layer1Sources(plan)) out[s.fund_id!] = (out[s.fund_id!] ?? 0) + s.amount;
  return out;
}

/** Mức tối đa của thanh kéo: `maxAmount` của backend (Quỹ Nhà = phần được ứng, Quỹ thiết yếu =
 *  phần dư sau tiền ăn tối thiểu), không thì số dư hiện có; không bao giờ quá số dư. 0 nếu Quỹ khóa
 *  với Momchi, hoặc khoản "muốn" mà nguồn là Quỹ Nhà. Khoản "muốn" chỉ kéo được phần Quỹ Dự phòng
 *  vượt mức dự phòng (mirror `confirm_rescue` / `buffer_surplus` của backend, quá thì 422). */
export function sliderMax(
  fundId: string,
  state: Pick<UserState, "funds" | "wallet_balance"> & Partial<Pick<UserState, "holds">>,
  isNeed: boolean,
  maxAmount?: number | null,
): number {
  const cap = (balance: number) => {
    const b = Math.max(0, balance);
    return maxAmount != null ? Math.min(b, Math.max(0, maxAmount)) : b;
  };
  // Tiền đã gom đang giữ cho khoản khác thì không rút lại được (mirror `free_wallet`).
  if (fundId === WALLET_ID) return cap(state.wallet_balance - heldTotal({ holds: state.holds }));
  const f = state.funds.find((x) => x.id === fundId);
  if (!f || f.ai_locked || lockedOn(f)) return 0;
  if (!isNeed && f.type === "bills") return 0;
  if (!isNeed && f.type === "buffer") {
    const surplus = f.target ? Math.max(0, f.balance - f.target) : 0;
    return Math.min(cap(f.balance), surplus);
  }
  return cap(f.balance);
}

/** Body `adjustments`: chỉ các nguồn người dùng đã đổi so với phương án. */
export function adjustmentsOf(
  plan: RescuePlan,
  values: Record<string, number>,
): Record<string, number> {
  const base = initialValues(plan);
  const out: Record<string, number> = {};
  for (const [fid, v] of Object.entries(values)) {
    if ((base[fid] ?? 0) !== v) out[fid] = Math.max(0, Math.round(v));
  }
  return out;
}

/** Tiền ăn tới lần có tiền kế tiếp còn thiếu sau khoản cần chi (mirror `food_deficit`). Momchi
 *  không gom thêm phần này, chỉ báo trước. */
export function foodShort(plan: Pick<RescuePlan, "need" | "gap">): number {
  return Math.max(0, (plan.gap ?? 0) - plan.need);
}

export interface Gathered {
  total: number;
  /** Số cần gom = đúng khoản cần chi. Không gom thêm tiền ăn (gap − need): backend chỉ báo trước. */
  target: number;
  shortfall: number;
}

/** Tổng đã gom theo thanh kéo và phần còn thiếu (mirror `_adjusted` của backend). */
export function gathered(plan: RescuePlan, values: Record<string, number>): Gathered {
  const total = Object.values(values).reduce((s, v) => s + Math.max(0, v), 0);
  const target = plan.need;
  return { total, target, shortfall: Math.max(0, target - total) };
}

export interface RepayItem {
  fundId: string;
  fundName: string;
  amount: number;
  repayBy: string;
  daysLeft: number;
}

/** Lịch hoàn trả: mỗi khoản ứng của phương án, số tiền theo thanh kéo (0 thì bỏ). */
export function repaySchedule(
  plan: RescuePlan,
  values: Record<string, number>,
  funds: Pick<Fund, "id" | "name">[],
  today: string,
): RepayItem[] {
  return plan.advances
    .map((a) => ({
      fundId: a.from_fund,
      fundName: funds.find((f) => f.id === a.from_fund)?.name ?? a.from_fund,
      amount: values[a.from_fund] ?? a.amount,
      repayBy: a.repay_by,
      daysLeft: daysBetween(today, a.repay_by),
    }))
    .filter((r) => r.amount > 0)
    .sort((x, y) => x.repayBy.localeCompare(y.repayBy));
}

/** Tình huống mẫu của persona → body POST /rescue (không gửi on_date: backend dùng "hôm nay"). */
export function scenarioRequest(persona: Pick<Persona, "rescue_scenario">): RescueRequest | null {
  const s = persona.rescue_scenario;
  if (!s) return null;
  return { amount: s.amount, reason: s.reason, is_need: s.is_need };
}

/** 1 câu kết luận (Progressive Disclosure): `summary` của backend, không có thì câu mẫu §7D. */
export function conclusion(plan: RescuePlan): string {
  if (plan.summary.trim()) return plan.summary.trim();
  const first = [...plan.advances].sort((a, b) => a.repay_by.localeCompare(b.repay_by))[0];
  if (plan.layer === 1) {
    return first
      ? `Bạn chỉ kẹt tiền vài ngày thôi, Momchi ứng tạm và tự hoàn vào ngày ${formatShortDate(first.repay_by)} nhé.`
      : `Các Quỹ đủ để lo ${formatShortVND(plan.need)} này rồi, bạn yên tâm nha.`;
  }
  return `Tháng này thật sự thiếu ${formatShortVND(plan.shortfall)}. Mình cùng xoay nhé, Momchi có vài cách bên dưới.`;
}

/** Nhãn ngắn cho mức chắc chắn của một nguồn lớp 2. */
export function certaintyLabel(c: number): string {
  if (c >= 0.9) return "chắc chắn";
  if (c >= 0.6) return "khá chắc";
  return "chưa chắc";
}

/** Đọc `location.state` khi mở /rescue từ Lời dặn chat ({ request }). */
export function requestFromNav(navState: unknown): RescueRequest | null {
  const r = (navState as { request?: unknown } | null)?.request as Partial<RescueRequest> | undefined;
  if (!r || typeof r.amount !== "number" || r.amount <= 0 || typeof r.reason !== "string") return null;
  return { amount: r.amount, reason: r.reason, is_need: r.is_need !== false };
}

/** Đọc `location.state.rescue` khi mở /rescue từ kết quả thanh toán thiếu tiền (RouteResult.rescue):
 *  giữ nguyên `payment` để Momchi gom rồi trả đúng cửa hàng đó. */
export function rescueFromNav(navState: unknown): RescueRequest | null {
  const r = (navState as { rescue?: unknown } | null)?.rescue as Partial<RescueRequest> | undefined;
  if (!r || typeof r.amount !== "number" || r.amount <= 0 || typeof r.reason !== "string") return null;
  return {
    amount: r.amount,
    reason: r.reason,
    is_need: r.is_need !== false,
    ...(r.payment ? { payment: r.payment } : {}),
  };
}

/** Nhãn nút chính của phương án: có thanh toán gốc thì gom và trả cửa hàng đó, không thì gom về ví.
 *  `draftOnly`: lớp 1 chưa đủ, nút chỉ lưu các cách gom thêm thành Lời dặn. */
export function confirmLabel(plan: Pick<RescuePlan, "payment">, draftOnly = false): string {
  if (draftOnly) return "Lưu để duyệt sau";
  if (!plan.payment) return "Gom về Ví MoMo";
  return `Gom & ${isPersonTransfer(plan.payment) ? "chuyển cho" : "trả"} ${plan.payment.merchant}`;
}

/** Khoản gốc là chuyển tiền cho một người (QR cá nhân), không phải trả cửa hàng
 *  (mirror `is_person_transfer` ở backend/app/rules/rescue.py). */
export function isPersonTransfer(payment: { raw_desc?: string | null } | null | undefined): boolean {
  return (payment?.raw_desc ?? "").trim().toLowerCase().startsWith("chuyển tiền");
}

/** `mode` gửi lên khi xác nhận: trả luôn đúng cửa hàng, hoặc gom về ví và giữ. */
export function confirmMode(plan: Pick<RescuePlan, "payment">): "pay" | "hold" {
  return plan.payment ? "pay" : "hold";
}

/** Vì sao Momchi lấy từ Quỹ này (một câu ngắn dưới mỗi nguồn lớp 1). */
export function sourceWhy(
  source: Pick<RescueSource, "fund_id" | "amount">,
  fund: Pick<Fund, "id" | "type" | "balance" | "target" | "deadline" | "categories"> | undefined,
  plan: Pick<RescuePlan, "advances">,
): string {
  if (source.fund_id === WALLET_ID) return "Phần dư trong ví sau khi chừa tiền ăn.";
  if (!fund) return "";
  switch (fund.type) {
    case "buffer": {
      const surplus = fund.target ? Math.max(0, fund.balance - fund.target) : 0;
      return source.amount <= surplus
        ? "Phần vượt mức dự phòng, rút lúc nào cũng được."
        : "Quỹ Dự phòng: để dành cho lúc cần gấp như thế này.";
    }
    case "saving":
      return "Tiền để dành chưa có hạn dùng, rút ít ảnh hưởng nhất.";
    case "goal":
      return fund.deadline
        ? `Mục tiêu còn xa hạn (${formatShortDate(fund.deadline)}), ứng tạm rồi hoàn.`
        : "Mục tiêu chưa có hạn, ứng tạm rồi hoàn.";
    case "bills": {
      const adv = plan.advances.find((a) => a.from_fund === fund.id);
      return adv
        ? `Ứng tạm, Momchi hoàn trước ${formatShortDate(adv.repay_by)}, kịp hạn hóa đơn.`
        : "Ứng tạm từ Quỹ Nhà, có lịch hoàn trả.";
    }
    case "spending":
      return fund.categories.some((c) => c === "an_uong" || c === "di_chuyen")
        ? "Phần dư sau khi chừa tiền ăn tối thiểu."
        : "Quỹ chi tiêu còn dư, chưa tới lúc cần.";
    default:
      return "";
  }
}

/** 409 "Phương án này đã được thực hiện rồi": phương án đã xác nhận (VD bấm hai lần, hoặc đã tới
 *  màn Xong): tải lại state và hiện thẻ Xong thay vì báo lỗi hoặc lập lại phương án. */
export function isPlanAlreadyDone(err: unknown): boolean {
  return apiStatus(err) === 409 && apiDetailLines(err).some((l) => /đã được thực hiện/i.test(l));
}

/** Kẹp số tiền của thanh kéo theo mức tối đa theo state hiện tại (state có thể vừa được nạp lại
 *  theo tình huống mẫu nên số dư khác lúc backend tính nguồn). */
export function clampValues(
  plan: RescuePlan,
  values: Record<string, number>,
  state: Pick<UserState, "funds" | "wallet_balance"> & Partial<Pick<UserState, "holds">>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of layer1Sources(plan)) {
    const fid = s.fund_id!;
    const max = sliderMax(fid, state, plan.is_need, s.max_amount);
    out[fid] = Math.min(values[fid] ?? s.amount, max);
  }
  return out;
}

/** Số tiền còn phải kéo thêm để lớp 1 đủ trả ngay khoản cần chi (0 nếu đã đủ). */
export function payNowShortfall(plan: RescuePlan, values: Record<string, number>): number {
  return Math.max(0, plan.need - gathered(plan, values).total);
}

/** Câu điểm kiểm tra D-3: Momchi xem lại vào `checkpoint`, tức 3 ngày trước hạn hóa đơn của Quỹ bị ứng. */
export function checkpointSentence(checkpoint: string, today: string): string {
  const left = daysBetween(today, checkpoint);
  const when = left > 0 ? ` (còn ${left} ngày)` : left === 0 ? " (hôm nay)" : "";
  return `Ngày ${formatShortDate(checkpoint)}${when} Momchi kiểm tra lại, 3 ngày trước hạn hóa đơn của Quỹ bị ứng (${formatShortDate(addDays(checkpoint, 3))}).`;
}

/** Body POST /rescue: `scenario: true` chỉ khi đang dùng tình huống mẫu (cờ dùng 1 lần). */
export function rescueRequestBody(
  req: { amount: number; reason: string; is_need?: boolean; payment?: RescueRequest["payment"] },
  usingSample: boolean,
): RescueRequest {
  return {
    amount: req.amount,
    reason: req.reason,
    is_need: req.is_need,
    ...(req.payment ? { payment: req.payment } : {}),
    ...(usingSample ? { scenario: true } : {}),
  };
}

/** Lập phương án rồi LUÔN tải lại state trước khi trả về: backend có thể vừa nạp trạng thái mẫu,
 *  nên thanh kéo / "Tối đa" phải dùng số dư mới. Giá trị ban đầu được kẹp theo mức tối đa mới. */
export async function loadRescuePlan(
  req: RescueRequest,
  deps: {
    rescue: (req: RescueRequest) => Promise<RescuePlan>;
    refresh: () => Promise<UserState | null>;
  },
): Promise<{ plan: RescuePlan; values: Record<string, number> }> {
  const plan = await deps.rescue(req);
  const fresh = await deps.refresh();
  const values = initialValues(plan);
  return { plan, values: fresh ? clampValues(plan, values, fresh) : values };
}

export interface FundTakeRow {
  fundId: string;
  name: string;
  fund: Fund | null;
  /** Số dư trước khi lấy (ví: số dư ví). */
  before: number;
  /** Số lấy theo thanh kéo (không quá mức tối đa được lấy). */
  take: number;
  /** Còn lại sau khi lấy. */
  after: number;
  /** Khoản ứng có hạn hoàn (Quỹ Nhà, Quỹ Mục tiêu); null = dùng luôn, không tự hoàn. */
  repayBy: string | null;
}

/** Mỗi Quỹ (và ví) bị lấy tiền: trước, lấy, còn lại; để vẽ thanh thay cho đoạn chữ dài. Cùng số
 *  với thanh kéo ở "Xem chi tiết" (`values`, `sliderMax`). Thứ tự như phương án. */
export function fundTakeRows(
  plan: RescuePlan,
  values: Record<string, number>,
  state: Pick<UserState, "funds" | "wallet_balance"> & Partial<Pick<UserState, "holds">>,
): FundTakeRow[] {
  const seen = new Set<string>();
  const rows: FundTakeRow[] = [];
  for (const s of layer1Sources(plan)) {
    const fid = s.fund_id!;
    if (seen.has(fid)) continue;
    seen.add(fid);
    const fund = state.funds.find((f) => f.id === fid) ?? null;
    const before = Math.max(0, fid === WALLET_ID ? state.wallet_balance : (fund?.balance ?? 0));
    const max = sliderMax(fid, state, plan.is_need, s.max_amount);
    const take = Math.max(0, Math.min(values[fid] ?? s.amount, max, before));
    const adv = plan.advances.find((a) => a.from_fund === fid);
    rows.push({
      fundId: fid,
      name: fid === WALLET_ID ? "Ví MoMo" : (fund?.name ?? s.label.replace(/\s*\(.*\)$/, "")),
      fund,
      before,
      take,
      after: before - take,
      repayBy: adv ? adv.repay_by : null,
    });
  }
  return rows.filter((r) => r.take > 0);
}
