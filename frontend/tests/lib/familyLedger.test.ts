import { describe, expect, it } from "vitest";
import {
  acceptInvite,
  addChild,
  approveChore,
  askWithdraw,
  buyGoal,
  catchUpTo,
  closeMonth,
  confirmLixiSplit,
  decideAsk,
  decideGoal,
  dropGoal,
  emptyFamily,
  markChoreDone,
  matchGoal,
  parentSend,
  pocket,
  proposeGoal,
  receive,
  saveToGoal,
  setLixiSplit,
  spend,
  startLixiYear,
  todayChores,
} from "../../src/lib/family";
import type { Child, FamilyState, NewChild } from "../../src/lib/family";
import { newParentCredit } from "../../src/lib/familyMoney";

/* Phản chiếu backend/app/family_ledger.py: backend từ chối lưu khi sổ của con không khớp
 * (tổng các ngăn = tiền nhận − khoản chi − hóa đơn đã trả) hay khi lịch sử cũ bị sửa / xóa.
 * Mọi luồng tiền Nhà Mình ở frontend phải giữ hai điều này, không thì lần lưu bị trả 422. */

const TODAY = "2026-11-02";

function gap(c: Child): number {
  const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
  const pockets = c.pockets.reduce((s, p) => s + p.balance, 0);
  return pockets - (sum(c.incoming) - sum(c.txns) - sum(c.receipts));
}

function expectLedger(before: FamilyState, after: FamilyState) {
  for (const c of after.children) {
    expect(gap(c), `${c.name}: sổ lệch`).toBe(0);
    for (const p of c.pockets) expect(Number.isInteger(p.balance) && p.balance >= 0).toBe(true);
    const old = before.children.find((x) => x.id === c.id);
    if (!old) continue;
    for (const key of ["incoming", "txns", "receipts"] as const) {
      const now = new Map(c[key].map((x) => [x.id, x]));
      for (const x of old[key]) expect(now.get(x.id), `${c.name}: ${key} ${x.id} bị sửa`).toEqual(x);
    }
  }
}

/** Áp từng bước, kiểm sổ sau mỗi bước (như mỗi lần frontend lưu lên backend). */
function run(start: FamilyState, steps: ((s: FamilyState) => FamilyState)[]): FamilyState {
  let s = start;
  for (const step of steps) {
    const next = step(s);
    expectLedger(s, next);
    s = next;
  }
  return s;
}

function make(input: NewChild): [FamilyState, string] {
  const { state, child } = addChild(emptyFamily(TODAY), input);
  expectLedger(emptyFamily(TODAY), state);
  return [acceptInvite(state, child.id, "detail"), child.id];
}
const child = (s: FamilyState, id: string) => s.children.find((c) => c.id === id)!;
const lastAsk = (s: FamilyState, id: string) => child(s, id).asks.at(-1)!.id;

describe("Sổ tiền Nhà Mình khớp sau mọi luồng (phản chiếu backend)", () => {
  it("học xa nhà: chi, gửi thêm, nạp tháng, trả trọ, cuối tháng cất Tiết kiệm, rút Quỹ khóa", () => {
    const [s0, id] = make({ name: "Lan", age: 19, scenario: "study" });
    run(s0, [
      (s) => spend(s, id, { merchant: "Cơm tấm", category: "food", amount: 40_000 }).state,
      (s) => spend(s, id, { merchant: "Áo", category: "other", amount: 900_000 }).state,
      (s) => (child(s, id).asks.length ? decideAsk(s, id, lastAsk(s, id), true) : s),
      (s) => parentSend(s, id, 300_000, "Thêm chút nha"),
      (s) => catchUpTo(s, "2027-01-03"),
      (s) => closeMonth(s, id).state,
      (s) => {
        const saved = pocket(child(s, id), "saving")?.balance ?? 0;
        return saved > 0 ? askWithdraw(s, id, "saving", Math.min(saved, 50_000)) : s;
      },
      (s) => (child(s, id).asks.some((a) => a.status === "pending") ? decideAsk(s, id, lastAsk(s, id), true) : s),
    ]);
  });

  it("tiêu vặt: nạp hằng tuần, chi, xin vượt ngưỡng", () => {
    const [s0, id] = make({ name: "Minh", age: 16, scenario: "allowance" });
    run(s0, [
      (s) => spend(s, id, { merchant: "Trà sữa", category: "food", amount: 30_000 }).state,
      (s) => catchUpTo(s, "2026-11-23"),
      (s) => spend(s, id, { merchant: "Giày", category: "other", amount: 250_000 }).state,
      (s) => (child(s, id).asks.length ? decideAsk(s, id, lastAsk(s, id), true) : s),
    ]);
  });

  it("lì xì hai năm: nhận, chia, chi, năm sau cộng dồn", () => {
    const [s0, id] = make({ name: "Na", age: 12, scenario: "lixi" });
    const gift = (amount: number) => (s: FamilyState) =>
      receive(s, id, "lixi", { from: "Bà ngoại", amount, message: "Học giỏi nha" });
    const split = [
      (s: FamilyState) => setLixiSplit(s, id, [50, 30, 20]),
      (s: FamilyState) => confirmLixiSplit(s, id, "parent"),
      (s: FamilyState) => confirmLixiSplit(s, id, "child"),
    ];
    run(s0, [
      gift(500_000),
      gift(200_000),
      ...split,
      (s) => spend(s, id, { merchant: "Sách", category: "study", amount: 60_000 }).state,
      (s) => startLixiYear(s, id),
      gift(300_000),
      ...split,
    ]);
  });

  it("con nhỏ: việc nhà thưởng tiền, mục tiêu, ba mẹ góp, mua, đổi ý, lì xì", () => {
    const [s0, id] = make({
      name: "Bin",
      age: 9,
      scenario: "kid",
      chores: [{ title: "Rửa xe", reward: { kind: "money", amount: 20_000 }, repeat: "daily", extra: true }],
    });
    const chore = (s: FamilyState) => {
      const r = todayChores(child(s, id), s.today).find((x) => x.run.status === "todo")!.run;
      return approveChore(markChoreDone(s, id, r.id), id, r.id);
    };
    const goal = (price: number) => [
      (s: FamilyState) => proposeGoal(s, id, { title: "Lego", price, image: "box" }),
      (s: FamilyState) => decideGoal(s, id, child(s, id).goals!.at(-1)!.id, true),
    ];
    run(s0, [
      chore,
      ...goal(60_000),
      (s) => catchUpTo(s, "2026-11-03"),
      chore,
      (s) => saveToGoal(s, id, pocket(child(s, id), "spend")!.balance),
      (s) => matchGoal(s, id, 30_000, "Ba góp nè"),
      (s) => buyGoal(s, id, 55_000).state,
      ...goal(500_000),
      (s) => catchUpTo(s, "2026-11-04"),
      chore,
      (s) => dropGoal(s, id),
      // Chưa mở Quỹ Lì Xì: không nhận (không được mất tiền).
      (s) => receive(s, id, "lixi", { from: "Ông nội", amount: 200_000, message: "Ngoan nha" }),
      (s) => startLixiYear(s, id),
      (s) => receive(s, id, "lixi", { from: "Ông nội", amount: 200_000, message: "Ngoan nha" }),
      (s) => confirmLixiSplit(confirmLixiSplit(s, id, "parent"), id, "child"),
      (s) => spend(s, id, { merchant: "Kem", category: "food", amount: 15_000 }).state,
    ]);
  });
});

/* Ba mẹ chuyển tiền cho con đi qua POST …/family/pay: frontend gửi bản đã cộng cho con kèm id khoản
 * nhận mới; backend trừ Quỹ ba mẹ đúng số tiền của khoản đó (backend/tests/test_family_ledger.py). */
describe("Khoản ba mẹ chuyển cho con: tìm đúng khoản để trừ Quỹ", () => {
  it("gửi chút tiền (có bù ngăn hóa đơn): một khoản, đúng số tiền", () => {
    const [s, id] = make({ name: "Lan", age: 19, scenario: "study" });
    const after = parentSend(s, id, 200_000, "Thêm chút nha");
    const credit = newParentCredit(s, after, id);
    expect(credit).toEqual({ id: child(after, id).incoming.at(-1)!.id, amount: 200_000 });
  });

  it("thưởng việc nhà bằng tiền: khoản thưởng, kể cả phần tự vào Mục tiêu", () => {
    const [s0, id] = make({
      name: "Bin",
      age: 9,
      scenario: "kid",
      chores: [{ title: "Rửa xe", reward: { kind: "money", amount: 20_000 }, repeat: "daily", extra: true }],
    });
    let s = proposeGoal(s0, id, { title: "Lego", price: 60_000, image: "box" });
    s = decideGoal(s, id, child(s, id).goals!.at(-1)!.id, true);
    const run = todayChores(child(s, id), s.today)[0].run;
    s = markChoreDone(s, id, run.id);
    const after = approveChore(s, id, run.id);
    expect(newParentCredit(s, after, id)).toMatchObject({ amount: 20_000 });
    expect(child(after, id).choreRuns!.find((r) => r.id === run.id)!.status).toBe("approved");
  });

  it("góp vào mục tiêu nhiều hơn phần còn thiếu: chỉ trừ phần đã góp", () => {
    const [s0, id] = make({ name: "Bin", age: 9, scenario: "kid", chores: [] });
    let s = proposeGoal(s0, id, { title: "Sách", price: 50_000, image: "book" });
    s = decideGoal(s, id, child(s, id).goals!.at(-1)!.id, true);
    const after = matchGoal(s, id, 80_000, "Ba góp nè");
    expect(newParentCredit(s, after, id)).toMatchObject({ amount: 50_000 });
  });

  it("không có khoản mới (VD vượt trần tuần): null, không gọi trừ Quỹ", () => {
    const [s, id] = make({ name: "Lan", age: 19, scenario: "study" });
    expect(newParentCredit(s, s, id)).toBeNull();
    expect(newParentCredit(s, parentSend(s, id, 0, "x"), id)).toBeNull();
  });
});
