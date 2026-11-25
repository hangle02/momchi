import { describe, expect, it } from "vitest";
import { approveFailure, decisionFailure, isAlreadyUndone, proposalDecisionOutcome } from "../../src/lib/errors";
import { AUTONOMY_OPTIONS, routingOffNote } from "../../src/lib/onboarding";

describe("approveFailure", () => {
  it("409: đã duyệt, gợi ý xem Tổng quan / đặt lại demo", () => {
    const f = approveFailure(new Error('API 409: {"detail":"Kế hoạch đã được duyệt."}'));
    expect(f.kind).toBe("already_approved");
    expect(f.message).toContain("đặt lại demo");
  });

  it("422: lấy danh sách lỗi validator tiếng Việt", () => {
    const f = approveFailure(
      new Error('API 422: {"detail":["Phải có Quỹ Dự phòng.","Tổng chia vượt 100%."]}'),
    );
    expect(f).toMatchObject({ kind: "invalid", details: ["Phải có Quỹ Dự phòng.", "Tổng chia vượt 100%."] });
  });

  it("422 kiểu pydantic (danh sách object) thì không đổ JSON thô ra UI", () => {
    const f = approveFailure(new Error('API 422: {"detail":[{"msg":"x","loc":["body"]}]}'));
    expect(f).toMatchObject({ kind: "invalid", details: [] });
  });

  it("lỗi khác: câu thử lại", () => {
    expect(approveFailure(new Error("Failed to fetch")).kind).toBe("other");
  });
});

describe("routingOffNote theo mức tự động", () => {
  it("chỉ gợi ý: Momchi không tự trừ, bạn tự chuyển", () => {
    expect(routingOffNote("suggest_only")).toContain("chỉ gợi ý Quỹ nên trừ, bạn tự chuyển");
  });
  it("các mức khác: hỏi trước mỗi lần trừ", () => {
    expect(routingOffNote("ask_first")).toContain("hỏi bạn trước mỗi lần trừ Quỹ");
    expect(routingOffNote("auto_notify")).toContain("hỏi bạn trước mỗi lần trừ Quỹ");
    expect(AUTONOMY_OPTIONS).toHaveLength(3);
  });
});

describe("decisionFailure / isAlreadyUndone", () => {
  it("409 và 422: hiện đúng lý do của backend, không bảo thử lại", () => {
    const e409 = new Error('API 409: {"detail":"Ví chỉ còn 10k, chưa đủ 50k để chuyển lại."}');
    expect(decisionFailure(e409, "thử lại")).toEqual({
      message: "Ví chỉ còn 10k, chưa đủ 50k để chuyển lại.",
      retryable: false,
      status: 409,
    });
    const e422 = new Error('API 422: {"detail":["Thiếu Quỹ.","Chọn lại nha."]}');
    expect(decisionFailure(e422, "thử lại").message).toBe("Thiếu Quỹ. Chọn lại nha.");
  });

  it("lỗi mạng / 5xx: câu thử lại", () => {
    expect(decisionFailure(new Error("Failed to fetch"), "thử lại")).toMatchObject({
      message: "thử lại",
      retryable: true,
    });
    expect(decisionFailure(new Error("API 500: boom"), "thử lại").retryable).toBe(true);
  });

  it("nhận ra 409 đã hoàn tác", () => {
    expect(
      isAlreadyUndone(new Error('API 409: {"detail":"Việc này đã được hoàn tác rồi nha."}')),
    ).toBe(true);
    expect(isAlreadyUndone(new Error('API 409: {"detail":"Đã quá 24 giờ nên…"}'))).toBe(false);
    expect(isAlreadyUndone(new Error("Failed to fetch"))).toBe(false);
  });
});

describe("proposalDecisionOutcome", () => {
  it("409 duyệt: hiện lý do backend", () => {
    const e = new Error('API 409: {"detail":"Quỹ Ăn uống chỉ còn 10k."}');
    expect(proposalDecisionOutcome(e, { approve: true, kind: "transfer" })).toEqual({
      local: false,
      message: "Quỹ Ăn uống chỉ còn 10k.",
    });
  });
  it("lỗi mạng khi duyệt: câu thử lại, không ghi nhận tại chỗ", () => {
    const o = proposalDecisionOutcome(new Error("Failed to fetch"), { approve: true, kind: "transfer" });
    expect(o).toMatchObject({ local: false });
    expect((o as { message: string }).message).toContain("thử lại");
  });
  it("endpoint chưa có (501): nhắc đồ dùng và Bỏ qua ghi nhận tại chỗ, chuyển tiền thì không", () => {
    const e = new Error("API 501: stub");
    expect(proposalDecisionOutcome(e, { approve: true, kind: "restock_reminder" })).toEqual({ local: true });
    expect(proposalDecisionOutcome(e, { approve: false, kind: "transfer" })).toEqual({ local: true });
    expect(proposalDecisionOutcome(e, { approve: true, kind: "transfer" })).toMatchObject({ local: false });
  });
});
