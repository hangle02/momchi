import { describe, expect, it } from "vitest";
import {
  chatDraftFor,
  displayProposal,
  editMode,
  isReminder,
  needsSourceFund,
  proposalTitle,
  rescueRequestOf,
  snoozeNote,
  sourceMessage,
  splitProposals,
  stripEmoji,
} from "../../src/lib/proposalView";
import type { Proposal } from "../../src/lib/types";

const funds = [
  { id: "nha", name: "Quỹ Nhà" },
  { id: "an-uong", name: "Quỹ Ăn uống" },
];

const p = (
  kind: Proposal["kind"],
  payload: Proposal["payload"],
  status: Proposal["status"] = "pending",
): Proposal => ({
  id: `p-${kind}`,
  kind,
  payload,
  reason: "vì sao",
  if_not: "nếu không",
  status,
});

describe("editMode", () => {
  it("routing_confirm và transfer thiếu Quỹ nguồn: chọn Quỹ tại chỗ", () => {
    expect(editMode(p("routing_confirm", { candidates: ["an-uong"] }))).toBe("pick_fund");
    expect(editMode(p("transfer", { from_fund: null, to_fund: "nha", amount: 300_000 }))).toBe("pick_fund");
    expect(
      editMode(
        p("transfer", {
          moves: [{ from_fund: null, to_fund: "nha", amount: 1 }],
          amount: 1,
        }),
      ),
    ).toBe("pick_fund");
  });
  it("transfer đủ nguồn thì sửa qua chat", () => {
    expect(editMode(p("transfer", { from_fund: "an-uong", to_fund: "nha", amount: 1 }))).toBe("chat");
  });
  it("rescue từ chat mở form, rescue lớp 2 sửa qua chat", () => {
    expect(editMode(p("rescue", { request: { amount: 500_000, reason: "x" } }))).toBe("rescue_form");
    expect(editMode(p("rescue", { source: { kind: "group_fund", label: "x" } }))).toBe("chat");
  });
  it("loại khác sửa qua chat", () => {
    expect(editMode(p("create_fund", {}))).toBe("chat");
    expect(editMode(p("update_rule", {}))).toBe("chat");
  });
});

describe("needsSourceFund", () => {
  it("chỉ transfer", () => {
    expect(needsSourceFund(p("create_fund", {}))).toBe(false);
    expect(needsSourceFund(p("transfer", { from_fund: "an-uong", to_fund: "nha" }))).toBe(false);
    expect(needsSourceFund(p("transfer", { to_fund: "nha" }))).toBe(true);
  });
});

describe("rescue payload", () => {
  it("rescueRequestOf đọc request hợp lệ", () => {
    expect(
      rescueRequestOf(
        p("rescue", {
          request: { amount: 1_500_000, reason: "Sửa máy", is_need: false },
        }),
      ),
    ).toEqual({
      amount: 1_500_000,
      reason: "Sửa máy",
      is_need: false,
    });
    expect(rescueRequestOf(p("rescue", { request: { amount: 0, reason: "x" } }))).toBeNull();
    expect(rescueRequestOf(p("create_fund", { request: { amount: 5, reason: "x" } }))).toBeNull();
  });
  it("sourceMessage lấy tin soạn sẵn", () => {
    expect(sourceMessage(p("rescue", { source: { kind: "group_fund", message: " Mẹ ơi… " } }))).toBe(
      "Mẹ ơi…",
    );
    expect(sourceMessage(p("rescue", { source: { kind: "credit", message: "" } }))).toBeNull();
    expect(sourceMessage(p("rescue", {}))).toBeNull();
  });
  it("isReminder: rescue lớp 2 và nhắc đồ dùng chỉ để biết", () => {
    expect(isReminder(p("rescue", { source: { kind: "credit", label: "x" } }))).toBe(true);
    expect(isReminder(p("restock_reminder", {}))).toBe(true);
    expect(isReminder(p("rescue", { request: { amount: 5, reason: "x" } }))).toBe(false);
    expect(isReminder(p("transfer", {}))).toBe(false);
  });
});

describe("proposalTitle release_hold", () => {
  it("Trả phần thừa kèm số tiền", () => {
    const rel = p("release_hold", { hold_id: "h1", spent: 300_000, amount: 1_200_000, kept: 300_000 });
    expect(proposalTitle(rel, funds)).toBe("Trả phần thừa 1,2tr về Quỹ");
    expect(proposalTitle(p("release_hold", {}), funds)).toBeNull();
  });
});

describe("proposalTitle", () => {
  it("record_income: số tiền, nguồn, vào ví hay tiền mặt", () => {
    expect(proposalTitle(p("record_income", { amount: 5_000_000, source: "Lương", cash: false }), funds)).toBe(
      "Ghi +5tr (Lương) vào ví",
    );
    expect(proposalTitle(p("record_income", { amount: 500_000, source: "Mẹ gửi", cash: true }), funds)).toBe(
      "Ghi +500k (Mẹ gửi) tiền mặt",
    );
    expect(proposalTitle(p("record_income", { amount: 0 }), funds)).toBeNull();
  });
  it("create_fund có tên, mục tiêu (không emoji)", () => {
    expect(
      proposalTitle(
        p("create_fund", {
          fund: { name: "Quỹ Đà Lạt", emoji: "🎯", target: 3_000_000 },
        }),
        funds,
      ),
    ).toBe("Tạo Quỹ Đà Lạt 3tr");
  });
  it("transfer dùng câu chuyển tiền", () => {
    expect(
      proposalTitle(
        p("transfer", {
          from_fund: "an-uong",
          to_fund: "nha",
          amount: 300_000,
        }),
        funds,
      ),
    ).toBe("Chuyển 300k từ Quỹ Ăn uống sang Quỹ Nhà");
    expect(proposalTitle(p("transfer", { to_fund: "nha", amount: 300_000 }), funds)).toBe(
      "Chuyển 300k vào Quỹ Nhà",
    );
  });
  it("rescue: nhãn nguồn, hoặc yêu cầu", () => {
    expect(proposalTitle(p("rescue", { source: { kind: "credit", label: "Trả sau" } }), funds)).toBe(
      "Trả sau",
    );
    expect(proposalTitle(p("rescue", { request: { amount: 500_000, reason: "sửa xe" } }), funds)).toBe(
      "Cần tiền gấp 500k cho sửa xe",
    );
  });
  it("routing_confirm nêu khoản chi và Quỹ gợi ý đầu tiên", () => {
    expect(
      proposalTitle(
        p("routing_confirm", {
          raw_desc: "GrabMart - đơn hàng",
          amount: 156_000,
          candidates: ["an-uong"],
        }),
        funds,
      ),
    ).toBe("GrabMart 156k: tính vào Quỹ Ăn uống?");
    expect(proposalTitle(p("routing_confirm", { merchant: "Shopee" }), funds)).toBe(
      "Shopee: tính vào Quỹ nào?",
    );
  });
  it("raise_autonomy gọi tên việc", () => {
    expect(proposalTitle(p("raise_autonomy", { action: "wallet_float" }), funds)).toBe(
      "Cho Momchi tự nạp lại tiền sẵn trong ví, báo sau",
    );
  });
  it("quy tắc để ProposalCard tự hiện", () => {
    expect(proposalTitle(p("add_rule", { rule: { type: "repay_first" } }), funds)).toBeNull();
  });
});

describe("tiện ích", () => {
  it("chatDraftFor có tên Lời dặn", () => {
    expect(chatDraftFor(p("create_fund", { fund: { name: "Quỹ Đà Lạt" } }), funds)).toBe(
      'Mình muốn sửa việc "Tạo Quỹ Đà Lạt": ',
    );
    expect(chatDraftFor(p("add_rule", {}), funds)).toBe("Mình muốn sửa việc vừa rồi: ");
  });
  it("splitProposals", () => {
    const all = [p("transfer", {}), p("create_fund", {}, "approved"), p("rescue", {}, "rejected")];
    const s = splitProposals(all);
    expect(s.pending).toHaveLength(1);
    expect(s.done).toHaveLength(2);
  });
  it("snoozeNote", () => {
    expect(snoozeNote(7)).toContain("7 ngày");
    expect(snoozeNote(0)).not.toContain("0 ngày");
  });
});

describe("stripEmoji / displayProposal", () => {
  it("bỏ emoji và khoảng trắng thừa, giữ chữ", () => {
    expect(stripEmoji("nhỉ? 🍜 Quỹ Ăn uống hay 🛵 Quỹ Di chuyển")).toBe("nhỉ? Quỹ Ăn uống hay Quỹ Di chuyển");
    expect(stripEmoji("Trừ 156k vào Quỹ Ăn uống 🍜")).toBe("Trừ 156k vào Quỹ Ăn uống");
    expect(stripEmoji("Xong rồi ✨!")).toBe("Xong rồi!");
  });
  it("displayProposal làm sạch lý do và tiêu đề, không đổi id / trạng thái", () => {
    const q = displayProposal(p("transfer", { title: "Chuyển 🍜 300k" }));
    expect(q.payload.title).toBe("Chuyển 300k");
    expect(q.id).toBe("p-transfer");
  });
});
