import { describe, expect, it } from "vitest";
import {
  ACTION_ROWS,
  LEVELS,
  NEVER_AUTO_TEXT,
  actionLabel,
  isDirty,
  levelOf,
  maxAutoLabel,
  sanitized,
  togglePaused,
  walletFloatAsk,
  withLevel,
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
    expect(actionLabel("wallet_float")).toBe("Nạp lại tiền lẻ trong ví");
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
    expect(walletFloatAsk(200_000)).toBe("Đổi mức tiền lẻ trong ví (ví đệm) thành 200k");
  });
});
