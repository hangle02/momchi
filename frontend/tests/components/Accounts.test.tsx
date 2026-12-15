import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import RecordTransaction from "../../src/components/home/RecordTransaction";
import RestartConfirm, { RESTART_WARNING } from "../../src/components/layout/RestartConfirm";
import { pauseHint } from "../../src/pages/Permissions";
import { AUTH_KEY } from "../../src/lib/auth";
import type { AuthResult, Fund, UserState } from "../../src/lib/types";
import Login, { DEMO_HINT, EXPIRED_TEXT, PITCH, TRY_PROFILES, loginErrorText } from "../../src/pages/Login";
import Signup, { signupFailure } from "../../src/pages/Signup";
import Start, { START_NOTE, submitProfile } from "../../src/pages/Start";
import { EMPTY_FORM, toSpec } from "../../src/components/onboarding/CreateProfile";
import FollowUp, {
  DONE_TEXT,
  EMPTY_DRAFT,
  draftAnswer,
  draftFrom,
  overCap,
  pickChoice,
  stepBack,
  toggleFocus,
} from "../../src/components/onboarding/FollowUp";
import { api } from "../../src/lib/api";
import { applyAnswers, nextQuestion, type Answers } from "../../src/lib/followUp";

function memoryStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
    get length() {
      return Object.keys(data).length;
    },
    key: (i: number) => Object.keys(data)[i] ?? null,
  };
}

const realAuth: AuthResult = {
  token: "t",
  account: { username: "lan", display_name: "Lan", kind: "real", persona: null, has_profile: false, user_id: "acct:lan" },
};

function render(el: React.ReactElement, location = "/") {
  return renderToStaticMarkup(<StaticRouter location={location}>{el}</StaticRouter>);
}

afterEach(() => vi.unstubAllGlobals());

const fund: Fund = {
  id: "an-uong",
  name: "Quỹ Ăn uống",
  emoji: "",
  type: "spending",
  balance: 300_000,
  interest_on: false,
  categories: ["an_uong"],
  ai_locked: false,
};
const state: UserState = {
  user_id: "acct:lan",
  today: "2026-11-27",
  funds: [fund, { ...fund, id: "du-phong", name: "Quỹ Dự phòng", type: "buffer" }],
  wallet_balance: 100_000,
  rules: [],
  advances: [],
  autonomy: { paused: false, per_action: {}, default_level: "ask_first", max_auto_amount: 300_000, snooze_days: 7 },
  overrides: [],
  plan_approved: true,
};

describe("Màn đầu", () => {
  it("mặc định là dùng thử: nói Momchi làm gì, 3 hồ sơ, một nút chính", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const html = render(<Login />);
    expect(html).toContain(PITCH);
    expect(html).toContain("Dùng thử, không cần đăng ký");
    for (const p of TRY_PROFILES) expect(html).toContain(p.tryFirst);
    // Hồ sơ đầu được chọn sẵn, nút chính ghi rõ sẽ vào với ai.
    expect(html.match(/aria-checked="true"/g)?.length).toBe(1);
    expect(html).toContain(`Dùng thử với ${TRY_PROFILES[0].name}`);
    expect(html.match(/btn-primary/g)?.length).toBe(1);
    // Lối phụ: đăng nhập (chưa hiện form) và tạo tài khoản.
    expect(html).not.toContain('type="password"');
    expect(html).toContain("Đã có tài khoản?");
    expect(html).toContain('href="/signup"');
    expect(html).toContain("không phải sản phẩm chính thức của MoMo");
    expect(html).not.toContain(EXPIRED_TEXT);
  });

  it("?login=1 mở thẳng form đăng nhập, kèm tài khoản demo, một nút chính", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const html = render(<Login />, "/?login=1");
    expect(html).toContain("Tên đăng nhập");
    expect(html).toContain('type="password"');
    expect(html).toContain("Hiện mật khẩu");
    expect(html).toContain(DEMO_HINT);
    expect(html).not.toContain("Dùng thử, không cần đăng ký");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("?expired=1 mở form đăng nhập và báo phiên đã hết", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const html = render(<Login />, "/?expired=1");
    expect(html).toContain(EXPIRED_TEXT);
    expect(html).toContain('type="password"');
  });

  it("câu lỗi: dùng câu backend cho 401 / 429", () => {
    const e401 = new Error('API 401: {"detail":"Tên đăng nhập hoặc mật khẩu chưa đúng."}');
    expect(loginErrorText(e401)).toBe("Tên đăng nhập hoặc mật khẩu chưa đúng.");
    const e429 = new Error('API 429: {"detail":"Bạn nhập sai nhiều lần, thử lại sau 10 phút nha."}');
    expect(loginErrorText(e429)).toContain("10 phút");
    expect(loginErrorText(new Error("Failed to fetch"))).toContain("máy chủ");
  });
});

describe("Tạo tài khoản", () => {
  it("có 4 ô và một nút chính", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const html = render(<Signup />, "/signup");
    for (const label of ["Tên gọi", "Tên đăng nhập", "Mật khẩu", "Nhập lại mật khẩu"]) expect(html).toContain(label);
    expect(html).toContain("Tạo tài khoản");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
    expect(html).toContain("không phải sản phẩm chính thức của MoMo");
  });

  it("409 gắn vào ô tên đăng nhập", () => {
    const f = signupFailure(new Error('API 409: {"detail":"Tên đăng nhập này đã có người dùng"}'));
    expect(f).toEqual({ field: "username", message: "Tên đăng nhập này đã có người dùng" });
    expect(signupFailure(new Error("API 500: x")).field).toBeUndefined();
  });
});

describe("Kể Momchi nghe về bạn", () => {
  it("bước 1: chào theo tên gọi, form trống, nút Tiếp tục, không có Để sau", () => {
    vi.stubGlobal("localStorage", memoryStorage({ [AUTH_KEY]: JSON.stringify(realAuth) }));
    const html = render(<Start />, "/start");
    expect(html).toContain("Chào Lan");
    expect(html).toContain("Tiếp tục");
    expect(html).not.toContain("Để sau");
    expect(html).toContain(START_NOTE);
    expect(START_NOTE).toContain("Bước 1/2");
    expect(html).toContain("Đăng xuất");
    expect(html).not.toContain('value="10.000.000"');
    expect(html).not.toContain("Vài câu hỏi thêm");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });
});

describe("Câu hỏi thêm (bước 2)", () => {
  // Không có DOM trong môi trường test: đi đúng các hàm mà form, FollowUp và Start gọi theo thứ tự.
  const form = {
    ...EMPTY_FORM,
    monthly_income: "12.000.000",
    rent: "2.500.000",
    daily_spend: "150.000",
    balance: "1.000.000",
  };
  const spec = toSpec(form);
  const navigate = vi.fn();

  function stubAuth() {
    vi.stubGlobal("localStorage", memoryStorage({ [AUTH_KEY]: JSON.stringify(realAuth) }));
  }

  it("câu đầu dùng số của bạn, có Bỏ qua, Quay lại và một nút chính Tiếp", () => {
    const html = render(<FollowUp spec={spec} submit={async () => {}} onBack={() => {}} />);
    expect(html).toContain("Mỗi ngày bạn tiêu khoảng 150k. Phần lớn đi vào đâu?");
    expect(html).toContain("Chọn tối đa 2.");
    expect(html).toContain("Câu 1/4");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Cafe, đi chơi");
    expect(html).toContain("Bỏ qua");
    expect(html).toContain("Quay lại");
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/btn-primary/g)?.length).toBe(1);
    expect(html).toContain(">Tiếp<");
  });

  it("trả lời xong: hiện lại câu trả lời, câu đáp của Momchi và nút Lập kế hoạch", () => {
    const answers: Answers = {
      focus: ["an_uong"],
      surprise: { kind: "xe", amount: 2_000_000 },
      goal: { kind: "du_lich", amount: 5_000_000, months: 6 },
    };
    expect(nextQuestion(spec, answers)).toBeNull();
    const html = render(<FollowUp spec={spec} submit={async () => {}} onBack={() => {}} initialAnswers={answers} />);
    expect(html).toContain(DONE_TEXT);
    expect(html).toContain("Lập kế hoạch");
    expect(html).toContain("Sửa xe · 2tr");
    expect(html).toContain("Momchi sẽ tính khoản này vào Quỹ Dự phòng.");
    expect(html).toContain("Đi du lịch · 5tr · 6 tháng");
    expect(html).not.toContain("Bỏ qua");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("bản nháp: chưa chọn thì chưa Tiếp được; Quay lại điền lại câu cũ", () => {
    expect(draftAnswer("focus", EMPTY_DRAFT)).toBeNull();
    expect(draftAnswer("surprise", { ...EMPTY_DRAFT, choice: "xe", amount: "2.000.000" })).toEqual({
      kind: "xe",
      amount: 2_000_000,
    });
    const goal = { kind: "khac" as const, text: "Mua xe", amount: 5_000_000, months: 6 };
    const d = draftFrom("goal", { goal });
    expect(d).toMatchObject({ choice: "khac", text: "Mua xe", amount: "5.000.000", months: 6 });
    expect(draftAnswer("goal", d)).toEqual(goal);
  });

  it("chọn Đi vào đâu: bật/tắt, tối đa 2, chọn thêm thì bỏ cái cũ nhất", () => {
    let f = toggleFocus([], "an_uong");
    f = toggleFocus(f, "di_chuyen");
    expect(f).toEqual(["an_uong", "di_chuyen"]);
    expect(toggleFocus(f, "mua_sam")).toEqual(["di_chuyen", "mua_sam"]);
    expect(toggleFocus(f, "an_uong")).toEqual(["di_chuyen"]);
  });

  it("đổi loại giữ số đã nhập; chọn Không có hoặc bỏ chọn thì xóa", () => {
    const d = { ...EMPTY_DRAFT, choice: "xe", amount: "2.000.000" };
    expect(pickChoice(d, "suc_khoe")).toMatchObject({ choice: "suc_khoe", amount: "2.000.000" });
    expect(pickChoice(d, "none")).toMatchObject({ choice: "none", amount: "" });
    expect(pickChoice(d, "xe")).toMatchObject({ choice: null, amount: "" });
    const g = { ...EMPTY_DRAFT, choice: "du_lich", amount: "5.000.000", months: 6 };
    expect(pickChoice(g, "khac")).toMatchObject({ choice: "khac", amount: "5.000.000", months: 6 });
  });

  it("Quay lại: mở lại câu vừa trả lời (điền sẵn); câu đầu thì về form", () => {
    expect(stepBack(spec, {})).toBeNull();
    const answers: Answers = { focus: ["an_uong"], surprise: { kind: "xe", amount: 2_000_000 } };
    const prev = stepBack(spec, answers)!;
    expect(prev.answers).toEqual({ focus: ["an_uong"] });
    expect(prev.draft).toMatchObject({ choice: "xe", amount: "2.000.000" });
    expect(nextQuestion(spec, prev.answers)).toBe("surprise");
  });

  it("số tiền vượt trần thì báo trần", () => {
    expect(overCap("150.000.000", 100_000_000)).toBe(100_000_000);
    expect(overCap("2.000.000", 100_000_000)).toBeNull();
    expect(overCap("", 100_000_000)).toBeNull();
  });

  it("bỏ qua hết → setProfile nhận hồ sơ không có trường câu hỏi thêm, rồi vào /plan", async () => {
    stubAuth();
    const spy = vi.spyOn(api, "setProfile").mockResolvedValue({ ...realAuth.account, has_profile: true });
    let answers: Answers = {};
    for (let q = nextQuestion(spec, answers); q; q = nextQuestion(spec, answers)) answers = { ...answers, [q]: "skip" };
    await submitProfile(applyAnswers(spec, answers), navigate);
    const sent = spy.mock.calls[0][0];
    expect(sent).toEqual(spec);
    for (const k of ["spend_focus", "commute", "runs_short", "surprise_kind", "goal_kind", "goal_amount"])
      expect(k in sent).toBe(false);
    expect(navigate).toHaveBeenCalledWith("/plan");
    spy.mockRestore();
  });

  it("trả lời mục tiêu → payload có goal_kind / goal_amount / goal_months", async () => {
    stubAuth();
    const spy = vi.spyOn(api, "setProfile").mockResolvedValue({ ...realAuth.account, has_profile: true });
    const answers: Answers = {
      focus: "skip",
      commute: "skip",
      surprise: "skip",
      goal: draftAnswer("goal", { ...EMPTY_DRAFT, choice: "du_lich", amount: "5.000.000", months: 6 }) as Answers["goal"],
    };
    await submitProfile(applyAnswers(spec, answers), navigate);
    expect(spy.mock.calls[0][0]).toMatchObject({
      ...spec,
      goal_kind: "du_lich",
      goal_amount: 5_000_000,
      goal_months: 6,
    });
    spy.mockRestore();
  });
});

describe("Ghi giao dịch", () => {
  it("đóng: chỉ có nút phụ Ghi giao dịch", () => {
    const html = render(<RecordTransaction user="acct:lan" state={state} />);
    expect(html).toContain("Ghi giao dịch");
    expect(html).toContain("btn-secondary");
    expect(html).not.toContain("btn-primary");
  });

  it("mở: Chi / Thu, số tiền, Quỹ chi tiêu (không có Quỹ Dự phòng), tiền mặt, nút Ghi lại", () => {
    const html = render(<RecordTransaction user="acct:lan" state={state} initialOpen />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(">Chi<");
    expect(html).toContain(">Thu<");
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain("Chi cho");
    expect(html).toContain("Momchi tự chọn");
    expect(html).toContain("Quỹ Ăn uống");
    expect(html).not.toContain("Quỹ Dự phòng");
    expect(html).toContain("Trả bằng tiền mặt");
    expect(html).toContain("Ghi lại");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("Ghi tiền vào (Thanh toán ?mode=income): mở sẵn Thu, hỏi nhận từ đâu, không chọn Quỹ", () => {
    const html = render(
      <RecordTransaction user="acct:lan" state={state} initialOpen preset={{ direction: "in" }} title="Ghi tiền vào" />,
    );
    expect(html).toContain("Ghi tiền vào");
    expect(html).toContain("Nhận từ");
    expect(html).not.toContain("Chi cho");
    expect(html).not.toContain("Momchi tự chọn");
  });
});

describe("Bắt đầu lại & câu chữ cho tài khoản thật", () => {
  it("bước xác nhận nói rõ những gì bị xóa và có nút Thôi", () => {
    const html = render(<RestartConfirm busy={false} error={null} onConfirm={() => {}} onCancel={() => {}} />);
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain(RESTART_WARNING);
    expect(html).toContain("Bắt đầu lại");
    expect(html).toContain("Thôi");
  });

  it("chỉ chỗ tạm dừng đúng nhóm: Sổ của bạn (thật) / Bản demo (khách, demo)", () => {
    expect(pauseHint(true, true)).toContain("phần Sổ của bạn");
    expect(pauseHint(false, true)).toContain("phần Sổ của bạn");
    expect(pauseHint(false, true)).not.toContain("Bản demo");
    expect(pauseHint(true, false)).toContain("phần Bản demo");
  });
});
