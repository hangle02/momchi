import { describe, expect, it } from "vitest";
import { spendingCandidates, transferSources } from "../../src/lib/payments";
import {
  canLock,
  costLine,
  lockedOn,
  lockPresets,
  nameMatches,
  readyLabel,
  unlockErrors,
  unlockReady,
} from "../../src/lib/savingLock";
import type { Fund } from "../../src/lib/types";

const fund = (over: Partial<Fund> = {}): Fund => ({
  id: "vui-choi",
  name: "Vui chơi tự do",
  emoji: "",
  type: "spending",
  balance: 500_000,
  interest_on: false,
  categories: ["giai_tri"],
  ai_locked: false,
  ...over,
});
const locked = fund({ saving_lock: { until: "2027-02-01" } });

describe("khóa để dành", () => {
  it("chỉ khóa trước ngày until; không truyền ngày thì coi là đang khóa", () => {
    expect(lockedOn(locked, "2026-11-02")).toBe(true);
    expect(lockedOn(locked, "2027-02-01")).toBe(false);
    expect(lockedOn(locked)).toBe(true);
    expect(lockedOn(fund())).toBe(false);
  });

  it("không khóa Quỹ Nhà & Hóa đơn hay Dự phòng", () => {
    expect(canLock(fund({ type: "bills" }))).toBe(false);
    expect(canLock(fund({ type: "buffer" }))).toBe(false);
    expect(canLock(fund({ type: "goal" }))).toBe(true);
  });

  it("Quỹ khóa không hiện ở chỗ chọn Quỹ để trả / chuyển", () => {
    const funds = [fund({ id: "an-uong", name: "Ăn uống" }), locked];
    expect(spendingCandidates(funds).map((f) => f.id)).toEqual(["an-uong"]);
    expect(transferSources(funds).map((f) => f.id)).toEqual(["an-uong"]);
  });

  it("mốc gợi ý có hạn mục tiêu khi còn ở tương lai", () => {
    expect(lockPresets("2026-11-02").map((p) => p.label)).toEqual(["1 tháng", "3 tháng", "6 tháng"]);
    expect(lockPresets("2026-11-02", "2027-03-01").at(-1)).toEqual({ label: "Tới hạn mục tiêu", until: "2027-03-01" });
    expect(lockPresets("2026-11-02", "2026-10-01")).toHaveLength(3);
  });

  it("gõ lại tên Quỹ: không phân biệt hoa thường, khoảng trắng thừa", () => {
    expect(nameMatches("  VUI CHƠI   tự do ", "Vui chơi tự do")).toBe(true);
    expect(nameMatches("vui choi tu do", "Vui chơi tự do")).toBe(false);
    expect(nameMatches("Vui chơi tự do", "Quỹ Vui chơi tự do")).toBe(true);
    expect(nameMatches("quỹ vui chơi tự do", "Quỹ Vui chơi tự do")).toBe(true);
  });

  it("lỗi form xin mở trùng luật backend", () => {
    const ok = { amount: 100_000, reason: "đóng học phí kỳ hè", confirm: "Vui chơi tự do", endLock: false };
    expect(unlockErrors(locked, ok)).toEqual({});
    expect(unlockErrors(locked, { ...ok, amount: 600_000 }).amount).toBeTruthy();
    expect(unlockErrors(locked, { ...ok, amount: 0 }).amount).toBeTruthy();
    expect(unlockErrors(locked, { ...ok, amount: 0, endLock: true })).toEqual({});
    expect(unlockErrors(locked, { ...ok, reason: "cần" }).reason).toBeTruthy();
    expect(unlockErrors(locked, { ...ok, confirm: "abc" }).confirm).toBeTruthy();
  });

  it("đủ 24 giờ theo ngày của user (demo có thể khác ngày thật)", () => {
    const req = {
      amount: 1,
      reason: "x",
      end_lock: false,
      requested_at: "2026-11-02T09:00:00+07:00",
      ready_at: "2026-11-03T09:00:00+07:00",
    };
    expect(unlockReady(req, "2026-11-01")).toBe(false);
    expect(unlockReady(req, "2026-11-04")).toBe(true);
    expect(readyLabel(req.ready_at)).toBe("9:00 ngày 3/11");
  });

  it("câu cái giá nói còn bao lâu và mục tiêu lùi bao nhiêu", () => {
    const goal = fund({ type: "goal", target: 1_000_000, balance: 500_000, saving_lock: { until: "2026-12-02" } });
    expect(costLine(goal, "2026-11-02", 250_000)).toBe("Còn 30 ngày nữa là tới hạn mở khóa. Mục tiêu sẽ lùi từ 50% về 25%.");
  });
});
