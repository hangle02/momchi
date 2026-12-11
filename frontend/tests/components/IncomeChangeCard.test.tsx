import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import IncomeChangeCard, { monthLabel, pickIncomeChoice } from "../../src/components/plan/IncomeChangeCard";
import type { IncomeChange } from "../../src/lib/types";

// Môi trường test không có DOM: kiểm tra markup tĩnh + hàm quyết định khi bấm.

const UP: IncomeChange = {
  direction: "up",
  since: "2026-10",
  before: 2_500_000,
  after: 6_000_000,
  sources: [
    { source: "Lương", before: 2_500_000, after: 6_000_000, since: "2026-10-05" },
    { source: "Mẹ cho tiền sinh hoạt", before: 1_000_000, after: 1_500_000, since: "2026-10-01" },
  ],
};
const DOWN: IncomeChange = { ...UP, direction: "down", before: 6_000_000, after: 2_500_000, sources: [] };

const html = (change: IncomeChange, choice: "save" | "spend" | null, busy = false) =>
  renderToStaticMarkup(<IncomeChangeCard change={change} choice={choice} busy={busy} onChoose={() => {}} />);

describe("IncomeChangeCard", () => {
  it("đổi nhãn tháng", () => {
    expect(monthLabel("2026-10")).toBe("10/2026");
  });

  it("tăng: hiện tháng, số tiền, nguồn và nhóm lựa chọn", () => {
    const h = html(UP, "save");
    expect(h).toContain('aria-label="Thu nhập tăng"');
    expect(h).toContain("Thu nhập của bạn đã tăng");
    expect(h).toContain("Từ tháng 10/2026, thu nhập của bạn tăng từ khoảng 2,5tr lên 6tr mỗi tháng.");
    expect(h).toContain("Lương 2,5tr → 6tr · Mẹ cho tiền sinh hoạt 1tr → 1,5tr");
    expect(h).toContain("Bạn muốn Momchi chia phần tăng thế nào?");
    expect(h).toContain('role="radiogroup"');
    expect(h).toContain("Chi như cũ, cất phần tăng");
    expect(h).toContain("Tăng chi theo lương mới");
  });

  it("tăng: aria-checked theo lựa chọn hiện tại", () => {
    const save = html(UP, "save");
    expect(save.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(save.indexOf('aria-checked="true"')).toBeLessThan(save.indexOf("Tăng chi theo lương mới"));
    const spend = html(UP, "spend");
    expect(spend.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(spend.indexOf('aria-checked="true"')).toBeGreaterThan(spend.indexOf("Chi như cũ, cất phần tăng"));
    expect(html(UP, null).match(/aria-checked="true"/g)).toBeNull();
  });

  it("tăng: không có nguồn thì không in dòng nguồn", () => {
    expect(html({ ...UP, sources: [] }, "save")).not.toContain("→");
  });

  it("bận thì vô hiệu hóa cả hai lựa chọn", () => {
    const h = html(UP, "save", true);
    expect(h.match(/disabled=""/g)).toHaveLength(2);
    expect(html(UP, "save").match(/disabled=""/g)).toBeNull();
  });

  it("bấm lựa chọn khác thì gọi onChoose, bấm lựa chọn đang chọn thì không", () => {
    const fn = vi.fn();
    pickIncomeChoice("save", "spend", false, fn);
    expect(fn).toHaveBeenCalledWith("spend");
    fn.mockClear();
    pickIncomeChoice("save", "save", false, fn);
    pickIncomeChoice("save", "spend", true, fn);
    expect(fn).not.toHaveBeenCalled();
  });

  it("giảm: chỉ có ghi chú, không có nhóm lựa chọn", () => {
    const h = html(DOWN, null);
    expect(h).toContain('role="note"');
    expect(h).toContain("Từ tháng 10/2026, thu nhập của bạn giảm từ khoảng 6tr xuống 2,5tr mỗi tháng.");
    expect(h).toContain("Momchi đã lập kế hoạch theo mức mới.");
    expect(h).not.toContain("radiogroup");
  });

  it("chưa trả lời: nói rõ là lựa chọn tạm, không đánh dấu đã chọn, chọn lại đúng lựa chọn tạm vẫn gửi", () => {
    const h = renderToStaticMarkup(
      <IncomeChangeCard change={UP} choice="save" busy={false} confirmed={false} onChoose={() => {}} />,
    );
    expect(h).toContain("Momchi đang tạm chia theo cách");
    expect(h.match(/aria-checked="true"/g)).toBeNull();
    const fn = vi.fn();
    pickIncomeChoice("save", "save", false, fn, false);
    expect(fn).toHaveBeenCalledWith("save");
  });

  it("đã sửa kế hoạch: báo trước chọn lại sẽ mất chỉnh sửa; bận: có câu trạng thái; lỗi: có Thử lại", () => {
    const edited = renderToStaticMarkup(
      <IncomeChangeCard change={UP} choice="save" busy={false} edited onChoose={() => {}} />,
    );
    expect(edited).toContain("các chỉnh sửa của bạn trên thẻ sẽ mất");
    const busy = renderToStaticMarkup(<IncomeChangeCard change={UP} choice="save" busy onChoose={() => {}} />);
    expect(busy).toContain('role="status"');
    const failed = renderToStaticMarkup(
      <IncomeChangeCard change={UP} choice="save" busy={false} failed onRetry={() => {}} onChoose={() => {}} />,
    );
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Thử lại");
  });
});
