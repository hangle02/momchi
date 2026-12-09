// Trừ đúng Quỹ trên UI (design.md §7F): khoản thử cho giám khảo, câu giải thích cách trừ,
// nhãn Quỹ trên giao dịch. Thuần, dễ test.
import type {
  Fund,
  PaymentChannel,
  Rule,
  RoutingDecision,
  SimulatePaymentRequest,
  Transaction,
} from "./types";
import { WALLET_ID } from "./types";
import { decisionFailure } from "./errors";
import { formatShortVND } from "./format";
import type { Proposal, ProposalDecision, UserState } from "./types";
import { lockedOn } from "./savingLock";

export interface DemoPayment {
  id: string;
  label: string;
  /** Tên cửa hàng hiển thị ("GrabFood"). */
  name: string;
  body: SimulatePaymentRequest & { channel: PaymentChannel };
}

export const DEMO_PAYMENTS: DemoPayment[] = [
  {
    id: "grabfood",
    label: "GrabFood 85k",
    name: "GrabFood",
    body: { merchant: "Grab", raw_desc: "GrabFood - đơn đồ ăn", amount: 85_000, channel: "linked" },
  },
  {
    id: "grabbike",
    label: "GrabBike 45k",
    name: "GrabBike",
    body: { merchant: "Grab", raw_desc: "GrabBike - chuyến xe", amount: 45_000, channel: "linked" },
  },
  {
    id: "grabmart",
    label: "GrabMart 156k",
    name: "GrabMart",
    body: {
      merchant: "Grab",
      raw_desc: "GrabMart - đơn tạp hóa",
      amount: 156_000,
      channel: "linked",
    },
  },
  {
    id: "qr-pho",
    label: "QR Phở 60k",
    name: "Phở Thìn",
    body: { merchant: "Phở Thìn", raw_desc: "Quét QR - Phở Thìn", amount: 60_000, channel: "confirm" },
  },
];

/** Khoản chuyển tiền thử cho chốt chặn (README §6): người nhận mới, số tiền lớn bất thường. */
export const DEMO_TRANSFER = {
  recipient: "Nguyễn Văn Hùng",
  amount: 1_500_000,
} as const;

/** Nguồn tiền chọn được cho khoản chuyển: các Quỹ trừ Dự phòng (Dự phòng chỉ dùng qua "Cần tiền
 *  gấp"), Quỹ Nhà & Hóa đơn lên đầu vì đó là tình huống cần chốt chặn nhất. */
export function transferSources(funds: Fund[]): Fund[] {
  const rank = (f: Fund) => (f.type === "bills" ? 0 : 1);
  return funds.filter((f) => f.type !== "buffer" && !lockedOn(f)).sort((a, b) => rank(a) - rank(b));
}

/** Body thanh toán khi user xác nhận chuyển: kênh có màn xác nhận, trả thẳng từ Quỹ đã chọn. */
export function transferPayment(recipient: string, amount: number, fundId: string): SimulatePaymentRequest {
  return { merchant: recipient, raw_desc: "Chuyển tiền", amount, channel: "confirm", fund_id: fundId };
}

export interface TimingInfo {
  title: string;
  detail: string;
  /** Tính năng đề xuất MoMo bổ sung (MVP chỉ mô phỏng). */
  proposed: boolean;
}

export function timingInfo(d: RoutingDecision): TimingInfo {
  switch (d.timing) {
    case "pay_from_fund":
      return {
        title: "Trả thẳng từ Quỹ",
        detail: "Kênh có màn xác nhận: Quỹ là nguồn tiền, không cần đi qua ví.",
        proposed: false,
      };
    case "refill_after":
      return {
        title: "Tiền sẵn trong ví trả trước, Momchi nạp lại",
        detail: "Ví liên kết tự trừ từ ví, Momchi chuyển lại đúng số đó từ Quỹ để ví về lại mức tiền sẵn.",
        proposed: false,
      };
    case "topup_before":
      return {
        title: "Nạp tức thì trước khi trừ",
        detail:
          "Đơn lớn hơn tiền sẵn trong ví: Momchi nạp phần thiếu từ Quỹ ngay trước khi ví bị trừ. Đây là tính năng đề xuất MoMo bổ sung, bản demo chỉ mô phỏng.",
        proposed: true,
      };
  }
}

/** Phần tiền mỗi nguồn chịu (bỏ ví), để hiện "Quỹ Ăn uống −85k". */
export function fundSources(d: RoutingDecision): [string, number][] {
  return d.sources.filter(([id, amt]) => id !== WALLET_ID && amt > 0);
}

export function walletPart(d: RoutingDecision): number {
  return d.sources.filter(([id]) => id === WALLET_ID).reduce((s, [, amt]) => s + amt, 0);
}

const GENERIC = new Set(["grab", "shopee", "momo", "be", "gojek"]);
const NOT_A_NAME = /^(quét qr|thanh toán|chuyển tiền|qr)\b/i;

/** Từ khóa gợi ý cho "Lần sau … cũng vậy" (backend kiểm tra lại, từ khóa chung bị từ chối). */
export function matchKeyFor(tx: Pick<Transaction, "merchant" | "raw_desc">): string {
  const head = tx.raw_desc.split(" - ")[0]?.trim() ?? "";
  if (head.length >= 2 && !GENERIC.has(head.toLowerCase()) && !NOT_A_NAME.test(head)) return head;
  return tx.merchant.trim();
}

/** Tên ngắn của giao dịch: "GrabFood", "Phở Thìn". */
export function txLabel(tx: Pick<Transaction, "merchant" | "raw_desc">): string {
  const head = tx.raw_desc.split(" - ")[0]?.trim() ?? "";
  if (!head || NOT_A_NAME.test(head) || head.toLowerCase() === tx.merchant.toLowerCase())
    return tx.merchant;
  return head;
}

/** Quỹ hiện tại của giao dịch, tính cả lựa chọn "Đổi Quỹ" của người dùng. */
export function effectiveFundId(tx: Transaction, relabels: Record<string, string>): string | null {
  return relabels[tx.id] ?? tx.fund_id;
}

export interface FundTx {
  tx: Transaction;
  fundId: string | null;
  /** Momchi đã trừ vào Quỹ (đổi Quỹ được) hay chỉ là lịch sử trước khi có Quỹ (theo danh mục). */
  routed: boolean;
  relabeled: boolean;
}

/** Giao dịch chi của một Quỹ, mới nhất trước: đã trừ vào Quỹ + lịch sử cùng danh mục. */
export function fundTransactions(
  txs: Transaction[],
  fund: Fund,
  relabels: Record<string, string>,
): FundTx[] {
  const out: FundTx[] = [];
  for (const tx of txs) {
    if (tx.direction !== "out") continue;
    const fid = effectiveFundId(tx, relabels);
    if (fid === fund.id) {
      out.push({ tx, fundId: fid, routed: true, relabeled: tx.id in relabels });
    } else if (fid == null && tx.category && fund.categories.includes(tx.category)) {
      out.push({ tx, fundId: null, routed: false, relabeled: false });
    }
  }
  return out.sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.id.localeCompare(a.tx.id));
}

/** Quỹ được chọn trong thẻ hỏi 1 chạm / "Đổi Quỹ": Quỹ chi tiêu chưa khóa (design.md §7F). */
export function spendingCandidates(funds: Fund[], preferred: string[] = []): Fund[] {
  const ok = funds.filter((f) => f.type === "spending" && !f.ai_locked && !lockedOn(f));
  const first = preferred
    .map((id) => ok.find((f) => f.id === id))
    .filter((f): f is Fund => !!f);
  return [...first, ...ok.filter((f) => !first.includes(f))];
}

/** Mức ví đệm hiện tại (quy tắc wallet_float), 0 nếu chưa có. */
export function walletFloatTarget(rules: Rule[]): number {
  const r = rules.find((x) => x.type === "wallet_float");
  return r?.type === "wallet_float" ? r.target : 0;
}

/** "grabmart" + nhãn "GrabMart" -> "GrabMart" (cùng chữ, viết hoa đẹp hơn). */
export function prettyMatch(match: string, label: string): string {
  return match && label.toLowerCase() === match.toLowerCase() ? label : match || label;
}

export interface TransferInfo {
  amount: number;
  fromName: string;
  toName: string;
  fromId: string;
  toId: string;
}

/** Đọc Lời dặn `transfer` (payload: from_fund, to_fund, amount) thành tên Quỹ để hiển thị. */
export function transferInfo(
  payload: Record<string, unknown>,
  funds: Pick<Fund, "id" | "name">[],
): TransferInfo | null {
  const amount = Number(payload.amount);
  const fromId = typeof payload.from_fund === "string" ? payload.from_fund : "";
  const toId = typeof payload.to_fund === "string" ? payload.to_fund : "";
  if (!(amount > 0) || !fromId || !toId) return null;
  const nameOf = (id: string) => (id === WALLET_ID ? "ví" : (funds.find((f) => f.id === id)?.name ?? id));
  return { amount, fromId, toId, fromName: nameOf(fromId), toName: nameOf(toId) };
}

/** "Chuyển 85k từ Quỹ Ăn uống về ví". */
export function transferSentence(t: TransferInfo): string {
  return `Chuyển ${formatShortVND(t.amount)} từ ${t.fromName} ${t.toId === WALLET_ID ? "về ví" : `sang ${t.toName}`}`;
}

/** Kết quả thanh toán theo trạng thái (design.md §7F, "Khi Quỹ không đủ"): câu giải thích phần
 *  tiền ví đã trả / chờ nạp lại. `applied` không dùng câu này (Quỹ đã bị trừ thật). */
export function pendingSentence(
  amount: number,
  transfer: TransferInfo | null,
  hasConfirm: boolean,
): string {
  const paid = `Ví đã trả ${formatShortVND(amount)}`;
  if (transfer) {
    return `${paid}, Momchi chờ bạn duyệt nạp lại ${formatShortVND(transfer.amount)} từ ${transfer.fromName}.`;
  }
  return hasConfirm
    ? `${paid}. Bạn chọn Quỹ chịu khoản này, Momchi sẽ chờ bạn duyệt nạp lại từ Quỹ đó.`
    : `${paid}, Momchi chờ bạn duyệt nạp lại từ Quỹ tương ứng.`;
}

export interface RoutingChange {
  txId: string;
  label: string;
  matchKey: string;
  amount: number;
  current: string;
}

/** Dữ liệu cho nút "Đổi Quỹ" của một mục Nhật ký `payment_routing` (payload: tx_id, fund_id,
 *  amount). Tên cửa hàng lấy từ giao dịch nếu có, không thì cắt từ câu mô tả ("Trừ 85k GrabFood
 *  vào …"). null nếu không phải mục đổi Quỹ được. */
export function routingChangeOf(
  a: { action: string; description: string; undone: boolean; payload: Record<string, unknown> },
  txs: Pick<Transaction, "id" | "merchant" | "raw_desc">[] = [],
): RoutingChange | null {
  if (a.action !== "payment_routing" || a.undone) return null;
  const txId = typeof a.payload.tx_id === "string" ? a.payload.tx_id : "";
  const current = typeof a.payload.fund_id === "string" ? a.payload.fund_id : "";
  if (!txId || !current) return null;
  const tx = txs.find((t) => t.id === txId);
  const fromDesc = a.description.match(/^Trừ\s+\S+\s+(.+?)\s+vào\s/)?.[1] ?? "";
  const label = tx ? txLabel(tx) : fromDesc || "khoản này";
  const matchKey = tx ? matchKeyFor(tx) : fromDesc;
  return { txId, label, matchKey, amount: Number(a.payload.amount ?? 0), current };
}

/** Câu sau khi người dùng chọn Quỹ cho một thanh toán THẤT BẠI (chưa có giao dịch, chưa chuyển
 *  tiền): Momchi chỉ nhớ lựa chọn, người dùng bấm thử lại. */
export function rememberedForRetry(match: string, fund: Pick<Fund, "name">): string {
  return `Momchi nhớ rồi: lần sau ${match} tính vào ${fund.name}. Bạn bấm thử lại nha.`;
}

export type ApproveWithFundResult = { ok: true; proposal: Proposal } | { ok: false; message: string };

/** Chọn Quỹ cho Lời dặn `routing_confirm`: backend lưu override (remember), chuyển tiền đúng Quỹ
 *  (hoặc chạy lại thanh toán gốc nếu lần trước thất bại), rồi tải lại state. 409/422 (VD Quỹ không
 *  đủ) trả đúng lý do của backend và KHÔNG tải lại (tiền chưa động tới). */
export async function approveWithFund(
  proposalId: string,
  decision: ProposalDecision,
  deps: {
    approve: (pid: string, body: ProposalDecision) => Promise<Proposal>;
    refresh: () => Promise<UserState | null>;
  },
): Promise<ApproveWithFundResult> {
  let proposal: Proposal;
  try {
    proposal = await deps.approve(proposalId, decision);
  } catch (e) {
    return {
      ok: false,
      message: decisionFailure(e, "Momchi chưa chuyển được, bạn thử lại giúp Momchi nha. Tiền chưa chuyển.")
        .message,
    };
  }
  await deps.refresh();
  return { ok: true, proposal };
}
