import { describe, expect, it } from "vitest";
import {
  DEFAULT_STUDY,
  acceptInvite,
  addChild,
  adjustSplit,
  advanceDay,
  askWithdraw,
  changeRent,
  checkSpend,
  closeMonth,
  confirmLixiSplit,
  decideAsk,
  dismissStuck,
  emptyFamily,
  forecastShortfall,
  nextDayOfMonth,
  notifyParent,
  parentSend,
  parentView,
  privacyNudge,
  pushedThisWeek,
  receive,
  sendStuck,
  setLixiSplit,
  spend,
  splitAmounts,
  studyPockets,
  todaySpendable,
  totalBalance,
  updateChild,
  weekStart,
} from "../../src/lib/family";
import type { FamilyState, NewChild } from "../../src/lib/family";

const TODAY = "2026-11-02"; // thứ Hai

function withChild(input: NewChild, today = TODAY): [FamilyState, string] {
  const { state, child } = addChild(emptyFamily(today), input);
  return [acceptInvite(state, child.id, "category"), child.id];
}
const kid = (s: FamilyState, id: string) => s.children.find((c) => c.id === id)!;

describe("ngày", () => {
  it("thứ Hai đầu tuần và ngày trong tháng kế tiếp", () => {
    expect(weekStart("2026-11-05")).toBe("2026-11-02");
    expect(weekStart("2026-11-02")).toBe("2026-11-02");
    expect(nextDayOfMonth("2026-11-02", 5)).toBe("2026-11-05");
    expect(nextDayOfMonth("2026-11-06", 5)).toBe("2026-12-05");
    expect(nextDayOfMonth("2026-12-20", 1)).toBe("2027-01-01");
    expect(nextDayOfMonth("2026-11-02", 31)).toBe("2026-11-30");
  });
});

describe("chia tiền giữ đúng tổng", () => {
  it("splitAmounts làm tròn nghìn, phần lẻ vào phần đầu", () => {
    const parts = splitAmounts(1_234_567, [50, 30, 20]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1_234_567);
    expect(parts.slice(1).every((p) => p % 1000 === 0)).toBe(true);
  });
  it("kéo một thanh, tổng phần trăm vẫn 100", () => {
    for (const [i, v] of [[0, 70], [1, 0], [2, 100], [1, 33]] as const) {
      const s = adjustSplit([50, 30, 20], i, v);
      expect(s[0] + s[1] + s[2]).toBe(100);
      expect(s[i]).toBe(v);
    }
  });
  it("bốn ngăn học xa nhà cộng lại bằng tiền tháng; trọ vượt tiền tháng thì không chia", () => {
    const p = studyPockets(DEFAULT_STUDY)!;
    expect(p.reduce((s, x) => s + x.balance, 0)).toBe(DEFAULT_STUDY.monthly);
    expect(studyPockets({ ...DEFAULT_STUDY, rent: 5_000_000 })).toBeNull();
  });
});

describe("Thêm con", () => {
  it("dưới 15 tuổi dùng ví phụ, từ 15 chờ xác minh; con chưa nhận lời mời thì ba mẹ chưa thấy gì", () => {
    const a = addChild(emptyFamily(TODAY), { name: "Bé Na", age: 9, scenario: "lixi" });
    expect(a.child.wallet).toBe("sub");
    expect(parentView(a.child).privacy).toBeNull();
    const b = addChild(a.state, { name: "Minh", age: 16, scenario: "allowance" });
    expect(b.child.wallet).toBe("verify_pending");
  });
});

describe("Lì xì", () => {
  it("chỉ chia khi cả hai cùng chốt; tổng giữ nguyên và Để dành bị khóa", () => {
    let [s, id] = withChild({ name: "Na", age: 9, scenario: "lixi" });
    s = receive(s, id, "lixi", { from: "Bác Hai", amount: 500_000, message: "Học giỏi nha" });
    s = receive(s, id, "lixi", { from: "Cô Ba", amount: 200_000, message: "Mau lớn" });
    s = setLixiSplit(s, id, [50, 30, 20]);
    s = confirmLixiSplit(s, id, "parent");
    expect(kid(s, id).lixi!.stage).toBe("splitting");
    s = confirmLixiSplit(s, id, "child");
    const c = kid(s, id);
    expect(c.lixi!.stage).toBe("done");
    expect(totalBalance(c)).toBe(700_000);
    expect(c.pockets.find((p) => p.id === "lx-1")).toMatchObject({ balance: 210_000, locked: true });
  });
  it("rút từ Để dành phải chờ ba mẹ duyệt; duyệt thì chuyển sang Tiêu dần, tổng không đổi", () => {
    let [s, id] = withChild({ name: "Na", age: 9, scenario: "lixi" });
    s = receive(s, id, "lixi", { from: "Bác", amount: 1_000_000, message: "" });
    s = confirmLixiSplit(confirmLixiSplit(s, id, "parent"), id, "child");
    s = askWithdraw(s, id, "lx-1", 100_000);
    const ask = kid(s, id).asks[0];
    expect(kid(s, id).pockets.find((p) => p.id === "lx-1")!.balance).toBe(300_000);
    s = decideAsk(s, id, ask.id, true);
    expect(kid(s, id).pockets.find((p) => p.id === "lx-1")!.balance).toBe(200_000);
    expect(kid(s, id).pockets.find((p) => p.id === "lx-0")!.balance).toBe(600_000);
    expect(totalBalance(kid(s, id))).toBe(1_000_000);
  });
});

describe("Tiền tiêu vặt", () => {
  it("khoản nhỏ trừ luôn, vượt ngưỡng thì xin duyệt, danh mục chặn thì từ chối", () => {
    let [s, id] = withChild({ name: "Minh", age: 13, scenario: "allowance" });
    const c = kid(s, id);
    expect(checkSpend(c, { merchant: "Steam", category: "game", amount: 20_000 })).toBe("blocked");
    let r = spend(s, id, { merchant: "Trà sữa", category: "food", amount: 35_000 });
    expect(r.outcome).toBe("ok");
    s = r.state;
    expect(totalBalance(kid(s, id))).toBe(165_000);
    r = spend(s, id, { merchant: "Fahasa", category: "study", amount: 150_000 });
    expect(r.outcome).toBe("needs_ok");
    s = r.state;
    expect(totalBalance(kid(s, id))).toBe(165_000);
    expect(s.notices.at(-1)).toMatchObject({ kind: "ask", pushed: true });
    s = decideAsk(s, id, kid(s, id).asks[0].id, true);
    expect(totalBalance(kid(s, id))).toBe(15_000);
    expect(s.notices.at(-1)!.done).toBe(true);
  });
  it("hôm nay tiêu được = tiền còn chia đều tới thứ Hai sau", () => {
    const [s, id] = withChild({ name: "Minh", age: 13, scenario: "allowance" });
    // 200k, 7 ngày tới thứ Hai sau
    expect(todaySpendable(kid(s, id), TODAY)).toBe(28_000);
  });
});

describe("Học xa nhà", () => {
  it("hôm nay tiêu được chỉ tính Ăn uống + Tự do, trừ phần đã tiêu hôm nay", () => {
    let [s, id] = withChild({ name: "Lan", age: 19, scenario: "study" });
    const before = todaySpendable(kid(s, id), TODAY);
    // 1,9tr / 29 ngày (tới 1/12)
    expect(before).toBe(65_000);
    s = spend(s, id, { merchant: "Cơm tấm", category: "food", amount: 40_000 }).state;
    expect(todaySpendable(kid(s, id), TODAY)).toBe(25_000);
    expect(kid(s, id).pockets.find((p) => p.id === "rent")!.balance).toBe(1_800_000);
  });
  it("cuối tháng tiền dư vào Tiết kiệm, tổng không đổi, ba mẹ nhận lời khen", () => {
    const [s0, id] = withChild({ name: "Lan", age: 19, scenario: "study" });
    const { state, saved } = closeMonth(s0, id);
    expect(saved).toBe(1_900_000);
    expect(totalBalance(kid(state, id))).toBe(totalBalance(kid(s0, id)));
    expect(state.notices.at(-1)!.kind).toBe("praise");
  });
  it("sang ngày nạp: nạp đủ các ngăn, tổng tăng đúng tiền tháng", () => {
    let [s, id] = withChild({ name: "Lan", age: 19, scenario: "study" }, "2026-11-30");
    const before = totalBalance(kid(s, id));
    s = advanceDay(s); // 1/12: đóng tháng + nạp
    const c = kid(s, id);
    expect(totalBalance(c)).toBe(before + DEFAULT_STUDY.monthly);
    expect(c.pockets.find((p) => p.id === "rent")!.balance).toBe(DEFAULT_STUDY.rent);
    expect(c.pockets.find((p) => p.id === "saving")!.balance).toBe(1_900_000);
  });
});

describe("Con hơi kẹt", () => {
  function shortRent(): [FamilyState, string] {
    const [s, id] = withChild({ name: "Lan", age: 19, scenario: "study" });
    return [changeRent(s, id, 2_200_000), id];
  }

  it("dự báo thiếu tiền trọ: chỉ con thấy, ba mẹ chưa nhận gì", () => {
    const [s, id] = shortRent();
    expect(forecastShortfall(kid(s, id), TODAY)).toEqual({ amount: 400_000, dueDate: "2026-11-05" });
    expect(kid(s, id).stuck[0]).toMatchObject({ source: "forecast", status: "asked_child", shortfall: 400_000 });
    expect(s.notices).toHaveLength(0);
  });

  it("con gửi: ba mẹ nhận câu con chọn; không kèm số thì không có số", () => {
    const [s0, id] = shortRent();
    const s = sendStuck(s0, id, kid(s0, id).stuck[0].id, "Ba mẹ gọi con chút nhé", null);
    const n = s.notices.at(-1)!;
    expect(n).toMatchObject({ kind: "stuck", pushed: true });
    expect(n.text).toContain("Ba mẹ gọi con chút nhé");
    expect(n.text).not.toMatch(/\d+k|tr\b/);
  });

  it("ba mẹ gửi tiền: bù ngăn Trọ trước, tổng tăng đúng số gửi, lời nhắc xong", () => {
    const [s0, id] = shortRent();
    let s = sendStuck(s0, id, kid(s0, id).stuck[0].id, "Tháng này con hơi hụt chút ạ", 400_000);
    const before = totalBalance(kid(s, id));
    s = parentSend(s, id, 500_000, "Ba mẹ gửi con, có gì cứ gọi nha");
    const c = kid(s, id);
    expect(totalBalance(c)).toBe(before + 500_000);
    expect(c.pockets.find((p) => p.id === "rent")!.balance).toBe(2_200_000);
    expect(c.incoming.at(-1)!.message).toBe("Ba mẹ gửi con, có gì cứ gọi nha");
    expect(forecastShortfall(c, TODAY)).toBeNull();
    expect(s.notices.every((n) => n.done)).toBe(true);
  });

  it("con im lặng, đã bật cảnh báo, sát hạn vẫn thiếu: ba mẹ nhận lời nhắc chung, không số", () => {
    let [s] = shortRent();
    s = advanceDay(s); // 3/11, còn 2 ngày
    expect(s.notices).toHaveLength(0);
    s = advanceDay(s); // 4/11, còn 1 ngày
    const n = s.notices.at(-1)!;
    expect(n.kind).toBe("stuck_generic");
    expect(n.text).not.toMatch(/\d/);
  });

  it("tiền tháng về trước hạn trọ thì không báo thiếu (cuối tháng, ngăn Trọ vừa trả xong)", () => {
    let [s, id] = withChild({ name: "Lan", age: 19, scenario: "study" }, "2026-12-29");
    s = updateChild(s, id, (c) => ({
      ...c,
      billsPaidFor: "2026-12",
      pockets: c.pockets.map((p) => (p.id === "rent" || p.id === "utilities" ? { ...p, balance: 0 } : p)),
    }));
    expect(forecastShortfall(kid(s, id), "2026-12-31")).toBeNull();
    s = advanceDay(advanceDay(s)); // 31/12: hạn trọ 5/1 còn 5 ngày, tiền về 1/1
    expect(s.notices.filter((n) => n.kind === "stuck_generic")).toHaveLength(0);
  });

  it("con chọn tự lo thì không báo ba mẹ", () => {
    let [s, id] = shortRent();
    s = dismissStuck(s, id, kid(s, id).stuck[0].id);
    s = advanceDay(advanceDay(s));
    expect(s.notices).toHaveLength(0);
  });

  it("con tắt cảnh báo tự động thì cũng không báo", () => {
    let [s] = shortRent();
    s = { ...s, children: s.children.map((c) => ({ ...c, autoAlert: false })) };
    s = advanceDay(advanceDay(s));
    expect(s.notices).toHaveLength(0);
  });
});

describe("Thông báo cho ba mẹ", () => {
  it("tối đa 2 thông báo thường mỗi tuần, phần còn lại vào bản tin tuần; việc con gửi luôn tới", () => {
    let [s, id] = withChild({ name: "Lan", age: 19, scenario: "study" });
    for (let i = 0; i < 4; i++) s = notifyParent(s, { childId: id, kind: "praise", text: `khen ${i}` });
    expect(s.notices.map((n) => n.pushed)).toEqual([true, true, false, false]);
    expect(pushedThisWeek(s)).toBe(2);
    s = notifyParent(s, { childId: id, kind: "ask", text: "xin" });
    expect(s.notices.at(-1)!.pushed).toBe(true);
    s = { ...s, today: "2026-11-09" };
    s = notifyParent(s, { childId: id, kind: "info", text: "tuần mới" });
    expect(s.notices.at(-1)!.pushed).toBe(true);
  });
});

describe("Riêng tư", () => {
  it("ba mẹ chỉ thấy đúng mức con chọn", () => {
    let [s, id] = withChild({ name: "Minh", age: 13, scenario: "allowance" });
    s = spend(s, id, { merchant: "Trà sữa", category: "food", amount: 30_000 }).state;
    s = spend(s, id, { merchant: "Xe buýt", category: "transport", amount: 7_000 }).state;
    expect(parentView(kid(s, id))).toMatchObject({ privacy: "category", spent: 37_000 });
    expect(parentView(kid(s, id)).txns).toBeUndefined();
    s = acceptInvite(s, id, "total");
    expect(parentView(kid(s, id)).byCategory).toBeUndefined();
  });
  it("con lớn hơn mức ba mẹ đang xem thì gợi ý nới quyền", () => {
    let [s, id] = withChild({ name: "Minh", age: 16, scenario: "allowance" });
    s = acceptInvite(s, id, "detail");
    expect(privacyNudge(kid(s, id))).toBe("total");
    s = acceptInvite(s, id, "total");
    expect(privacyNudge(kid(s, id))).toBeNull();
  });
});

describe("Theo ngày của app", () => {
  it("chưa có con: chỉ đổi ngày; có con: qua từng ngày, không bỏ ngày nạp", async () => {
    const { catchUpTo, childStatus } = await import("../../src/lib/family");
    expect(catchUpTo(emptyFamily(TODAY), "2026-12-02").today).toBe("2026-12-02");
    let [s, id] = withChild({ name: "Lan", age: 19, scenario: "study" }, "2026-11-29");
    const before = totalBalance(kid(s, id));
    s = catchUpTo(s, "2026-12-02");
    expect(s.today).toBe("2026-12-02");
    expect(totalBalance(kid(s, id))).toBe(before + DEFAULT_STUDY.monthly);
    expect(catchUpTo(s, "2026-11-01")).toBe(s);
    expect(childStatus(s, kid(s, id)).tone).toBe("ok");
  });
});
