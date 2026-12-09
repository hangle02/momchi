import { describe, expect, it } from "vitest";
import {
  ACTION_ROWS,
  LEVELS,
  NEVER_AUTO_TEXT,
  actionLabel,
  applyPreset,
  customCount,
  isDirty,
  levelOf,
  maxAutoLabel,
  presetDesc,
  routingOn,
  sanitized,
  togglePaused,
  walletFloatAsk,
  withLevel,
  withRouting,
} from "../../src/lib/autonomyView";
import type { AutonomySettings } from "../../src/lib/types";

const base: AutonomySettings = {
  paused: false,
  per_action: { payment_routing: "auto_notify", wallet_float: "auto_notify" },
  default_level: "ask_first",
  max_auto_amount: 300_000,
  snooze_days: 7,
};

describe("ACTION_ROWS", () => {
  it("đủ 9 loại việc của backend (ActionType), không trùng, không có việc 'không bao giờ'", () => {
    const ids = ACTION_ROWS.map((r) => r.id).sort();
    expect(ids).toEqual(
      [
        "bill_reserve",
        "daily_allowance",
        "goal_contribution",
        "income_split",
        "payment_routing",
        "repay_advance",
        "restock_reserve",
        "sweep_leftover",
        "wallet_float",
      ].sort(),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const never of ["external_payment", "advance_from_bills", "create_fund", "close_fund", "message_others", "credit"]) {
      expect(ids).not.toContain(never);
    }
  });
  it("3 mức theo design §7G", () => {
    expect(LEVELS.map((l) => l.id)).toEqual(["suggest_only", "ask_first", "auto_notify"]);
  });
  it("5 việc không bao giờ tự làm", () => {
    expect(NEVER_AUTO_TEXT).toHaveLength(5);
  });
  it("actionLabel rơi về id khi lạ", () => {
    expect(actionLabel("wallet_float")).toBe("Nạp lại tiền sẵn trong ví");
    expect(actionLabel("la")).toBe("la");
  });
});

describe("levelOf / withLevel", () => {
  it("việc chưa đặt thì theo mức mặc định", () => {
    expect(levelOf(base, "sweep_leftover")).toBe("ask_first");
    expect(levelOf(base, "wallet_float")).toBe("auto_notify");
  });
  it("đặt mức khác mặc định thì lưu key, bằng mặc định thì bỏ key", () => {
    const up = withLevel(base, "sweep_leftover", "auto_notify");
    expect(up.per_action.sweep_leftover).toBe("auto_notify");
    const back = withLevel(up, "sweep_leftover", "ask_first");
    expect("sweep_leftover" in back.per_action).toBe(false);
  });
  it("không sửa object gốc", () => {
    withLevel(base, "sweep_leftover", "suggest_only");
    expect("sweep_leftover" in base.per_action).toBe(false);
  });
});

describe("togglePaused / isDirty / sanitized", () => {
  it("togglePaused đảo cờ", () => {
    expect(togglePaused(base).paused).toBe(true);
    expect(togglePaused(togglePaused(base)).paused).toBe(false);
  });
  it("isDirty", () => {
    expect(isDirty(base, base)).toBe(false);
    expect(isDirty(base, withLevel(base, "goal_contribution", "auto_notify"))).toBe(true);
    expect(isDirty(base, { ...base, max_auto_amount: 500_000 })).toBe(true);
    // cùng ý nghĩa dù khác cách lưu
    expect(isDirty(base, { ...base, per_action: { ...base.per_action, sweep_leftover: "ask_first" } })).toBe(false);
  });
  it("sanitized đưa số về nguyên không âm", () => {
    expect(sanitized({ ...base, max_auto_amount: -5, snooze_days: 2.6 })).toMatchObject({
      max_auto_amount: 0,
      snooze_days: 3,
    });
  });
});

describe("câu chữ", () => {
  it("maxAutoLabel / walletFloatAsk", () => {
    expect(maxAutoLabel(300_000)).toBe("Tối đa 300k mỗi lần");
    expect(maxAutoLabel(0)).toBe("Không tự làm khoản nào");
    expect(walletFloatAsk(200_000)).toBe("Đổi mức tiền sẵn trong ví thành 200k");
  });
});

describe("3 mức có sẵn + công tắc trừ đúng Quỹ", () => {
  const custom: AutonomySettings = {
    paused: true,
    default_level: "ask_first",
    per_action: {
      payment_routing: "auto_notify",
      wallet_float: "auto_notify",
      sweep_leftover: "suggest_only",
      bill_reserve: "auto_notify",
    },
    max_auto_amount: 500_000,
    snooze_days: 14,
  };

  it("routingOn theo mức của việc trừ đúng Quỹ", () => {
    expect(routingOn(base)).toBe(true);
    expect(routingOn({ ...base, per_action: {} })).toBe(false);
    expect(routingOn({ ...base, per_action: {}, default_level: "auto_notify" })).toBe(true);
  });

  it("chọn mức: bỏ việc đặt riêng, giữ công tắc, giữ tạm dừng / hạn mức / số ngày", () => {
    expect(applyPreset(custom, "suggest_only")).toEqual({
      paused: true,
      default_level: "suggest_only",
      per_action: { payment_routing: "auto_notify", wallet_float: "auto_notify" },
      max_auto_amount: 500_000,
      snooze_days: 14,
    });
    const off = { ...custom, per_action: { sweep_leftover: "auto_notify" as const } };
    // Công tắc tắt + Tự làm: cặp trừ đúng Quỹ không cao hơn Hỏi trước.
    expect(applyPreset(off, "auto_notify").per_action).toEqual({
      payment_routing: "ask_first",
      wallet_float: "ask_first",
    });
    expect(applyPreset(off, "suggest_only").per_action).toEqual({
      payment_routing: "suggest_only",
      wallet_float: "suggest_only",
    });
    expect(customCount(applyPreset(custom, "ask_first"))).toBe(0);
  });

  it("công tắc chỉ đổi cặp trừ đúng Quỹ, giữ việc đặt riêng khác", () => {
    const off = withRouting(custom, false);
    expect(off.per_action).toEqual({
      payment_routing: "ask_first",
      wallet_float: "ask_first",
      sweep_leftover: "suggest_only",
      bill_reserve: "auto_notify",
    });
    expect(routingOn(off)).toBe(false);
    expect(off.max_auto_amount).toBe(500_000);
    const on = withRouting(off, true);
    expect(routingOn(on)).toBe(true);
    expect(on.per_action.wallet_float).toBe("auto_notify");
    expect(isDirty(on, custom)).toBe(false);
  });

  it("đếm việc đặt riêng, không tính cặp trừ đúng Quỹ", () => {
    expect(customCount(base)).toBe(0);
    expect(customCount(custom)).toBe(2);
    // Sửa trong Tùy chỉnh từng việc vẫn đi qua withLevel trên cùng bản nháp.
    expect(customCount(withLevel(custom, "goal_contribution", "auto_notify"))).toBe(3);
  });

  it("mô tả thẻ mức: thẻ Tự làm nêu hạn mức đang đặt", () => {
    expect(presetDesc("auto_notify", 300_000)).toBe("Tự chạy quy tắc đã duyệt, tối đa 300k/lần, hoàn tác trong 24 giờ.");
    expect(presetDesc("auto_notify", 1_000_000)).toContain("tối đa 1tr/lần");
    expect(presetDesc("auto_notify", 0)).toContain("chưa tự làm khoản nào");
    expect(presetDesc("ask_first", 500_000)).toBe("Mỗi việc chờ bạn duyệt 1 chạm.");
  });
});
