import { describe, expect, it, vi } from "vitest";
import {
  DEMO_TODAY,
  adjustmentsOf,
  certaintyLabel,
  checkpointSentence,
  clampValues,
  conclusion,
  foodShort,
  fundTakeRows,
  confirmLabel,
  confirmMode,
  gathered,
  initialValues,
  isPlanAlreadyDone,
  layer1Sources,
  loadRescuePlan,
  layer2Sources,
  parseAmount,
  payNowShortfall,
  repaySchedule,
  requestFromNav,
  rescueFromNav,
  rescueRequestBody,
  scenarioRequest,
  sliderMax,
  sourceWhy,
} from "../../src/lib/rescue";
import type { Fund, RescuePlan, RescueSource, UserState } from "../../src/lib/types";

const fund = (id: string, type: Fund["type"], balance: number, locked = false): Fund => ({
  id,
  name: `Quỹ ${id}`,
  emoji: "💰",
  type,
  balance,
  interest_on: false,
  categories: [],
  ai_locked: locked,
});

const state: Pick<UserState, "funds" | "wallet_balance"> = {
  funds: [
    fund("sinh-loi", "saving", 800_000),
    fund("nha", "bills", 2_000_000),
    fund("du-phong", "buffer", 500_000),
    fund("hoc-phi", "goal", 1_000_000, true),
  ],
  wallet_balance: 120_000,
};

const src = (over: Partial<RescueSource>): RescueSource => ({
  kind: "fund",
  label: "Quỹ",
  amount: 0,
  available_on: "2026-10-28",
  certainty: 1,
  fund_id: null,
  ...over,
});

const plan: RescuePlan = {
  id: "rescue-1",
  need: 1_500_000,
  reason: "Vỡ màn hình",
  is_need: true,
  layer: 2,
  sources: [
    src({ fund_id: "sinh-loi", amount: 800_000 }),
    src({ fund_id: "nha", amount: 500_000 }),
    src({ kind: "group_fund", label: "Nhờ gia đình", amount: 200_000, message: "Mẹ ơi…" }),
  ],
  advances: [
    { id: "adv-1", from_fund: "nha", amount: 500_000, repaid: 0, repay_by: "2026-11-02", reason: "" },
  ],
  shortfall: 200_000,
  checkpoint: "2026-10-30",
  summary: "",
  gap: 1_700_000,
};

describe("parseAmount", () => {
  it.each([
    ["1,5tr", 1_500_000],
    ["1.5 triệu", 1_500_000],
    ["2tr", 2_000_000],
    ["500k", 500_000],
    ["500 nghìn", 500_000],
    ["1.500.000", 1_500_000],
    ["1,500,000 đ", 1_500_000],
    ["1500000", 1_500_000],
  ])("đọc %s", (text, want) => {
    expect(parseAmount(text)).toBe(want);
  });

  it.each(["", "abc", "0", "0k", "-5", "1,5 củ"])("không đọc được %j", (text) => {
    expect(parseAmount(text)).toBeNull();
  });
});

describe("tách nguồn", () => {
  it("lớp 1 là nguồn Quỹ, lớp 2 là các cách còn lại", () => {
    expect(layer1Sources(plan).map((s) => s.fund_id)).toEqual(["sinh-loi", "nha"]);
    expect(layer2Sources(plan).map((s) => s.kind)).toEqual(["group_fund"]);
    expect(initialValues(plan)).toEqual({ "sinh-loi": 800_000, nha: 500_000 });
  });
});

describe("sliderMax", () => {
  it("bằng số dư Quỹ và ví", () => {
    expect(sliderMax("sinh-loi", state, true)).toBe(800_000);
    expect(sliderMax("vi", state, true)).toBe(120_000);
  });
  it("Quỹ khóa với Momchi không kéo được", () => {
    expect(sliderMax("hoc-phi", state, true)).toBe(0);
  });
  it("khoản muốn chỉ dùng phần Quỹ Dự phòng vượt mức, không dùng Quỹ Nhà", () => {
    expect(sliderMax("du-phong", state, false)).toBe(0);
    expect(sliderMax("nha", state, false)).toBe(0);
    expect(sliderMax("sinh-loi", state, false)).toBe(800_000);
    expect(sliderMax("du-phong", state, true)).toBe(500_000);
    const over = {
      ...state,
      funds: state.funds.map((f) => (f.id === "du-phong" ? { ...f, target: 300_000 } : f)),
    };
    expect(sliderMax("du-phong", over, false)).toBe(200_000);
    expect(sliderMax("du-phong", over, false, 150_000)).toBe(150_000);
    expect(sliderMax("du-phong", over, true)).toBe(500_000);
  });
  it("theo max_amount của backend nhưng không quá số dư", () => {
    expect(sliderMax("nha", state, true, 700_000)).toBe(700_000);
    expect(sliderMax("nha", state, true, 9_000_000)).toBe(2_000_000);
    expect(sliderMax("vi", state, true, 50_000)).toBe(50_000);
    expect(sliderMax("hoc-phi", state, true, 500_000)).toBe(0);
    expect(sliderMax("nha", state, false, 700_000)).toBe(0);
  });
  it("Quỹ không còn thì 0", () => {
    expect(sliderMax("khong-co", state, true)).toBe(0);
  });
});

describe("adjustmentsOf / gathered", () => {
  it("chỉ gửi nguồn đã đổi", () => {
    expect(adjustmentsOf(plan, initialValues(plan))).toEqual({});
    expect(adjustmentsOf(plan, { "sinh-loi": 800_000, nha: 300_000 })).toEqual({ nha: 300_000 });
  });
  it("nguồn mới người dùng thêm bằng thanh kéo cũng gửi lên", () => {
    expect(adjustmentsOf(plan, { ...initialValues(plan), "du-phong": 100_000 })).toEqual({
      "du-phong": 100_000,
    });
  });
  it("tính lại phần thiếu theo thanh kéo, chỉ gom đúng khoản cần chi (không cộng tiền ăn)", () => {
    expect(gathered(plan, initialValues(plan))).toEqual({
      total: 1_300_000,
      target: 1_500_000,
      shortfall: 200_000,
    });
    expect(gathered(plan, { "sinh-loi": 800_000, nha: 700_000 }).shortfall).toBe(0);
  });
  it("không có gap thì target = need", () => {
    expect(gathered({ ...plan, gap: undefined }, {}).target).toBe(1_500_000);
  });
});

describe("repaySchedule", () => {
  it("dùng số tiền theo thanh kéo, còn N ngày, bỏ khoản về 0", () => {
    const rows = repaySchedule(plan, { nha: 300_000 }, state.funds, "2026-10-28");
    expect(rows).toEqual([
      { fundId: "nha", fundName: "Quỹ nha", amount: 300_000, repayBy: "2026-11-02", daysLeft: 5 },
    ]);
    expect(repaySchedule(plan, { nha: 0 }, state.funds, "2026-10-28")).toEqual([]);
  });
});

describe("tình huống mẫu / kết luận", () => {
  it("scenarioRequest lấy từ persona, không có thì null", () => {
    expect(
      scenarioRequest({
        rescue_scenario: { date: "2026-10-28", amount: 1_500_000, reason: "Sửa máy", is_need: true, story: "" },
      }),
    ).toEqual({ amount: 1_500_000, reason: "Sửa máy", is_need: true });
    expect(scenarioRequest({})).toBeNull();
  });
  it("conclusion ưu tiên summary của backend", () => {
    expect(conclusion({ ...plan, summary: " Xong rồi " })).toBe("Xong rồi");
  });
  it("conclusion mẫu theo lớp khi summary trống", () => {
    expect(conclusion({ ...plan, layer: 1, summary: "" })).toContain("2/11");
    expect(conclusion({ ...plan, layer: 2, summary: "" })).toContain("200k");
  });
  it("DEMO_TODAY là 2/11/2026", () => {
    expect(DEMO_TODAY).toBe("2026-11-02");
  });
  it("certaintyLabel", () => {
    expect(certaintyLabel(1)).toBe("chắc chắn");
    expect(certaintyLabel(0.7)).toBe("khá chắc");
    expect(certaintyLabel(0.3)).toBe("chưa chắc");
  });
});

describe("requestFromNav", () => {
  it("đọc request từ location.state, mặc định là 'cần'", () => {
    expect(requestFromNav({ request: { amount: 500_000, reason: "Sửa xe" } })).toEqual({
      amount: 500_000,
      reason: "Sửa xe",
      is_need: true,
    });
    expect(requestFromNav({ request: { amount: 4e6, reason: "Đà Lạt", is_need: false } })?.is_need).toBe(
      false,
    );
  });
  it("sai dạng thì null", () => {
    expect(requestFromNav(null)).toBeNull();
    expect(requestFromNav({ request: { amount: -1, reason: "x" } })).toBeNull();
    expect(requestFromNav({ request: { amount: 1, reason: 5 } })).toBeNull();
  });
});

describe("loadRescuePlan (state phải tải lại trước khi hiện thanh kéo)", () => {
  const sample: Pick<UserState, "funds" | "wallet_balance"> = {
    funds: [fund("sinh-loi", "saving", 300_000), fund("nha", "bills", 2_000_000)],
    wallet_balance: 0,
  };

  it("gọi refresh sau rescue và kẹp thanh kéo theo số dư mới", async () => {
    const calls: string[] = [];
    const out = await loadRescuePlan(
      { amount: 1_500_000, reason: "x", scenario: true },
      {
        rescue: async () => {
          calls.push("rescue");
          return plan;
        },
        refresh: async () => {
          calls.push("refresh");
          return sample as UserState;
        },
      },
    );
    expect(calls).toEqual(["rescue", "refresh"]);
    expect(out.values["sinh-loi"]).toBe(300_000); // plan nói 800k, số dư mới chỉ 300k
    expect(out.values.nha).toBe(500_000);
  });

  it("refresh lỗi (null): giữ giá trị của phương án", async () => {
    const out = await loadRescuePlan(
      { amount: 1, reason: "x" },
      { rescue: async () => plan, refresh: async () => null },
    );
    expect(out.values).toEqual(initialValues(plan));
  });

  it("rescue lỗi thì không refresh", async () => {
    const refresh = vi.fn();
    await expect(
      loadRescuePlan({ amount: 1, reason: "x" }, { rescue: async () => Promise.reject(new Error("API 500")), refresh }),
    ).rejects.toThrow();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("cờ tình huống mẫu dùng 1 lần", () => {
  it("chỉ gửi scenario:true khi đang dùng mẫu", () => {
    const req = { amount: 1_500_000, reason: "x", is_need: true };
    expect(rescueRequestBody(req, true).scenario).toBe(true);
    expect("scenario" in rescueRequestBody(req, false)).toBe(false);
  });

  it("409 'đã được thực hiện' được nhận ra; 409 khác thì không", () => {
    const e = (d: string) => new Error(`API 409: ${JSON.stringify({ detail: d })}`);
    expect(isPlanAlreadyDone(e("Phương án này đã được thực hiện rồi nha."))).toBe(true);
    expect(isPlanAlreadyDone(e("Phương án đã cũ."))).toBe(false);
    expect(isPlanAlreadyDone(new Error("API 500: x"))).toBe(false);
  });
});

describe("payNowShortfall / clampValues / checkpointSentence", () => {
  it("phần còn thiếu để trả ngay theo thanh kéo", () => {
    expect(payNowShortfall(plan, { "sinh-loi": 800_000, nha: 500_000 })).toBe(200_000);
    expect(payNowShortfall(plan, { "sinh-loi": 800_000, nha: 700_000 })).toBe(0);
  });
  it("kẹp theo số dư", () => {
    expect(clampValues(plan, { "sinh-loi": 9_000_000, nha: 1 }, state).nha).toBe(1);
    expect(clampValues(plan, { "sinh-loi": 9_000_000, nha: 1 }, state)["sinh-loi"]).toBe(800_000);
  });
  it("D-3: ngày kiểm tra + 3 = hạn hóa đơn", () => {
    const s = checkpointSentence("2026-10-31", "2026-10-28");
    expect(s).toContain("31/10 (còn 3 ngày) Momchi kiểm tra lại");
    expect(s).toContain("(3/11)");
  });
});

describe("sourceWhy", () => {
  const f = (over: Partial<Fund>): Fund => ({ ...fund("x", "spending", 0), ...over });
  const none = { advances: [] };
  it("ví", () => {
    expect(sourceWhy({ fund_id: "vi", amount: 50_000 }, undefined, none)).toBe(
      "Phần dư trong ví sau khi chừa tiền ăn.",
    );
  });
  it("Quỹ Dự phòng: phần vượt mức hoặc đúng mục đích", () => {
    const buf = f({ type: "buffer", balance: 600_000, target: 500_000 });
    expect(sourceWhy({ fund_id: "x", amount: 100_000 }, buf, none)).toBe(
      "Phần vượt mức dự phòng, rút lúc nào cũng được.",
    );
    expect(sourceWhy({ fund_id: "x", amount: 150_000 }, buf, none)).toBe(
      "Quỹ Dự phòng: để dành cho lúc cần gấp như thế này.",
    );
  });
  it("Quỹ tiết kiệm", () => {
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ type: "saving" }), none)).toBe(
      "Tiền để dành chưa có hạn dùng, rút ít ảnh hưởng nhất.",
    );
  });
  it("Quỹ mục tiêu: có hạn hoặc chưa có hạn", () => {
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ type: "goal", deadline: "2027-03-01" }), none)).toBe(
      "Mục tiêu còn xa hạn (1/3), ứng tạm rồi hoàn.",
    );
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ type: "goal" }), none)).toBe(
      "Mục tiêu chưa có hạn, ứng tạm rồi hoàn.",
    );
  });
  it("Quỹ Nhà: có lịch hoàn hoặc không", () => {
    const adv = { id: "a", from_fund: "x", amount: 1, repaid: 0, repay_by: "2026-11-03", reason: "" };
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ type: "bills" }), { advances: [adv] })).toBe(
      "Ứng tạm, Momchi hoàn trước 3/11, kịp hạn hóa đơn.",
    );
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ type: "bills" }), none)).toBe(
      "Ứng tạm từ Quỹ Nhà, có lịch hoàn trả.",
    );
  });
  it("Quỹ chi tiêu: thiết yếu hoặc khác", () => {
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ categories: ["an_uong"] }), none)).toBe(
      "Phần dư sau khi chừa tiền ăn tối thiểu.",
    );
    expect(sourceWhy({ fund_id: "x", amount: 1 }, f({ categories: ["mua_sam"] }), none)).toBe(
      "Quỹ chi tiêu còn dư, chưa tới lúc cần.",
    );
  });
});

describe("confirmLabel / confirmMode / rescueFromNav", () => {
  const payment = { tx_id: "t1", merchant: "Phúc Long" };
  it("không có thanh toán gốc: gom về ví, mode hold", () => {
    expect(confirmLabel({ payment: null })).toBe("Gom về Ví MoMo");
    expect(confirmMode({ payment: undefined })).toBe("hold");
  });
  it("có thanh toán gốc: gom và trả đúng cửa hàng, mode pay", () => {
    expect(confirmLabel({ payment })).toBe("Gom & trả Phúc Long");
    expect(confirmMode({ payment })).toBe("pay");
  });
  it("chuyển tiền cho người: nút nói chuyển cho ai", () => {
    const toMom = { tx_id: "t2", merchant: "Mẹ", raw_desc: "Chuyển tiền" };
    expect(confirmLabel({ payment: toMom })).toBe("Gom & chuyển cho Mẹ");
    expect(confirmMode({ payment: toMom })).toBe("pay");
  });
  it("chỉ lưu để duyệt sau", () => {
    expect(confirmLabel({ payment }, true)).toBe("Lưu để duyệt sau");
  });
  it("rescueFromNav giữ payment, bỏ state sai", () => {
    expect(rescueFromNav({ rescue: { amount: 85_000, reason: "Phúc Long", payment } })).toEqual({
      amount: 85_000,
      reason: "Phúc Long",
      is_need: true,
      payment,
    });
    expect(rescueFromNav({ rescue: { amount: 0, reason: "x" } })).toBeNull();
    expect(rescueFromNav(null)).toBeNull();
  });
  it("rescueRequestBody mang theo payment", () => {
    expect(rescueRequestBody({ amount: 5, reason: "x", payment }, false).payment).toEqual(payment);
    expect(rescueRequestBody({ amount: 5, reason: "x" }, false)).not.toHaveProperty("payment");
  });
});

describe("fundTakeRows", () => {
  it("mỗi Quỹ bị lấy một hàng: trước, lấy, còn lại, hạn hoàn của khoản ứng", () => {
    const rows = fundTakeRows(plan, initialValues(plan), state);
    expect(rows.map((r) => r.fundId)).toEqual(["sinh-loi", "nha"]);
    const nha = rows[1];
    expect(nha).toMatchObject({ before: 2_000_000, take: 500_000, after: 1_500_000, repayBy: "2026-11-02" });
    expect(rows[0]).toMatchObject({ before: 800_000, take: 800_000, after: 0, repayBy: null });
    for (const r of rows) expect(r.before - r.take).toBe(r.after);
  });

  it("theo số trên thanh kéo, bỏ Quỹ kéo về 0, không vượt số dư", () => {
    const rows = fundTakeRows(plan, { "sinh-loi": 0, nha: 9_000_000 }, state);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fundId: "nha", take: 2_000_000, after: 0 });
  });

  it("Quỹ bị khóa không hiện thanh", () => {
    const locked: RescuePlan = { ...plan, sources: [src({ fund_id: "hoc-phi", amount: 300_000 })] };
    expect(fundTakeRows(locked, initialValues(locked), state)).toEqual([]);
  });
});

describe("foodShort", () => {
  it("tiền ăn còn thiếu = gap − need, không âm, không gap thì 0", () => {
    expect(foodShort({ need: 500_000, gap: 828_000 })).toBe(328_000);
    expect(foodShort({ need: 500_000, gap: 300_000 })).toBe(0);
    expect(foodShort({ need: 500_000, gap: undefined })).toBe(0);
  });
});
