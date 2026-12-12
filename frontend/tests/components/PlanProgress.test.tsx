import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PlanProgress, { PLAN_STEPS, SLOW_AFTER_S, planProgress } from "../../src/components/plan/PlanProgress";

describe("planProgress", () => {
  it("bước đi theo thời gian, thanh không bao giờ tới 100%", () => {
    expect(planProgress(0)).toEqual({ step: 0, pct: 0, slow: false });
    expect(planProgress(PLAN_STEPS[1].at).step).toBe(1);
    expect(planProgress(30).step).toBe(2);
    expect(planProgress(60).step).toBe(PLAN_STEPS.length - 1);
    expect(planProgress(600).pct).toBeLessThanOrEqual(95);
    expect(planProgress(20).pct).toBeLessThan(planProgress(40).pct);
  });

  it("chờ lâu thì báo trấn an", () => {
    expect(planProgress(SLOW_AFTER_S - 1).slow).toBe(false);
    expect(planProgress(SLOW_AFTER_S).slow).toBe(true);
  });
});

describe("PlanProgress", () => {
  it("hiện tiêu đề, các bước, thanh tiến trình; không có nút chính", () => {
    const html = renderToStaticMarkup(<PlanProgress />);
    expect(html).toContain("Momchi đang soạn kế hoạch Quỹ");
    expect(html).toContain('role="progressbar"');
    PLAN_STEPS.forEach((s) => expect(html).toContain(s.text));
    expect(html).not.toContain("btn-primary");
  });

  it("bản gọn chỉ có thanh và một dòng", () => {
    const html = renderToStaticMarkup(<PlanProgress compact title="Momchi đang tính lại kế hoạch" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain(PLAN_STEPS[0].text);
    expect(html).not.toContain(PLAN_STEPS[1].text);
  });
});
