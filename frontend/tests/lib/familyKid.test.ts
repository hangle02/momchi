import { describe, expect, it } from "vitest";
import {
  acceptInvite,
  addChild,
  addChore,
  advanceDay,
  approveChore,
  askWithdraw,
  buyGoal,
  checkSpend,
  childStatus,
  choresToGo,
  choresWaiting,
  confirmLixiSplit,
  decideAsk,
  decideGoal,
  dropGoal,
  emptyFamily,
  goalSaved,
  lixiGiftsThisYear,
  markChoreDone,
  matchGoal,
  pocket,
  proposeGoal,
  pushedThisWeek,
  receive,
  redoChore,
  rewardRoom,
  saveToGoal,
  setChorePaused,
  spend,
  startLixiYear,
  todayChores,
  totalBalance,
} from "../../src/lib/family";
import type { Child, FamilyState, NewChild } from "../../src/lib/family";

const TODAY = "2026-11-02"; // thứ Hai

function withKid(input: Partial<NewChild> = {}): [FamilyState, string] {
  const { state, child } = addChild(emptyFamily(TODAY), { name: "Bin", age: 9, scenario: "kid", chores: [], ...input });
  return [acceptInvite(state, child.id, "detail"), child.id];
}
const kid = (s: FamilyState, id: string): Child => s.children.find((c) => c.id === id)!;
const bal = (s: FamilyState, id: string, pid: string) => pocket(kid(s, id), pid)?.balance ?? 0;

/** Con đặt mục tiêu và ba mẹ đồng ý. */
function withGoal(s: FamilyState, id: string, price = 100_000): FamilyState {
  const p = proposeGoal(s, id, { title: "Bộ lego", price, image: "box" });
  return decideGoal(p, id, kid(p, id).goals!.at(-1)!.id, true);
}
/** Con báo xong rồi ba mẹ khen một nhiệm vụ (theo tên). */
function doAndApprove(s: FamilyState, id: string, title: string): FamilyState {
  const run = todayChores(kid(s, id), s.today).find((x) => x.chore.title === title && x.run.status === "todo")!.run;
  const done = markChoreDone(s, id, run.id);
  return approveChore(done, id, run.id);
}

describe("Con nhỏ: tạo", () => {
  it("ví phụ, ba ngăn (Mục tiêu và Để dành khóa), số dư 0, nhiệm vụ gợi ý mặc định", () => {
    const { child } = addChild(emptyFamily(TODAY), { name: "Bin", age: 9, scenario: "kid" });
    expect(child.wallet).toBe("sub");
    expect(child.pockets.map((p) => [p.id, p.balance, !!p.locked])).toEqual([
      ["spend", 0, false],
      ["goal", 0, true],
      ["save", 0, true],
    ]);
    expect(child.chores!.map((h) => [h.title, h.reward.kind, h.extra])).toEqual([
      ["Dọn giường", "star", false],
      ["Tự soạn cặp", "star", false],
      ["Rửa xe cùng ba", "money", true],
    ]);
    // Mỗi nhiệm vụ có sẵn một lần làm cho kỳ hiện tại.
    expect(todayChores(child, TODAY)).toHaveLength(3);
  });

  it("tiền thưởng phải là bội số 1.000đ và không quá trần tuần; sao từ 1 đến 5", () => {
    const [s, id] = withKid();
    expect(addChore(s, id, { title: "Lau nhà", reward: { kind: "money", amount: 60_000 }, repeat: "once" })).toBe(s);
    expect(addChore(s, id, { title: "Lau nhà", reward: { kind: "money", amount: 5_500 }, repeat: "once" })).toBe(s);
    expect(addChore(s, id, { title: "Lau nhà", reward: { kind: "star", stars: 6 }, repeat: "once" })).toBe(s);
    expect(addChore(s, id, { title: "  ", reward: { kind: "star", stars: 1 }, repeat: "once" })).toBe(s);
    const ok = addChore(s, id, { title: "Lau nhà", reward: { kind: "money", amount: 20_000 }, repeat: "once" });
    expect(kid(ok, id).chores).toHaveLength(1);
  });
});

describe("Con nhỏ: nhiệm vụ", () => {
  it("vòng đời: chưa làm → con báo xong → ba mẹ khen; không có đường khen khi con chưa báo", () => {
    let [s, id] = withKid({ chores: [{ title: "Dọn giường", reward: { kind: "star", stars: 2 }, repeat: "daily" }] });
    const run = todayChores(kid(s, id), TODAY)[0].run;
    expect(approveChore(s, id, run.id)).toBe(s);
    s = markChoreDone(s, id, run.id);
    expect(choresWaiting(kid(s, id))).toHaveLength(1);
    s = approveChore(s, id, run.id);
    expect(kid(s, id).stars).toBe(2);
    expect(totalBalance(kid(s, id))).toBe(0); // sao không phải tiền
    expect(choresWaiting(kid(s, id))).toHaveLength(0);
  });

  it("làm lại: về chưa làm kèm câu chọn sẵn, không trừ gì", () => {
    let [s, id] = withKid({ chores: [{ title: "Rửa chén", reward: { kind: "star", stars: 1 }, repeat: "daily" }] });
    const run = todayChores(kid(s, id), TODAY)[0].run;
    s = redoChore(markChoreDone(s, id, run.id), id, run.id, "Còn chút xíu nữa thôi");
    const r = kid(s, id).choreRuns!.find((x) => x.id === run.id)!;
    expect(r.status).toBe("todo");
    expect(r.redoNote).toBe("Còn chút xíu nữa thôi");
    expect(kid(s, id).stars).toBe(0);
  });

  it("một thông báo gom cho ba mẹ, không tính vào trần 2 thông báo thường mỗi tuần, tự đóng khi xem hết", () => {
    let [s, id] = withKid({
      chores: [
        { title: "Dọn giường", reward: { kind: "star", stars: 1 }, repeat: "daily" },
        { title: "Soạn cặp", reward: { kind: "star", stars: 1 }, repeat: "daily" },
      ],
    });
    const runs = todayChores(kid(s, id), TODAY).map((x) => x.run.id);
    s = markChoreDone(markChoreDone(s, id, runs[0]), id, runs[1]);
    const open = s.notices.filter((n) => n.kind === "chore" && !n.done);
    expect(open).toHaveLength(1);
    expect(open[0].text).toBe("Bin làm xong 2 việc, ba mẹ xem nhé.");
    expect(open[0].pushed).toBe(true);
    expect(pushedThisWeek(s)).toBe(0);
    expect(childStatus(s, kid(s, id)).text).toBe("Bin làm xong 2 việc, chờ ba mẹ xem");
    s = approveChore(approveChore(s, id, runs[0]), id, runs[1]);
    expect(s.notices.filter((n) => n.kind === "chore" && !n.done)).toHaveLength(0);
  });

  it("sang kỳ mới: tạo lần làm mới, lần cũ chưa làm hết hạn lặng lẽ, không thông báo, không tạo trùng", () => {
    let [s, id] = withKid({
      chores: [
        { title: "Dọn giường", reward: { kind: "star", stars: 1 }, repeat: "daily" },
        { title: "Rửa xe", reward: { kind: "money", amount: 10_000 }, repeat: "weekly" },
      ],
    });
    const notices = s.notices.length;
    s = advanceDay(s); // thứ Ba
    s = advanceDay(advanceDay(s)); // chạy nhiều ngày
    const c = kid(s, id);
    const daily = c.choreRuns!.filter((r) => r.choreId === c.chores![0].id);
    expect(daily.map((r) => r.status)).toEqual(["expired", "expired", "expired", "todo"]);
    expect(c.choreRuns!.filter((r) => r.choreId === c.chores![1].id)).toHaveLength(1); // cùng tuần
    expect(s.notices.length).toBe(notices);
    expect(totalBalance(c)).toBe(0);
  });

  it("tạm dừng: không tạo lần làm mới; bật lại thì có", () => {
    let [s, id] = withKid({ chores: [{ title: "Dọn giường", reward: { kind: "star", stars: 1 }, repeat: "daily" }] });
    const hid = kid(s, id).chores![0].id;
    s = advanceDay(setChorePaused(s, id, hid, true));
    expect(todayChores(kid(s, id), s.today)).toHaveLength(0);
    s = setChorePaused(s, id, hid, false);
    expect(todayChores(kid(s, id), s.today)).toHaveLength(1);
  });
});

describe("Con nhỏ: thưởng tiền", () => {
  const money = [{ title: "Rửa xe", reward: { kind: "money" as const, amount: 20_000 }, repeat: "daily" as const }];

  it("chưa có mục tiêu: vào Tiêu dần; có mục tiêu: vào Mục tiêu; tổng tăng đúng số thưởng", () => {
    let [s, id] = withKid({ chores: money });
    s = doAndApprove(s, id, "Rửa xe");
    expect(bal(s, id, "spend")).toBe(20_000);
    expect(kid(s, id).incoming.at(-1)).toMatchObject({ kind: "reward", amount: 20_000, message: "Thưởng: Rửa xe" });
    s = withGoal(advanceDay(s), id);
    s = doAndApprove(s, id, "Rửa xe");
    expect(bal(s, id, "goal")).toBe(20_000);
    expect(totalBalance(kid(s, id))).toBe(40_000);
  });

  it("trần tuần: thưởng vượt trần không làm gì; sang thứ Hai thì đặt lại; thưởng sao không tính", () => {
    let [s, id] = withKid({ chores: money, kid: { weeklyCap: 40_000, threshold: 50_000, blocked: [], goalShare: 100 } });
    s = doAndApprove(s, id, "Rửa xe");
    s = doAndApprove(advanceDay(s), id, "Rửa xe");
    expect(rewardRoom(kid(s, id), s.today)).toBe(0);
    s = advanceDay(s);
    const run = todayChores(kid(s, id), s.today)[0].run;
    s = markChoreDone(s, id, run.id);
    expect(approveChore(s, id, run.id)).toBe(s); // chạm trần: giữ nguyên, việc vẫn chờ
    while (s.today < "2026-11-09") s = advanceDay(s);
    expect(rewardRoom(kid(s, id), s.today)).toBe(40_000);
  });

  it("ước số việc còn lại theo thưởng trung bình; chưa có thưởng tiền thì không ước", () => {
    let [s, id] = withKid({ chores: money });
    s = withGoal(s, id, 100_000);
    expect(choresToGo(kid(s, id), s.today)).toBeNull();
    s = doAndApprove(s, id, "Rửa xe");
    expect(choresToGo(kid(s, id), s.today)).toBe(4); // còn 80k, mỗi việc 20k
  });
});

describe("Con nhỏ: mục tiêu", () => {
  it("con đặt thì chờ ba mẹ; chưa đồng ý thì chưa bỏ tiền vào, chưa mua được; mỗi lúc một mục tiêu", () => {
    let [s, id] = withKid();
    s = receive(s, id, "spend", { from: "Ba mẹ", amount: 50_000, message: "" });
    s = proposeGoal(s, id, { title: "Bộ lego", price: 100_000, image: "box" });
    expect(s.notices.at(-1)).toMatchObject({ kind: "goal", pushed: true });
    expect(proposeGoal(s, id, { title: "Truyện", price: 30_000, image: "book" })).toBe(s);
    expect(saveToGoal(s, id, 10_000)).toBe(s);
    expect(buyGoal(s, id).outcome).toBe("no_goal");
    expect(childStatus(s, kid(s, id)).text).toBe("Bin muốn để dành mua Bộ lego");
  });

  it("ba mẹ bàn thêm: mục tiêu đóng, con đặt lại được", () => {
    let [s, id] = withKid();
    s = proposeGoal(s, id, { title: "Điện thoại", price: 5_000_000, image: "box" });
    s = decideGoal(s, id, kid(s, id).goals![0].id, false);
    expect(kid(s, id).goals![0].status).toBe("declined");
    expect(s.notices.at(-1)!.done).toBe(true);
    s = proposeGoal(s, id, { title: "Bộ màu", price: 80_000, image: "sparkle" });
    expect(kid(s, id).goals).toHaveLength(2);
  });

  it("bỏ tiền vào mục tiêu giữ nguyên tổng; không bỏ quá số đang có", () => {
    let [s, id] = withKid();
    s = withGoal(receive(s, id, "spend", { from: "Ba mẹ", amount: 50_000, message: "" }), id);
    expect(saveToGoal(s, id, 60_000)).toBe(s);
    s = saveToGoal(s, id, 30_000);
    expect([bal(s, id, "spend"), bal(s, id, "goal"), totalBalance(kid(s, id))]).toEqual([20_000, 30_000, 50_000]);
  });

  it("ba mẹ góp thêm tối đa tới khi đủ giá", () => {
    let [s, id] = withKid();
    s = withGoal(s, id, 100_000);
    s = matchGoal(s, id, 150_000, "Ba mẹ góp với con");
    expect(goalSaved(kid(s, id))).toBe(100_000);
    expect(kid(s, id).incoming.at(-1)).toMatchObject({ kind: "match", amount: 100_000, to: "goal" });
    expect(matchGoal(s, id, 10_000, "")).toBe(s);
  });

  it("đủ tiền thì con tự mua, không cần ba mẹ duyệt; tiền thừa về Tiêu dần; tổng giảm đúng giá; ba mẹ nhận lời khen", () => {
    let [s, id] = withKid();
    s = withGoal(receive(s, id, "spend", { from: "Ba mẹ", amount: 120_000, message: "" }), id, 100_000);
    s = saveToGoal(s, id, 90_000);
    expect(buyGoal(s, id).outcome).toBe("not_enough");
    s = saveToGoal(s, id, 30_000); // Mục tiêu 120k
    const r = buyGoal(s, id, 95_000); // mua rẻ hơn giá đặt
    expect(r.outcome).toBe("ok");
    s = r.state;
    const c = kid(s, id);
    expect([bal(s, id, "goal"), bal(s, id, "spend"), totalBalance(c)]).toEqual([0, 25_000, 25_000]);
    expect(c.goals![0]).toMatchObject({ status: "bought", paid: 95_000, boughtAt: TODAY });
    expect(c.txns.at(-1)).toMatchObject({ merchant: "Bộ lego", amount: 95_000 });
    expect(c.asks).toHaveLength(0);
    expect(s.notices.at(-1)).toMatchObject({ kind: "praise" });
    expect(s.notices.at(-1)!.text).toContain("đã tự mua được Bộ lego sau 0 ngày");
  });

  it("giá thật cao hơn giá đặt quá 20% thì không mua", () => {
    let [s, id] = withKid();
    s = withGoal(s, id, 100_000);
    s = matchGoal(s, id, 100_000, "");
    expect(buyGoal(s, id, 121_000).outcome).toBe("too_high");
    expect(buyGoal(s, id, 120_000).outcome).toBe("not_enough"); // trong mức chênh nhưng Mục tiêu chỉ có 100k
  });

  it("đổi ý: tiền Mục tiêu về Tiêu dần, tổng giữ nguyên, ba mẹ nhận tin", () => {
    let [s, id] = withKid();
    s = withGoal(s, id, 100_000);
    s = matchGoal(s, id, 40_000, "");
    s = dropGoal(s, id);
    expect([bal(s, id, "goal"), bal(s, id, "spend"), totalBalance(kid(s, id))]).toEqual([0, 40_000, 40_000]);
    expect(kid(s, id).goals![0].status).toBe("dropped");
    expect(s.notices.at(-1)).toMatchObject({ kind: "info" });
  });

  it("Mục tiêu khóa: rút ra trước khi đạt phải xin ba mẹ", () => {
    let [s, id] = withKid();
    s = matchGoal(withGoal(s, id), id, 50_000, "");
    s = askWithdraw(s, id, "goal", 20_000);
    expect(bal(s, id, "goal")).toBe(50_000);
    s = decideAsk(s, id, kid(s, id).asks[0].id, true);
    expect([bal(s, id, "goal"), bal(s, id, "spend")]).toEqual([30_000, 20_000]);
  });

  it("tiêu từ Tiêu dần theo luật: game bị chặn, khoản lớn cần ba mẹ duyệt", () => {
    let [s, id] = withKid();
    s = receive(s, id, "spend", { from: "Ba mẹ", amount: 100_000, message: "" });
    expect(checkSpend(kid(s, id), { merchant: "Nạp game", category: "game", amount: 10_000 })).toBe("blocked");
    expect(spend(s, id, { merchant: "Sách", category: "study", amount: 60_000 }).outcome).toBe("needs_ok");
    expect(spend(s, id, { merchant: "Kem", category: "food", amount: 15_000 }).outcome).toBe("ok");
  });
});

describe("Lì xì năm thứ hai", () => {
  function lixiYear(s: FamilyState, id: string, gifts: number[]): FamilyState {
    for (const [i, amount] of gifts.entries()) s = receive(s, id, "lixi", { from: `Họ hàng ${i}`, amount, message: "" });
    return confirmLixiSplit(confirmLixiSplit(s, id, "parent"), id, "child");
  }

  it("cộng dồn vào ngăn đã có, không mất số dư năm trước; sổ lì xì có hai dòng", () => {
    const { state, child } = addChild(emptyFamily("2027-02-10"), { name: "Na", age: 9, scenario: "lixi" });
    let s = acceptInvite(state, child.id, "detail");
    const id = child.id;
    s = lixiYear(s, id, [500_000, 500_000]); // 1tr: 500/300/200
    s = spend(s, id, { merchant: "Truyện", category: "fun", amount: 100_000 }).state;
    expect(totalBalance(kid(s, id))).toBe(900_000);
    s = { ...s, today: "2028-01-30" };
    s = startLixiYear(s, id);
    expect(kid(s, id).lixi!.stage).toBe("collecting");
    // Đang gom lì xì năm mới, con vẫn tiêu được phần Tiêu dần năm trước.
    expect(spend(s, id, { merchant: "Kem", category: "food", amount: 10_000 }).outcome).toBe("ok");
    s = lixiYear(s, id, [600_000, 200_000, 200_000]); // 1tr nữa
    const c = kid(s, id);
    expect(totalBalance(c)).toBe(1_900_000);
    expect(pocket(c, "lx-1")!.balance).toBe(600_000); // 300k + 300k
    expect(pocket(c, "lixi")!.balance).toBe(0);
    expect(c.lixiYears!.map((y) => [y.year, y.total, y.givers])).toEqual([
      [2027, 1_000_000, 2],
      [2028, 1_000_000, 3],
    ]);
    expect(lixiGiftsThisYear(c)).toHaveLength(0);
  });

  it("con nhỏ: lì xì chia thẳng vào Tiêu dần, Để dành, Mục tiêu của con", () => {
    let [s, id] = withKid();
    s = startLixiYear(s, id);
    s = lixiYear(s, id, [1_000_000]);
    const c = kid(s, id);
    expect([bal(s, id, "spend"), bal(s, id, "save"), bal(s, id, "goal")]).toEqual([500_000, 300_000, 200_000]);
    expect(c.pockets.map((p) => p.id)).toEqual(["spend", "goal", "save", "lixi"]);
    expect(c.lixiYears).toHaveLength(1);
  });
});
