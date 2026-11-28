import { describe, expect, it } from "vitest";
import {
  CHAT_MAX_LENGTH,
  CHAT_SUGGESTIONS,
  applyLatest,
  canSend,
  draftFromNav,
  pendingUserMessage,
  replaceProposal,
} from "../../src/lib/chat";
import type { ChatMessage, Proposal } from "../../src/lib/types";

const prop = (id: string, status: Proposal["status"] = "pending"): Proposal => ({
  id,
  kind: "transfer",
  payload: {},
  reason: "",
  if_not: "",
  status,
});

const msgs: ChatMessage[] = [
  { role: "user", text: "Cơm trưa 55k", proposals: [] },
  { role: "assistant", text: "Momchi soạn rồi", proposals: [prop("a"), prop("b")] },
];

describe("chat", () => {
  it("câu gợi ý theo design §7E + Kiểm trước tin sau", () => {
    expect(CHAT_SUGGESTIONS).toEqual([
      "Tháng sau mình đi Đà Lạt 3 triệu",
      "Sao quỹ ăn uống hết nhanh vậy?",
      "Cơm trưa 55k",
      "Có người nhắn Zalo mượn tiền gấp",
    ]);
  });

  it("applyLatest áp trạng thái mới nhất theo id, giữ bản chụp nếu không thấy", () => {
    const out = applyLatest(msgs, [prop("a", "approved")]);
    expect(out[1].proposals.map((p) => p.status)).toEqual(["approved", "pending"]);
    expect(out[0]).toBe(msgs[0]);
  });

  it("replaceProposal chỉ đổi đúng Lời dặn", () => {
    const out = replaceProposal(msgs, prop("b", "rejected"));
    expect(out[1].proposals.map((p) => p.status)).toEqual(["pending", "rejected"]);
    expect(msgs[1].proposals[1].status).toBe("pending");
  });

  it("draftFromNav", () => {
    expect(draftFromNav({ draft: "Sửa Quỹ: " })).toBe("Sửa Quỹ: ");
    expect(draftFromNav(null)).toBe("");
    expect(draftFromNav({ draft: 5 })).toBe("");
  });

  it("canSend: có chữ, tối đa 500 ký tự", () => {
    expect(canSend("  ")).toBe(false);
    expect(canSend("Cơm trưa 55k")).toBe(true);
    expect(canSend("a".repeat(CHAT_MAX_LENGTH))).toBe(true);
    expect(canSend("a".repeat(CHAT_MAX_LENGTH + 1))).toBe(false);
  });

  it("pendingUserMessage bỏ khoảng trắng thừa", () => {
    expect(pendingUserMessage("  hi ")).toEqual({ role: "user", text: "hi", proposals: [] });
  });
});
