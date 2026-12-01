import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../src/lib/api";
import CreateProfile, {
  DEFAULT_FORM,
  EMPTY_CUSTOM,
  customCount,
  otherItems,
  presetItem,
  saveDraft,
  toDraft,
  toCustom,
  validateCustom,
  createErrorText,
  formatMoneyInput,
  toSpec,
  validateForm,
  visibleDays,
} from "../../src/components/onboarding/CreateProfile";
import type { AccountView } from "../../src/lib/types";

// Môi trường test không có DOM (không jsdom/testing-library): kiểm tra phần logic của form
// (payload, ẩn/hiện ô, kiểm giới hạn) và markup render sẵn; luồng gọi API dùng đúng các hàm này.

const account: AccountView = {
  username: "lan",
  display_name: "Lan",
  kind: "real",
  persona: null,
  has_profile: true,
  user_id: "acct:lan",
};

beforeEach(() => vi.restoreAllMocks());

/** Mô phỏng đúng thứ tự trong onSubmit: kiểm lỗi, gọi `submit` (màn /start: api.setProfile), báo kết quả. */
async function submit(form = DEFAULT_FORM) {
  const onCreated = vi.fn();
  if (Object.keys(validateForm(form)).length > 0) return { onCreated, errors: validateForm(form) };
  try {
    onCreated(await api.setProfile(toSpec(form)));
  } catch (e) {
    return { onCreated, apiError: (e as Error).message };
  }
  return { onCreated };
}

describe("CreateProfile", () => {
  it("(a) mặc định gọi setProfile đúng payload và báo onCreated", async () => {
    const spy = vi.spyOn(api, "setProfile").mockResolvedValue(account);
    const { onCreated } = await submit();
    expect(spy).toHaveBeenCalledWith({
      income_kind: "fixed",
      monthly_income: 10_000_000,
      income_day: 5,
      rent: 3_000_000,
      rent_day: 5,
      daily_spend: 120_000,
      subscriptions: ["netflix"],
      custom_subscriptions: [],
      cooks: false,
      balance: 3_000_000,
    });
    expect(onCreated).toHaveBeenCalledWith(account);
  });

  it("(b) Dồn cục thì ẩn ngày nhận", () => {
    expect(visibleDays(DEFAULT_FORM).income).toBe(true);
    expect(visibleDays({ ...DEFAULT_FORM, income_kind: "lump" }).income).toBe(false);
  });

  it("(c) tiền nhà 0 thì ẩn ngày đóng", () => {
    expect(visibleDays(DEFAULT_FORM).rent).toBe(true);
    expect(visibleDays({ ...DEFAULT_FORM, rent: "0" }).rent).toBe(false);
  });

  it("(d) thu nhập dưới 1.000.000 thì báo lỗi và không gọi API", async () => {
    const spy = vi.spyOn(api, "setProfile").mockResolvedValue(account);
    const { onCreated, errors } = await submit({ ...DEFAULT_FORM, monthly_income: formatMoneyInput("999999") });
    expect(errors?.monthly_income).toContain("1.000.000");
    expect(spy).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("(e) API lỗi thì không gọi onCreated; form có khối alert", async () => {
    vi.spyOn(api, "setProfile").mockRejectedValue(new Error("API 500: hỏng"));
    const { onCreated, apiError } = await submit();
    expect(apiError).toBe("API 500: hỏng");
    expect(onCreated).not.toHaveBeenCalled();
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} />);
    expect(html).toContain("Kể Momchi nghe về bạn");
    expect(html).toContain("Bắt đầu");
    expect(html).not.toContain("Để sau");
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain("10.000.000");
    expect(html).not.toContain('role="alert"'); // chưa có lỗi thì chưa hiện
  });

  it("409 (đã có kế hoạch) hiện đúng câu của backend", () => {
    const err = new Error('API 409: {"detail":"Bạn đã có kế hoạch. Muốn làm lại thì vào Bắt đầu lại nha."}');
    expect(createErrorText(err)).toContain("Bắt đầu lại");
    expect(createErrorText(new Error("API 500: x"))).toContain("thử lại");
  });

  it("định dạng dấu chấm ngăn nghìn", () => {
    expect(formatMoneyInput("1500000")).toBe("1.500.000");
    expect(formatMoneyInput("abc")).toBe("");
  });
});


describe("Khoản trả hằng tháng tự thêm", () => {
  const draft = { ...EMPTY_CUSTOM, name: "  Học   tiếng Anh ", amount: "1.200.500", day: 3, category: "hoc_tap" as const };

  it("khoản hợp lệ → gọn tên, tiền làm tròn nghìn, vào payload", () => {
    expect(validateCustom(draft, [])).toEqual({});
    const c = toCustom(draft);
    expect(c).toEqual({ name: "Học tiếng Anh", amount: 1_200_000, day: 3, category: "hoc_tap" });
    const spec = toSpec({ ...DEFAULT_FORM, custom: [c] });
    expect(spec.custom_subscriptions).toEqual([c]);
  });

  it("mặc định không có khoản tự thêm", () => {
    expect(toSpec(DEFAULT_FORM).custom_subscriptions).toEqual([]);
  });

  it("báo lỗi: thiếu tên, trùng tên, tiền ngoài giới hạn", () => {
    expect(validateCustom({ ...EMPTY_CUSTOM, name: "  ", amount: "50.000" }, []).name).toBeTruthy();
    expect(validateCustom({ ...EMPTY_CUSTOM, name: "x".repeat(41), amount: "50.000" }, []).name).toBeTruthy();
    const existing = [toCustom(draft)];
    expect(validateCustom({ ...draft, name: "học TIẾNG anh" }, existing).name).toBe("Khoản này bạn thêm rồi.");
    expect(validateCustom({ ...draft, amount: "" }, []).amount).toBeTruthy();
    expect(validateCustom({ ...draft, amount: "500" }, []).amount).toBeTruthy();
    expect(validateCustom({ ...draft, amount: "60.000.000" }, []).amount).toBeTruthy();
  });

  it("form có nút Thêm khoản khác và vẫn một nút chính", () => {
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} />);
    expect(html).toContain("Thêm khoản khác");
    expect(html).toContain("Khoản trả hằng tháng");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });
});

describe("Sửa khoản trả hằng tháng", () => {
  const netflix = { kind: "preset", id: "netflix" } as const;

  it("khoản có sẵn hiện giá gợi ý, chưa sửa thì gửi theo mã", () => {
    expect(presetItem(DEFAULT_FORM, "netflix")).toEqual({ name: "Netflix", amount: 108_000, day: 15, category: "dang_ky" });
    const spec = toSpec(DEFAULT_FORM);
    expect(spec.subscriptions).toEqual(["netflix"]);
    expect(spec.custom_subscriptions).toEqual([]);
  });

  it("sửa giá / ngày khoản có sẵn → gửi như khoản tự thêm, không gửi mã nữa", () => {
    const f = saveDraft(DEFAULT_FORM, netflix, { ...toDraft(presetItem(DEFAULT_FORM, "netflix")), amount: "260.000", day: 3 });
    expect(presetItem(f, "netflix")).toMatchObject({ amount: 260_000, day: 3 });
    const spec = toSpec(f);
    expect(spec.subscriptions).toEqual([]);
    expect(spec.custom_subscriptions).toEqual([{ name: "Netflix", amount: 260_000, day: 3, category: "dang_ky" }]);
    expect(customCount(f)).toBe(1);
  });

  it("sửa về đúng giá gợi ý thì lại gửi theo mã", () => {
    const f1 = saveDraft(DEFAULT_FORM, netflix, { ...toDraft(presetItem(DEFAULT_FORM, "netflix")), amount: "260.000" });
    const f2 = saveDraft(f1, netflix, toDraft({ name: "Netflix", amount: 108_000, day: 15, category: "dang_ky" }));
    expect(f2.edited).toEqual({});
    expect(toSpec(f2).subscriptions).toEqual(["netflix"]);
  });

  it("sửa khoản tự thêm thay tại chỗ, không tạo khoản mới", () => {
    const f1 = { ...DEFAULT_FORM, custom: [{ name: "Claude", amount: 600_000, day: 1, category: "dang_ky" as const }] };
    const f2 = saveDraft(f1, { kind: "custom", name: "Claude" }, { ...toDraft(f1.custom[0]), amount: "500.000", day: 10 });
    expect(f2.custom).toEqual([{ name: "Claude", amount: 500_000, day: 10, category: "dang_ky" }]);
  });

  it("kiểm tra trùng tên bỏ qua chính khoản đang sửa", () => {
    const f = { ...DEFAULT_FORM, custom: [{ name: "Claude", amount: 600_000, day: 1, category: "dang_ky" as const }] };
    const self = toDraft(f.custom[0]);
    expect(validateCustom(self, otherItems(f, { kind: "custom", name: "Claude" }))).toEqual({});
    expect(validateCustom({ ...self, name: "netflix" }, otherItems(f, { kind: "custom", name: "Claude" })).name).toBe(
      "Khoản này bạn thêm rồi.",
    );
  });

  it("danh sách có nút Sửa cho khoản đã tick", () => {
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} />);
    expect(html).toContain('aria-label="Sửa khoản Netflix"');
    expect(html).toContain("108.000 đ");
  });
});
