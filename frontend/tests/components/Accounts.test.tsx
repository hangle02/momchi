import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import RecordTransaction from "../../src/components/home/RecordTransaction";
import RestartConfirm, { RESTART_WARNING } from "../../src/components/layout/RestartConfirm";
import { pauseHint } from "../../src/pages/Permissions";
import { AUTH_KEY } from "../../src/lib/auth";
import type { AuthResult, Fund, UserState } from "../../src/lib/types";
import Login, { EXPIRED_TEXT, loginErrorText } from "../../src/pages/Login";
import Signup, { signupFailure } from "../../src/pages/Signup";
import Start, { START_NOTE } from "../../src/pages/Start";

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

describe("Đăng nhập", () => {
  it("có form đăng nhập và link tạo tài khoản, không có khối dùng thử", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const html = render(<Login />);
    expect(html).toContain("Tên đăng nhập");
    expect(html).toContain('type="password"');
    expect(html).toContain("Hiện mật khẩu");
    expect(html).toContain('href="/signup"');
    expect(html).not.toContain("Dùng thử");
    expect(html).not.toContain("Momchi đọc lịch sử thanh toán");
    expect(html).toContain("không phải sản phẩm chính thức của MoMo");
    expect(html).not.toContain("Tạo hồ sơ của bạn");
    expect(html).not.toContain(EXPIRED_TEXT);
    // Một nút chính màu hồng.
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("?expired=1 báo phiên đã hết", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(render(<Login />, "/?expired=1")).toContain(EXPIRED_TEXT);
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
  it("chào theo tên gọi, nút Bắt đầu, không có Để sau", () => {
    vi.stubGlobal("localStorage", memoryStorage({ [AUTH_KEY]: JSON.stringify(realAuth) }));
    const html = render(<Start />, "/start");
    expect(html).toContain("Chào Lan");
    expect(html).toContain("Bắt đầu");
    expect(html).not.toContain("Để sau");
    expect(html).toContain(START_NOTE);
    expect(html).toContain("Đăng xuất");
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
