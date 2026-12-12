// Cách hiển thị / sửa một Lời dặn (spec rescue-chat-permissions R3). Thuần, dễ test.
import { actionLabel } from "./autonomyView";
import { formatShortVND } from "./format";
import { transferInfo, transferSentence } from "./payments";
import type { Fund, Proposal, RescueRequest, RescueSource } from "./types";

/** Nút "Sửa" làm gì:
 *  - `pick_fund`: chọn Quỹ ngay trên thẻ (routing_confirm, hoặc transfer thiếu Quỹ nguồn);
 *  - `rescue_form`: mở /rescue điền sẵn (Lời dặn rescue từ chat có `request`);
 *  - `chat`: mở /chat với câu nháp để nhờ Momchi soạn lại. */
export type EditMode = "pick_fund" | "rescue_form" | "chat";

function movesOf(p: Proposal): { from_fund?: unknown }[] {
  const m = p.payload.moves;
  return Array.isArray(m) ? (m as { from_fund?: unknown }[]) : [];
}

/** `transfer` còn thiếu Quỹ nguồn (VD Quỹ Nhà thiếu: "Bạn muốn chuyển từ Quỹ nào?"). */
export function needsSourceFund(p: Proposal): boolean {
  if (p.kind !== "transfer") return false;
  const moves = movesOf(p);
  if (moves.length > 0) return moves.some((m) => !m.from_fund);
  return !p.payload.from_fund;
}

export function editMode(p: Proposal): EditMode {
  if (p.kind === "routing_confirm" || needsSourceFund(p)) return "pick_fund";
  if (p.kind === "rescue" && rescueRequestOf(p)) return "rescue_form";
  return "chat";
}

/** Tin soạn sẵn của Lời dặn lớp 2 (`payload.source.message`) để người dùng TỰ gửi. */
export function sourceOf(p: Proposal): RescueSource | null {
  const s = p.payload.source as Partial<RescueSource> | null | undefined;
  return s && typeof s === "object" && typeof s.kind === "string" ? (s as RescueSource) : null;
}

export function sourceMessage(p: Proposal): string | null {
  const m = sourceOf(p)?.message;
  return typeof m === "string" && m.trim() ? m.trim() : null;
}

/** `payload.request` của Lời dặn `rescue` do chat tạo (mở /rescue điền sẵn). */
export function rescueRequestOf(p: Proposal): RescueRequest | null {
  if (p.kind !== "rescue") return null;
  const r = p.payload.request as Partial<RescueRequest> | null | undefined;
  if (!r || typeof r.amount !== "number" || r.amount <= 0 || typeof r.reason !== "string") {
    return null;
  }
  return { amount: r.amount, reason: r.reason, is_need: r.is_need !== false };
}

/** "Làm gì" bằng một câu; null = để ProposalCard tự hiện (quy tắc dạng câu, tên loại). */
export function proposalTitle(p: Proposal, funds: Pick<Fund, "id" | "name">[]): string | null {
  const pl = p.payload;
  switch (p.kind) {
    case "create_fund": {
      const f = pl.fund as Partial<Fund> | undefined;
      if (!f?.name) return null;
      const target = typeof f.target === "number" && f.target > 0 ? ` ${formatShortVND(f.target)}` : "";
      // Không đưa emoji của Quỹ vào câu: giao diện dùng FundMark thay emoji.
      return `Tạo ${f.name}${target}`;
    }
    case "rescue": {
      const src = sourceOf(p);
      if (src?.label) return src.label;
      const req = rescueRequestOf(p);
      if (req) return `Cần tiền gấp ${formatShortVND(req.amount)} cho ${req.reason}`;
      return null;
    }
    case "transfer": {
      const info = transferInfo(pl, funds);
      if (info) return transferSentence(info);
      const moves = movesOf(p);
      const total = Number(pl.amount);
      if (moves.length > 1 && total > 0) {
        return `Chuyển ${formatShortVND(total)} giữa các Quỹ (${moves.length} khoản)`;
      }
      if (total > 0 && needsSourceFund(p)) {
        return `Chuyển ${formatShortVND(total)} vào ${nameOf(pl.to_fund, funds)}`;
      }
      return null;
    }
    case "raise_autonomy": {
      const action = typeof pl.action === "string" ? pl.action : "";
      return action ? `Cho Momchi tự ${actionLabel(action).toLowerCase()}, báo sau` : null;
    }
    case "routing_confirm": {
      const label = String(pl.raw_desc ?? "").split(" - ")[0] || String(pl.merchant ?? "") || "Khoản chi";
      const amount = Number(pl.amount);
      const first = funds.find((f) => f.id === (Array.isArray(pl.candidates) ? pl.candidates[0] : ""));
      const money = amount > 0 ? ` ${formatShortVND(amount)}` : "";
      return `${label}${money}: ${first ? `tính vào ${first.name}?` : "tính vào Quỹ nào?"}`;
    }
    case "update_fund": {
      const f = funds.find((x) => x.id === pl.fund_id);
      return f ? `Chỉnh ${f.name}` : null;
    }
    case "record_income": {
      const amount = Number(pl.amount);
      if (!(amount > 0)) return null;
      const source = typeof pl.source === "string" && pl.source.trim() ? ` (${pl.source.trim()})` : "";
      return `Ghi +${formatShortVND(amount)}${source} ${pl.cash ? "tiền mặt" : "vào ví"}`;
    }
    case "release_hold": {
      const amount = Number(pl.amount);
      return amount > 0 ? `Trả phần thừa ${formatShortVND(amount)} về Quỹ` : null;
    }
    default:
      return null;
  }
}

function nameOf(id: unknown, funds: Pick<Fund, "id" | "name">[]): string {
  return funds.find((f) => f.id === id)?.name ?? (typeof id === "string" ? id : "Quỹ");
}

/** Câu nháp mở /chat khi bấm "Sửa" một Lời dặn không sửa tại chỗ được. */
export function chatDraftFor(p: Proposal, funds: Pick<Fund, "id" | "name">[]): string {
  const title = proposalTitle(p, funds);
  return title ? `Mình muốn sửa việc "${title}": ` : "Mình muốn sửa việc vừa rồi: ";
}

/** Gợi ý "Quỹ nhóm tạm" của Cần tiền gấp: duyệt thì backend tạo Quỹ nhóm. */
export function isGroupFund(p: Proposal): boolean {
  const src = p.payload.source as { kind?: unknown } | null | undefined;
  return p.kind === "rescue" && src?.kind === "group_fund";
}

/** Lời dặn chỉ để Momchi nhắc (không chuyển tiền): Duyệt = "Đã biết". */
export function isReminder(p: Proposal): boolean {
  return p.kind === "restock_reminder" || (p.kind === "rescue" && !rescueRequestOf(p));
}

/** Lời dặn đang chờ trước, rồi đã xử lý; trong mỗi nhóm giữ thứ tự backend (mới nhất trước). */
export function splitProposals(list: Proposal[]): {
  pending: Proposal[];
  done: Proposal[];
} {
  return {
    pending: list.filter((p) => p.status === "pending"),
    done: list.filter((p) => p.status !== "pending"),
  };
}

/** Câu báo sau khi bỏ qua: Momchi không hỏi lại trong N ngày (design.md §7G). */
export function snoozeNote(days: number): string {
  return days > 0 ? `Momchi không hỏi lại việc này trong ${days} ngày nha.` : "Momchi đã bỏ qua việc này.";
}

/** Chữ từ backend (lý do, mô tả Nhật ký, câu trả lời chat) có thể kèm emoji của Quỹ; giao diện dùng
 *  FundMark / Icon thay emoji nên bỏ chúng khi hiển thị (kèm khoảng trắng thừa). */
const EMOJI_RE =
  /\s*(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}][\u{FE0E}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]*)+/gu;

export function stripEmoji(text: string): string {
  return text
    .replace(EMOJI_RE, " ")
    .replace(/ {2,}/g, " ")
    .replace(/ ([,.:;!?)])/g, "$1")
    .trim();
}

/** Bản hiển thị của một Lời dặn: bỏ emoji trong lý do, "nếu không làm" và tiêu đề có sẵn. */
export function displayProposal(p: Proposal): Proposal {
  const payload = { ...p.payload };
  for (const k of ["title", "summary"] as const) {
    if (typeof payload[k] === "string") payload[k] = stripEmoji(payload[k] as string);
  }
  return {
    ...p,
    payload,
    reason: p.reason ? stripEmoji(p.reason) : p.reason,
    if_not: p.if_not ? stripEmoji(p.if_not) : p.if_not,
  };
}
