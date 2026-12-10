import { describe, expect, it } from "vitest";
import {
  available,
  doneSentence,
  endpointOf,
  endpoints,
  initialPair,
  lockedUntil,
  moneyWords,
  validateTransfer,
} from "../../src/lib/transfer";
import type { TransferState } from "../../src/lib/transfer";
import type { Fund } from "../../src/lib/types";

function fund(p: Partial<Fund> & { id: string }): Fund {
  return {
    name: p.id,
    emoji: "",
    type: "spending",
    balance: 0,
    interest_on: false,
    categories: [],
    ai_locked: false,
    ...p,
  };
}

const state: TransferState = {
  today: "2026-11-02",
  wallet_balance: 100_000,
  funds: [
    fund({ id: "an-uong", name: "Quỹ Ăn uống", balance: 1_200_000 }),
    fund({ id: "vui-choi", name: "Vui chơi", balance: 300_000, ai_locked: true }),
    fund({ id: "muc-tieu", name: "Quỹ Mục tiêu", type: "goal", balance: 2_000_000, saving_lock: { until: "2027-01-05" } }),
    fund({ id: "du-phong", name: "Quỹ Dự phòng", type: "buffer", balance: 6_400_000, target: 6_000_000 }),
  ],
};

const ep = (id: string) => endpointOf(state, id)!;

describe("available", () => {
  it("ví và Quỹ thường: cả số dư; Quỹ ai_locked vẫn chuyển được", () => {
    expect(available(ep("vi"), state.today)).toBe(100_000);
    expect(available(ep("an-uong"), state.today)).toBe(1_200_000);
    expect(available(ep("vui-choi"), state.today)).toBe(300_000);
  });
  it("Quỹ khóa để dành: 0 tới hết hạn, sau đó lại chuyển được", () => {
    expect(available(ep("muc-tieu"), "2026-11-02")).toBe(0);
    expect(available(ep("muc-tieu"), "2027-01-05")).toBe(2_000_000);
    expect(lockedUntil(ep("muc-tieu").fund, "2026-11-02")).toBe("2027-01-05");
    expect(lockedUntil(ep("an-uong").fund, "2026-11-02")).toBeNull();
  });
  it("Dự phòng: chỉ phần vượt mức", () => {
    expect(available(ep("du-phong"), state.today)).toBe(400_000);
    const low = { ...ep("du-phong"), balance: 5_000_000, fund: fund({ id: "du-phong", type: "buffer", balance: 5_000_000, target: 6_000_000 }) };
    expect(available(low, state.today)).toBe(0);
  });
});

describe("validateTransfer", () => {
  it("hợp lệ", () => {
    expect(validateTransfer(state, "an-uong", "vui-choi", 500_000)).toEqual({ valid: true, message: null });
    expect(validateTransfer(state, "vi", "an-uong", 100_000).valid).toBe(true);
    expect(validateTransfer(state, "vui-choi", "vi", 300_000).valid).toBe(true); // ai_locked không chặn
  });
  it("chưa nhập số tiền: không hợp lệ nhưng không báo lỗi", () => {
    expect(validateTransfer(state, "an-uong", "vi", null)).toEqual({ valid: false, message: null });
    expect(validateTransfer(state, "an-uong", "vi", 0)).toEqual({ valid: false, message: null });
  });
  it("hai nơi trùng hoặc không có", () => {
    expect(validateTransfer(state, "an-uong", "an-uong", 1000).message).toContain("khác nhau");
    expect(validateTransfer(state, "an-uong", "khong-co", 1000).valid).toBe(false);
  });
  it("vượt số dư", () => {
    expect(validateTransfer(state, "vi", "an-uong", 100_001).message).toBe("Ví MoMo chỉ còn 100k, chưa đủ 100.001đ.");
    expect(validateTransfer(state, "vui-choi", "vi", 300_001).message).toContain("chỉ còn 300k");
  });
  it("Quỹ khóa để dành: báo ngày mở khóa, tiền vào vẫn được", () => {
    expect(validateTransfer(state, "muc-tieu", "vi", 1000).message).toBe("Quỹ Mục tiêu đang khóa để dành đến 5/1.");
    expect(validateTransfer(state, "vi", "muc-tieu", 50_000).valid).toBe(true);
  });
  it("Dự phòng: chỉ phần vượt mức, báo đúng câu của backend", () => {
    expect(validateTransfer(state, "du-phong", "vi", 400_000).valid).toBe(true);
    expect(validateTransfer(state, "du-phong", "vi", 400_001).message).toBe(
      'Quỹ Dự phòng chỉ dùng qua "Cần tiền gấp"; phần vượt mức dự phòng (400k) bạn chuyển được.',
    );
    expect(validateTransfer(state, "vi", "du-phong", 50_000).valid).toBe(true);
  });
});

describe("endpoints, initialPair, text", () => {
  it("ví đứng đầu, tên Quỹ luôn có chữ Quỹ", () => {
    const e = endpoints(state);
    expect(e[0]).toMatchObject({ id: "vi", name: "Ví MoMo", fund: null });
    expect(e.map((x) => x.name)).toContain("Quỹ Vui chơi");
    expect(e).toHaveLength(5);
  });
  it("chọn sẵn từ query; thiếu hoặc lạ thì tự chọn", () => {
    expect(initialPair(state, "an-uong", "vui-choi")).toEqual({ from: "an-uong", to: "vui-choi" });
    expect(initialPair(state, "an-uong", null)).toEqual({ from: "an-uong", to: "vi" });
    expect(initialPair(state, null, "an-uong")).toEqual({ from: "vi", to: "an-uong" });
    expect(initialPair(state, "vi", null)).toEqual({ from: "vi", to: "an-uong" });
    expect(initialPair(state, null, null)).toEqual({ from: "vi", to: "an-uong" });
    expect(initialPair(state, "lạ", "an-uong")).toEqual({ from: "vi", to: "an-uong" });
    expect(initialPair(state, "an-uong", "an-uong")).toEqual({ from: "an-uong", to: "vi" });
  });
  it("moneyWords giống backend vnd", () => {
    expect(moneyWords(85_000)).toBe("85k");
    expect(moneyWords(1_500_000)).toBe("1,5tr");
    expect(moneyWords(1_000_000)).toBe("1tr");
    expect(moneyWords(85_500)).toBe("85.500đ");
    expect(moneyWords(0)).toBe("0đ");
  });
  it("câu xong việc", () => {
    expect(doneSentence("Quỹ Vui chơi", "Quỹ Ăn uống", 500_000)).toBe("Đã chuyển 500k từ Quỹ Vui chơi sang Quỹ Ăn uống.");
  });
});
