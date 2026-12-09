import { describe, expect, it } from "vitest";
import {
  activeHolds,
  defaultSource,
  freeWallet,
  heldTotal,
  holdIdOf,
  holdRemaining,
  holdSourceOptions,
  latestHold,
} from "../../src/lib/holds";
import { formatShortVND } from "../../src/lib/format";
import { available, endpoints } from "../../src/lib/transfer";
import { sliderMax } from "../../src/lib/rescue";
import type { UserState, WalletHold } from "../../src/lib/types";

const hold = (over: Partial<WalletHold>): WalletHold => ({
  id: "h1",
  plan_id: "rescue-1",
  reason: "Hàn răng",
  amount: 1_500_000,
  used: 0,
  released: 0,
  created: "2026-11-02",
  sources: [],
  status: "active",
  ...over,
});

describe("holdRemaining", () => {
  it("amount - used - released, không âm", () => {
    expect(holdRemaining(hold({}))).toBe(1_500_000);
    expect(holdRemaining(hold({ used: 500_000, released: 200_000 }))).toBe(800_000);
    expect(holdRemaining(hold({ used: 1_500_000, released: 100_000 }))).toBe(0);
  });
});

describe("activeHolds / heldTotal", () => {
  const state: Pick<UserState, "holds"> = {
    holds: [
      hold({ id: "a", amount: 1_000_000, used: 400_000 }),
      hold({ id: "b", status: "closed", amount: 500_000 }),
      hold({ id: "c", amount: 300_000, released: 300_000 }),
      hold({ id: "d", amount: 200_000, created: "2026-11-05" }),
    ],
  };
  it("chỉ lấy khoản còn hiệu lực và còn dư", () => {
    expect(activeHolds(state).map((h) => h.id)).toEqual(["a", "d"]);
  });
  it("tổng đang giữ", () => {
    expect(heldTotal(state)).toBe(600_000 + 200_000);
  });
  it("state cũ không có holds", () => {
    expect(activeHolds({})).toEqual([]);
    expect(heldTotal({})).toBe(0);
  });
  it("khoản mới nhất", () => {
    expect(latestHold(state)?.id).toBe("d");
    expect(latestHold({ holds: [] })).toBeNull();
  });
});

describe("nguồn tiền khi quét mã", () => {
  const state: Pick<UserState, "holds"> = {
    holds: [hold({ id: "a" }), hold({ id: "d", reason: "Sửa xe", amount: 200_000, created: "2026-11-05" })],
  };
  it("mặc định chọn khoản đã gom mới nhất; không có thì để Momchi gợi ý", () => {
    expect(defaultSource(state)).toBe("hold:d");
    expect(defaultSource({ holds: [] })).toBe("");
    expect(defaultSource({})).toBe("");
  });
  it("lựa chọn nằm đầu danh sách, nhãn có lý do và số còn lại", () => {
    const opts = holdSourceOptions(state, formatShortVND);
    expect(opts[0]).toEqual({ value: "hold:d", label: "Tiền đã gom cho Sửa xe (còn 200k)" });
    expect(opts[1].label).toBe("Tiền đã gom cho Hàn răng (còn 1,5tr)");
  });
  it("holdIdOf", () => {
    expect(holdIdOf("hold:abc")).toBe("abc");
    expect(holdIdOf("nha")).toBeNull();
    expect(holdIdOf("")).toBeNull();
  });
});

describe("ví tự do", () => {
  const holds = [hold({ amount: 1_500_000 })];
  it("freeWallet trừ tiền đang giữ, không âm", () => {
    expect(freeWallet({ wallet_balance: 2_000_000, holds })).toBe(500_000);
    expect(freeWallet({ wallet_balance: 1_000_000, holds })).toBe(0);
  });
  it("thanh kéo của ví và số chuyển đi được không đụng tiền đang giữ", () => {
    const st = { funds: [], wallet_balance: 2_000_000, holds, today: "2026-11-02" };
    expect(sliderMax("vi", st, true)).toBe(500_000);
    const wallet = endpoints(st)[0];
    expect(wallet.balance).toBe(2_000_000); // số hiển thị của ví giữ nguyên
    expect(available(wallet, st.today)).toBe(500_000);
  });
});
