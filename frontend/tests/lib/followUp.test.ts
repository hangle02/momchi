import { describe, expect, it } from "vitest";
import {
  answerLabel,
  answered,
  applyAnswers,
  asksShort,
  dropFrom,
  nextQuestion,
  promptFor,
  reactionFor,
  totalQuestions,
  type Answers,
} from "../../src/lib/followUp";
import type { ProfileSpec } from "../../src/lib/types";

// Lương 15tr, nhà 3tr, tiêu 150k/ngày: 4,5tr + 3tr = 7,5tr < 80% → không hỏi "hết tiền".
const easy: ProfileSpec = {
  income_kind: "fixed",
  monthly_income: 15_000_000,
  income_day: 10,
  rent: 3_000_000,
  rent_day: 5,
  daily_spend: 150_000,
  subscriptions: [],
  custom_subscriptions: [],
  cooks: false,
  balance: 2_000_000,
};

const FOLLOW_KEYS = [
  "spend_focus",
  "commute",
  "runs_short",
  "surprise_kind",
  "surprise_amount",
  "goal_kind",
  "goal_text",
  "goal_amount",
  "goal_months",
];

describe("thứ tự câu hỏi", () => {
  it("bắt đầu bằng focus; chọn Đi lại thì hỏi commute", () => {
    expect(nextQuestion(easy, {})).toBe("focus");
    expect(nextQuestion(easy, { focus: ["di_chuyen", "an_uong"] })).toBe("commute");
  });

  it("focus không có Đi lại thì bỏ commute", () => {
    expect(nextQuestion(easy, { focus: ["an_uong"] })).toBe("surprise");
  });

  it("bỏ qua focus thì vẫn hỏi commute", () => {
    expect(nextQuestion(easy, { focus: "skip" })).toBe("commute");
    expect(nextQuestion(easy, { focus: [] })).toBe("commute");
  });

  it("mỗi câu chỉ hỏi một lần, hết thì null", () => {
    const a: Answers = { focus: "skip", commute: "skip", surprise: "skip", goal: "skip" };
    expect(nextQuestion(easy, a)).toBeNull();
    expect(answered(easy, a)).toEqual(["focus", "commute", "surprise", "goal"]);
  });
});

describe("điều kiện hỏi 'hết tiền trước kỳ nhận'", () => {
  it("lương đều, chi vừa phải: không hỏi", () => {
    expect(asksShort(easy)).toBe(false);
    expect(nextQuestion(easy, { focus: ["an_uong"] })).toBe("surprise");
  });

  it("thu nhập không đều thì hỏi", () => {
    expect(asksShort({ ...easy, income_kind: "variable" })).toBe(true);
    expect(asksShort({ ...easy, income_kind: "lump" })).toBe(true);
  });

  it("tiền nhà từ 35% thu nhập thì hỏi", () => {
    expect(asksShort({ ...easy, rent: 5_250_000 })).toBe(true);
    expect(asksShort({ ...easy, rent: 5_000_000 })).toBe(false);
  });

  it("chi cố định + hằng ngày từ 80% thì hỏi (tính cả khoản trả hằng tháng)", () => {
    // 4,5tr + 3tr = 7,5tr; cần 12tr. Thêm 4,5tr khoản tự thêm → 12tr.
    const heavy = {
      ...easy,
      custom_subscriptions: [{ name: "Học", amount: 4_500_000, day: 1, category: "hoc_tap" as const }],
    };
    expect(asksShort(heavy)).toBe(true);
    // Khoản có sẵn theo mã cũng tính (Netflix 108k): sát ngưỡng.
    expect(asksShort({ ...easy, daily_spend: 297_000, subscriptions: ["netflix"] })).toBe(true);
    expect(asksShort({ ...easy, daily_spend: 297_000 })).toBe(false);
    expect(nextQuestion(heavy, { focus: ["an_uong"] })).toBe("short");
  });
});

describe("tổng số câu", () => {
  it("ước tính theo câu trả lời hiện có", () => {
    expect(totalQuestions(easy, {})).toBe(4); // focus, commute (chưa biết), surprise, goal
    expect(totalQuestions(easy, { focus: ["an_uong"] })).toBe(3);
    expect(totalQuestions({ ...easy, income_kind: "variable" }, {})).toBe(5);
    expect(totalQuestions({ ...easy, income_kind: "variable" }, { focus: ["mua_sam"] })).toBe(4);
  });
});

describe("Quay lại", () => {
  it("bỏ câu trả lời từ câu đó trở đi", () => {
    const a: Answers = { focus: ["di_chuyen"], commute: "ride", surprise: "skip" };
    expect(dropFrom(a, "commute")).toEqual({ focus: ["di_chuyen"] });
  });
});

describe("câu hỏi dùng số của người dùng", () => {
  it("focus nói đúng tiền tiêu mỗi ngày", () => {
    expect(promptFor("focus", easy).text).toBe("Mỗi ngày bạn tiêu khoảng 150k. Phần lớn đi vào đâu?");
    expect(promptFor("focus", easy).sub).toBe("Chọn tối đa 2.");
    expect(promptFor("focus", { ...easy, daily_spend: 1_200_000 }).text).toContain("1,2tr");
  });

  it("short nói đúng ngày nhận; dồn cục thì nói 'ngày nhận tiền'", () => {
    expect(promptFor("short", easy).text).toContain("ngày 10");
    expect(promptFor("short", { ...easy, income_kind: "lump" }).text).toContain("ngày nhận tiền");
    // Có nguồn thu thêm (VD bố mẹ gửi ngày 1) thì không nói riêng ngày lương.
    const multi = { ...easy, extra_incomes: [{ kind: "gia_dinh" as const, amount: 2_000_000, day: 1 }] };
    expect(promptFor("short", multi).text).toContain("ngày nhận tiền");
    expect(promptFor("short", multi).text).not.toContain("ngày 10");
  });

  it("câu hỏi không có emoji và gọi người dùng là bạn", () => {
    for (const q of ["focus", "commute", "short", "surprise", "goal"] as const) {
      const t = promptFor(q, easy).text;
      expect(t).toMatch(/bạn|Bạn/);
      expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe("Momchi đáp lại", () => {
  it("nói việc Momchi sẽ làm, bỏ qua thì im lặng", () => {
    expect(reactionFor("short", "often", easy)).toBe("Momchi sẽ chia tiền tiêu theo từng ngày cho bạn.");
    expect(reactionFor("surprise", { kind: "xe", amount: 2_000_000 }, easy)).toBe(
      "Momchi sẽ tính khoản này vào Quỹ Dự phòng.",
    );
    expect(reactionFor("goal", { kind: "du_lich" }, easy)).toBe("Momchi sẽ thêm Quỹ cho mục tiêu này.");
    expect(reactionFor("focus", ["an_uong", "giai_tri"], easy)).toContain("ăn uống và cafe, đi chơi");
    expect(reactionFor("goal", "skip", easy)).toBeNull();
    expect(reactionFor("focus", [], easy)).toBeNull();
  });

  it("chỉ hứa 'Momchi sẽ…' khi câu trả lời đặt một trường backend thật sự dùng", () => {
    // Backend dùng: spend_focus, commute (synth), runs_short == "often" (profile_goal),
    // surprise_kind + surprise_amount > 0 (synth), goal_kind (profile_goal).
    const tight: ProfileSpec = { ...easy, income_kind: "variable" };
    const used = (out: ProfileSpec) =>
      (out.spend_focus?.length ?? 0) > 0 ||
      out.commute != null ||
      out.runs_short === "often" ||
      (out.surprise_kind != null && (out.surprise_amount ?? 0) > 0) ||
      out.goal_kind != null;
    const cases: [keyof Answers, Answers[keyof Answers]][] = [
      ["focus", ["an_uong"]],
      ["commute", "own"],
      ["commute", "ride"],
      ["commute", "public"],
      ["short", "often"],
      ["short", "sometimes"],
      ["short", "rarely"],
      ["surprise", { kind: "xe", amount: 2_000_000 }],
      ["surprise", { kind: "xe" }],
      ["goal", { kind: "du_lich" }],
      ["goal", { kind: "khac", text: "Mua xe", amount: 5_000_000, months: 6 }],
    ];
    for (const [q, a] of cases) {
      const reaction = reactionFor(q, a, tight) ?? "";
      if (/Momchi sẽ/.test(reaction)) expect(used(applyAnswers(tight, { [q]: a })), `${q}: ${reaction}`).toBe(true);
    }
    expect(reactionFor("short", "sometimes", tight)).toBe("Momchi ghi nhận rồi.");
  });

  it("nhãn câu trả lời gọn", () => {
    expect(answerLabel("surprise", { surprise: { kind: "xe", amount: 2_000_000 } })).toBe("Sửa xe · 2tr");
    expect(answerLabel("goal", { goal: { kind: "khac", text: " Mua xe ", amount: 5_000_000, months: 6 } })).toBe(
      "Mua xe · 5tr · 6 tháng",
    );
    expect(answerLabel("focus", { focus: "skip" })).toBe("Bỏ qua");
  });
});

describe("applyAnswers", () => {
  it("bỏ qua hết thì không thêm trường nào", () => {
    const out = applyAnswers(easy, { focus: "skip", commute: "skip", surprise: "skip", goal: "skip" });
    expect(out).toEqual(easy);
    for (const k of FOLLOW_KEYS) expect(k in out).toBe(false);
  });

  it("'Không có' / 'Chưa có' cũng không thêm trường", () => {
    const out = applyAnswers(easy, { focus: [], surprise: { kind: "none" }, goal: { kind: "none" } });
    for (const k of FOLLOW_KEYS) expect(k in out).toBe(false);
  });

  it("ghép đủ trường, làm tròn nghìn, kẹp giới hạn", () => {
    const spec = { ...easy, income_kind: "variable" as const };
    const out = applyAnswers(spec, {
      focus: ["di_chuyen", "di_chuyen", "an_uong", "mua_sam"],
      commute: "ride",
      short: "often",
      surprise: { kind: "suc_khoe", amount: 2_345_678 },
      goal: { kind: "du_lich", amount: 999_999_999, months: 60 },
    });
    expect(out).toMatchObject({
      spend_focus: ["di_chuyen", "an_uong"],
      commute: "ride",
      runs_short: "often",
      surprise_kind: "suc_khoe",
      surprise_amount: 2_345_000,
      goal_kind: "du_lich",
      goal_amount: 500_000_000,
      goal_months: 36,
    });
    expect("goal_text" in out).toBe(false);
  });

  it("surprise kẹp 100tr; tiền âm / thiếu thì không gửi số tiền", () => {
    expect(applyAnswers(easy, { surprise: { kind: "xe", amount: 200_000_000 } }).surprise_amount).toBe(100_000_000);
    const noAmount = applyAnswers(easy, { surprise: { kind: "thiet_bi" } });
    expect(noAmount.surprise_kind).toBe("thiet_bi");
    expect("surprise_amount" in noAmount).toBe(false);
    expect("surprise_amount" in applyAnswers(easy, { surprise: { kind: "xe", amount: -5 } })).toBe(false);
  });

  it("mục tiêu Khác: gọn tên, tối đa 40 ký tự; rỗng thì không gửi", () => {
    const long = applyAnswers(easy, { goal: { kind: "khac", text: `  ${"a".repeat(50)}  ` } });
    expect(long.goal_text).toBe("a".repeat(40));
    const blank = applyAnswers(easy, { goal: { kind: "khac", text: "   " } });
    expect(blank.goal_kind).toBe("khac");
    expect("goal_text" in blank).toBe(false);
    // goal_text chỉ đi kèm "khac".
    expect("goal_text" in applyAnswers(easy, { goal: { kind: "hoc", text: "x" } })).toBe(false);
  });

  it("câu không còn áp dụng thì bỏ (commute khi focus không có Đi lại, short khi không hỏi)", () => {
    const out = applyAnswers(easy, { focus: ["an_uong"], commute: "own", short: "often" });
    expect(out.spend_focus).toEqual(["an_uong"]);
    expect("commute" in out).toBe(false);
    expect("runs_short" in out).toBe(false);
  });
});

describe("short tính tổng thu (nguồn chính + nguồn thu thêm)", () => {
  it("nguồn thu thêm kéo tỉ lệ chi xuống dưới ngưỡng", () => {
    // Lương 8tr, nhà 3tr (37,5% > 35%) → hỏi; thêm bố mẹ gửi 2tr → 10tr, nhà 30%, chi 4,5+3=7,5tr < 8tr → không hỏi.
    const tight: ProfileSpec = { ...easy, monthly_income: 8_000_000 };
    expect(asksShort(tight)).toBe(true);
    expect(asksShort({ ...tight, extra_incomes: [{ kind: "gia_dinh", amount: 2_000_000, day: 1 }] })).toBe(false);
    expect(asksShort({ ...tight, extra_incomes: [] })).toBe(true);
  });
});
