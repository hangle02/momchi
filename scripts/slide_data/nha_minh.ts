/* Số liệu slide cho Nhà Mình: chạy đúng các hàm trong frontend/src/lib/family.ts (không gọi AI, không mạng).
 * Chạy lại:  cd frontend && npx vite-node ../scripts/slide_data/nha_minh.ts > ../docs/eval/<ngày>-nha-minh.json
 * Kết quả xác định (không ngẫu nhiên): chạy lại ra đúng số. */
import {
  acceptInvite,
  addChild,
  advanceDay,
  changeRent,
  checkSpend,
  confirmLixiSplit,
  emptyFamily,
  receive,
  sendStuck,
  spend,
  todaySpendable,
  totalBalance,
} from "../../frontend/src/lib/family";
import type { Category, FamilyState } from "../../frontend/src/lib/family";

const START = "2026-11-02";
const kid = (s: FamilyState) => s.children[0];

/* ---------- 1. Con học xa nhà: 90 ngày, hai kiểu con ---------- */
// Hằng, 20 tuổi: mỗi tháng 6tr (ngày 1), trọ 2,8tr (ngày 5), điện nước 400k.
// Nhịp chi: khoản cần = ngày thường cơm trưa 60k + đi lại 20k, chủ nhật đi chợ 180k (≈ 2,5tr/tháng, vừa
// phần ăn uống + tự do 2,8tr); khoản muốn = thứ 7 ăn ngoài 150k, cách tuần xem phim 90k (cộng lại ≈ 3,4tr).
// - "khong_nhin": con tiêu theo ý muốn, không nhìn con số.
// - "nhin_so": khoản cần (cơm trưa, đi lại, đi chợ) vẫn chi; khoản muốn (ăn cuối tuần, xem phim) chỉ chi
//   khi còn nằm trong "Hôm nay còn tiêu được".
type Want = { merchant: string; category: Category; amount: number; need: boolean };

function dayPlan(iso: string, i: number): Want[] {
  const dow = new Date(iso + "T00:00:00Z").getUTCDay(); // 0 = CN
  if (dow === 0) return [{ merchant: "Đi chợ", category: "food", amount: 180_000, need: true }];
  if (dow === 6) {
    const out: Want[] = [{ merchant: "Ăn cuối tuần", category: "food", amount: 150_000, need: false }];
    if (i % 14 < 7) out.push({ merchant: "Xem phim", category: "fun", amount: 90_000, need: false });
    return out;
  }
  return [
    { merchant: "Cơm trưa", category: "food", amount: 60_000, need: true },
    { merchant: "Xe buýt / Grab", category: "transport", amount: 20_000, need: true },
  ];
}

function runStudy(followNumber: boolean) {
  let s = addChild(emptyFamily(START), {
    name: "Hằng",
    age: 20,
    scenario: "study",
    study: { monthly: 6_000_000, depositDay: 1, rent: 2_800_000, rentDay: 5, utilities: 400_000 },
  }).state;
  s = acceptInvite(s, "c1", "total");
  const days: { date: string; today_left: number; wallet_total: number; spent: number; declined: number }[] = [];
  let txCount = 0;
  let needMissed = 0;
  let savedByMonth: number[] = [];
  for (let i = 0; i < 90; i++) {
    const date = s.today;
    const left = todaySpendable(kid(s), date);
    let spent = 0;
    let declined = 0;
    for (const p of dayPlan(date, i)) {
      const want = { merchant: p.merchant, category: p.category, amount: p.amount };
      if (followNumber && !p.need && spent + p.amount > left) continue; // con tự bớt khoản muốn
      if (checkSpend(kid(s), want) === "ok") {
        s = spend(s, "c1", want).state;
        spent += p.amount;
        txCount++;
      } else {
        declined++;
        if (p.need) needMissed++;
      }
    }
    days.push({ date, today_left: left, wallet_total: totalBalance(kid(s)), spent, declined });
    const savingBefore = kid(s).pockets.find((p) => p.id === "saving")?.balance ?? 0;
    s = advanceDay(s);
    const savingAfter = kid(s).pockets.find((p) => p.id === "saving")?.balance ?? 0;
    if (savingAfter !== savingBefore) savedByMonth = [...savedByMonth, savingAfter - savingBefore];
  }
  const c = kid(s);
  return {
    days,
    receipts: c.receipts.map((r) => ({ date: r.date, title: r.title, amount: r.amount })),
    rent_paid_on_time: c.receipts.filter((r) => r.title.startsWith("Tiền trọ") && Number(r.date.slice(8)) === 5).length,
    rent_months: c.receipts.filter((r) => r.title.startsWith("Tiền trọ")).length,
    days_out_of_money: days.filter((d) => d.declined > 0).length,
    need_missed: needMissed,
    saved_by_month: savedByMonth,
    saving_end: c.pockets.find((p) => p.id === "saving")?.balance ?? 0,
    transactions: txCount,
    parent_pushed: s.notices.filter((n) => n.pushed).length,
    parent_notices: s.notices.map((n) => ({ date: n.date, kind: n.kind, pushed: n.pushed })),
  };
}

const study = { khong_nhin: runStudy(false), nhin_so: runStudy(true) };

/* ---------- 2. "Con hơi kẹt": tiền trọ tăng lên 3,2tr ---------- */
let k = addChild(emptyFamily(START), {
  name: "Hằng",
  age: 20,
  scenario: "study",
  study: { monthly: 6_000_000, depositDay: 1, rent: 2_800_000, rentDay: 5, utilities: 400_000 },
}).state;
k = acceptInvite(k, "c1", "total");
k = changeRent(k, "c1", 3_200_000);
const seenByChild = kid(k).stuck[0];
const parentBefore = k.notices.length;
let silent = k;
const timeline: { date: string; child_sees: string; parent_gets: string }[] = [
  { date: silent.today, child_sees: `Ví có thể thiếu ${seenByChild.shortfall} cho tiền trọ`, parent_gets: "" },
];
for (let i = 0; i < 3; i++) {
  silent = advanceDay(silent);
  const n = silent.notices.at(-1);
  timeline.push({ date: silent.today, child_sees: "", parent_gets: n && silent.notices.length > parentBefore ? n.text : "" });
}
const replied = sendStuck(k, "c1", seenByChild.id, "Tháng này tiền trọ tăng, con hơi hụt chút ạ", null);
const stuck = {
  shortfall: seenByChild.shortfall,
  due: seenByChild.dueDate,
  parent_notices_before_child_acts: parentBefore,
  silent_timeline: timeline,
  when_child_replies: replied.notices.at(-1)?.text,
  digits_in_parent_text: /\d/.test(replied.notices.at(-1)?.text ?? ""),
};

/* ---------- 3. Lì xì: 5 lời chúc, chia 50/30/20 ---------- */
let l = acceptInvite(addChild(emptyFamily("2027-02-06"), { name: "Na", age: 9, scenario: "lixi" }).state, "c1", "category");
const gifts = [
  ["Ông bà nội", 500_000],
  ["Bác Hai", 200_000],
  ["Cô Út", 100_000],
  ["Chú Tư", 200_000],
  ["Dì Năm", 150_000],
] as const;
for (const [from, amount] of gifts) l = receive(l, "c1", "lixi", { from, amount, message: "Năm mới mau lớn" });
const before = totalBalance(kid(l));
l = confirmLixiSplit(confirmLixiSplit(l, "c1", "parent"), "c1", "child");
const lixi = {
  total: before,
  split: kid(l).pockets.filter((p) => p.id !== "lixi").map((p) => ({ name: p.name, amount: p.balance, locked: !!p.locked })),
  conserved: totalBalance(kid(l)) === before,
};

console.log(JSON.stringify({ study, stuck, lixi }, null, 1));
