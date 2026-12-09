import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../src/lib/api";
import CreateProfile, {
  DEFAULT_FORM,
  EMPTY_CUSTOM,
  EMPTY_FORM,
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
  EMPTY_EXTRA,
  MAX_EXTRAS,
  addExtraRow,
  removeExtraRow,
  extraName,
  toExtraIncome,
  totalIncome,
  shownTotal,
  type ExtraRow,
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

describe("Form trống cho tài khoản thật (EMPTY_FORM)", () => {
  it("không điền sẵn số của hồ sơ demo", () => {
    expect(EMPTY_FORM).toMatchObject({
      monthly_income: "",
      rent: "",
      daily_spend: "",
      balance: "",
      subscriptions: [],
      custom: [],
      cooks: false,
      income_day: 5,
      rent_day: 5,
    });
  });

  it("bỏ trống thì báo lỗi thân thiện ở cả 4 ô tiền, không gọi API", async () => {
    const spy = vi.spyOn(api, "setProfile").mockResolvedValue(account);
    const { errors } = await submit(EMPTY_FORM);
    expect(errors?.monthly_income).toContain("đang để trống");
    expect(errors?.rent).toContain("đang để trống");
    expect(errors?.daily_spend).toContain("đang để trống");
    expect(errors?.balance).toContain("đang để trống");
    expect(spy).not.toHaveBeenCalled();
  });

  it("render với initial=EMPTY_FORM: ô trống có ví dụ, không tick sẵn Netflix", () => {
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} initial={EMPTY_FORM} />);
    expect(html).toContain('placeholder="VD 10.000.000"');
    expect(html).not.toContain('value="10.000.000"');
    expect(html).not.toContain('aria-label="Sửa khoản Netflix"');
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("gợi ý loại thu nhập không nhắc tới hồ sơ demo", () => {
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} />);
    expect(html).toContain("Có khoản chính, thêm vài khoản nhỏ không đều.");
    expect(html).toContain("Nhận theo dự án, vài khoản lớn không cố định.");
    expect(html).not.toContain("Gia đình gửi");
    expect(html).not.toContain("Freelancer");
  });

  it("thu nhập thất thường: hỏi ngày nhận khoản chính", () => {
    const html = renderToStaticMarkup(
      <CreateProfile submit={async () => {}} initial={{ ...EMPTY_FORM, income_kind: "variable" }} />,
    );
    expect(html).toContain("Ngày nhận khoản chính");
    expect(html).not.toContain("Ngày gia đình gửi");
  });

  it("mặc định (khách) vẫn điền sẵn như cũ", () => {
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} />);
    expect(html).toContain('value="10.000.000"');
    expect(html).toContain('aria-label="Sửa khoản Netflix"');
  });
});

describe("Nhiều nguồn thu (nguồn chính + nguồn thu thêm)", () => {
  const withExtras = (extras: ExtraRow[]) => ({ ...DEFAULT_FORM, extras });

  it("không có nguồn thu thêm thì payload không có khóa extra_incomes", () => {
    expect(DEFAULT_FORM.extras).toEqual([]);
    expect(EMPTY_FORM.extras).toEqual([]);
    expect("extra_incomes" in toSpec(DEFAULT_FORM)).toBe(false);
    expect("extra_incomes" in toSpec(EMPTY_FORM)).toBe(false);
  });

  it("payload: tiền làm tròn xuống nghìn, tên chỉ gửi cho Khác và khi có chữ", () => {
    const spec = toSpec(
      withExtras([
        { kind: "gia_dinh", label: "bỏ qua", amount: "2.000.999", day: 1 },
        { kind: "khac", label: "  Học   bổng ", amount: "500.000", day: 10 },
        { kind: "khac", label: "   ", amount: "300.000", day: 28 },
      ]),
    );
    expect(spec.extra_incomes).toEqual([
      { kind: "gia_dinh", amount: 2_000_000, day: 1 },
      { kind: "khac", label: "Học bổng", amount: 500_000, day: 10 },
      { kind: "khac", amount: 300_000, day: 28 },
    ]);
    expect(toExtraIncome({ ...EMPTY_EXTRA, kind: "khac", label: "x".repeat(40), amount: "100.000" }).label).toHaveLength(30);
  });

  it("tên hiển thị trùng backend", () => {
    expect(extraName({ kind: "gia_dinh" })).toBe("Bố mẹ gửi");
    expect(extraName({ kind: "lam_them" })).toBe("Làm thêm");
    expect(extraName({ kind: "cho_thue" })).toBe("Cho thuê");
    expect(extraName({ kind: "khac", label: "Học bổng" })).toBe("Học bổng");
    expect(extraName({ kind: "khac", label: null })).toBe("Khoản khác");
  });

  it("kiểm tra: thiếu tiền / dưới 100.000 / quá 100.000.000 thì báo lỗi đúng dòng, không gọi API", async () => {
    const spy = vi.spyOn(api, "setProfile").mockResolvedValue(account);
    const f = withExtras([
      { ...EMPTY_EXTRA, amount: "2.000.000" },
      { ...EMPTY_EXTRA, amount: "" },
      { ...EMPTY_EXTRA, amount: "100.000.001" },
    ]);
    const errors = validateForm(f);
    expect(errors.extra_0).toBeUndefined();
    expect(errors.extra_1).toBe("Nguồn thu thêm 2: điền số tiền mỗi tháng (từ 100.000 đ).");
    expect(errors.extra_2).toContain("Nguồn thu thêm 3");
    expect(validateForm(withExtras([{ ...EMPTY_EXTRA, amount: "99.000" }])).extra_0).toContain("100.000");
    // "Khác" để trống tên vẫn hợp lệ.
    expect(validateForm(withExtras([{ ...EMPTY_EXTRA, kind: "khac", amount: "100.000" }]))).toEqual({});
    await submit(f);
    expect(spy).not.toHaveBeenCalled();
  });

  it("tổng thu = nguồn chính + nguồn thu thêm", () => {
    expect(totalIncome(withExtras([{ ...EMPTY_EXTRA, amount: "2.000.000" }]))).toBe(12_000_000);
    expect(totalIncome(DEFAULT_FORM)).toBe(10_000_000);
  });

  it("dòng tổng chỉ hiện khi nguồn chính và mọi dòng đều hợp lệ", () => {
    expect(shownTotal(withExtras([{ ...EMPTY_EXTRA, amount: "2.000.000" }]))).toBe(12_000_000);
    // Thiếu nguồn chính: không hiện tổng như đã chốt.
    expect(shownTotal({ ...EMPTY_FORM, extras: [{ ...EMPTY_EXTRA, amount: "2.000.000" }] })).toBeNull();
    // Một dòng vượt trần hoặc trống: không hiện.
    expect(shownTotal(withExtras([{ ...EMPTY_EXTRA, amount: "200.000.000" }]))).toBeNull();
    expect(shownTotal(withExtras([{ ...EMPTY_EXTRA, amount: "" }]))).toBeNull();
  });

  it("mỗi dòng thu thêm là một nhóm có tên, dòng tổng không đọc lại theo từng phím", () => {
    const html = renderToStaticMarkup(
      <CreateProfile submit={async () => {}} initial={withExtras([{ ...EMPTY_EXTRA, amount: "2.000.000" }])} />,
    );
    expect(html).toMatch(/<li role="group" aria-labelledby="([^"]+)"[^>]*>.*?<span id="\1"[^>]*>Nguồn thu thêm 1<\/span>/s);
    expect(html).toContain("Tổng thu mỗi tháng khoảng");
    expect(html).not.toContain("aria-live");
  });

  it("render: đổi tên mục chính, có nút thêm dạng chữ, vẫn một nút chính", () => {
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} />);
    expect(html).toContain("Nguồn thu chính");
    expect(html).not.toContain("Thu nhập của bạn");
    expect(html).toContain("+ Thêm nguồn thu khác");
    expect(html).not.toContain("Tổng thu mỗi tháng");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("render có dòng: chip loại, ô tiền, ngày nhận, nút Xóa có tên dòng, dòng tổng", () => {
    const html = renderToStaticMarkup(
      <CreateProfile
        submit={async () => {}}
        initial={withExtras([
          { ...EMPTY_EXTRA, amount: "2.000.000" },
          { ...EMPTY_EXTRA, kind: "khac", label: "Học bổng", amount: "" },
        ])}
      />,
    );
    expect(html).toContain('aria-label="Xóa Nguồn thu thêm 1"');
    expect(html).toContain('aria-label="Xóa Nguồn thu thêm 2"');
    expect(html).toContain("Bố mẹ gửi");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('placeholder="VD 2.000.000"');
    expect(html).toContain("Ngày nhận");
    expect(html.match(/Tên khoản/g)?.length).toBe(1); // chỉ dòng "Khác"
    expect(html).toContain('maxLength="30"');
    // Dòng 2 chưa điền tiền: chưa hiện tổng (tránh trông như đã chốt).
    expect(html).not.toContain("Tổng thu mỗi tháng khoảng");
    expect(html).toContain("+ Thêm nguồn thu khác");
    expect(html.match(/btn-primary/g)?.length).toBe(1);
  });

  it("thêm dòng (mặc định Bố mẹ gửi, ngày 1), tối đa 3, xóa đúng dòng", () => {
    let f = addExtraRow(DEFAULT_FORM);
    expect(f.extras).toEqual([{ kind: "gia_dinh", label: "", amount: "", day: 1 }]);
    f = addExtraRow(addExtraRow(f));
    expect(addExtraRow(f).extras).toHaveLength(3);
    f = { ...f, extras: f.extras.map((r, i) => ({ ...r, amount: `${i + 1}.000.000` })) };
    expect(removeExtraRow(f, 1).extras.map((r) => r.amount)).toEqual(["1.000.000", "3.000.000"]);
  });

  it("đủ 3 dòng thì ẩn nút thêm", () => {
    const rows = [1, 2, 3].map(() => ({ ...EMPTY_EXTRA, amount: "1.000.000" }));
    expect(MAX_EXTRAS).toBe(3);
    const html = renderToStaticMarkup(<CreateProfile submit={async () => {}} initial={withExtras(rows)} />);
    expect(html).not.toContain("Thêm nguồn thu khác");
    expect(html).toContain('aria-label="Xóa Nguồn thu thêm 3"');
  });
});
