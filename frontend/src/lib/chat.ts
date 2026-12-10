// Hỏi Momchi (spec rescue-chat-permissions R2, design.md §7E). Thuần, dễ test.
import type { ChatMessage, Proposal } from "./types";

/** Gợi ý câu hỏi mẫu (design.md §7E): chạm là gửi. */
export const CHAT_SUGGESTIONS = [
  "Tháng sau mình đi Đà Lạt 3 triệu",
  "Sao quỹ ăn uống hết nhanh vậy?",
  "Cơm trưa 55k",
  // "Kiểm trước tin sau" (README §6): Momchi nhắc cách xác minh, trả lời bằng code.
  "Có người nhắn Zalo mượn tiền gấp",
];

/** Lời dặn trong lịch sử chat là bản chụp lúc Momchi trả lời; ghép với `GET /proposals` để hiện
 *  trạng thái mới nhất (đã duyệt / bỏ qua). Không thấy trong danh sách thì giữ bản chụp. */
export function applyLatest(messages: ChatMessage[], proposals: Proposal[]): ChatMessage[] {
  const byId = new Map(proposals.map((p) => [p.id, p]));
  return messages.map((m) =>
    m.proposals.length === 0
      ? m
      : { ...m, proposals: m.proposals.map((p) => byId.get(p.id) ?? p) },
  );
}

/** Thay một Lời dặn trong mọi tin nhắn (sau khi duyệt / bỏ qua). */
export function replaceProposal(messages: ChatMessage[], next: Proposal): ChatMessage[] {
  return messages.map((m) =>
    m.proposals.some((p) => p.id === next.id)
      ? { ...m, proposals: m.proposals.map((p) => (p.id === next.id ? next : p)) }
      : m,
  );
}

/** Câu nháp truyền qua `location.state` khi mở /chat từ nút "Sửa". */
export function draftFromNav(navState: unknown): string {
  const d = (navState as { draft?: unknown } | null)?.draft;
  return typeof d === "string" ? d : "";
}

/** Có thể gửi không: có chữ thật sự, tối đa 500 ký tự (giới hạn của backend). */
export const CHAT_MAX_LENGTH = 500;

export function canSend(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= CHAT_MAX_LENGTH;
}

/** Tin nhắn người dùng chưa gửi được / đang chờ trả lời (hiện tạm trong khung chat). */
export function pendingUserMessage(text: string): ChatMessage {
  return { role: "user", text: text.trim(), proposals: [] };
}

/** Phím trong ô chat. Gõ tiếng Việt (Telex/VNI) giữ chữ cuối ở trạng thái "đang gõ": nhấn Enter
 *  lúc đó mà gửi + xóa ô ngay thì bộ gõ trả chữ đó lại vào ô trống ("tr", "k" còn sót).
 *  - "compose": đang gõ dở → đợi compositionend rồi mới gửi.
 *  - "send": gửi ở lượt sau (keyCode 229 = bộ gõ vừa xử lý phím, để nó chốt chữ xong đã).
 *  - "none": phím khác, hoặc Shift+Enter xuống dòng. */
export function enterAction(e: {
  key: string;
  shiftKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
}): "compose" | "send" | "none" {
  if (e.key !== "Enter" && e.keyCode !== 229) return "none";
  if (e.isComposing) return e.shiftKey ? "none" : "compose";
  if (e.key !== "Enter" || e.shiftKey) return "none";
  return "send";
}

/** Gợi ý trong khung chat nổi (ngắn, chạm là gửi). */
export const BUBBLE_SUGGESTIONS = [
  "Tháng này mình tiêu nhiều nhất vào đâu?",
  "Còn đủ tiền tới kỳ lương không?",
  "Ghi giúp mình 50k tiền mặt ăn trưa",
];

/** Nhãn thời gian ngắn của một cuộc trò chuyện ("02/11 09:30"); thiếu / hỏng thì chuỗi rỗng. */
export function sessionTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : "";
}
