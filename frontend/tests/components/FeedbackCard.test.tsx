import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FeedbackCard from "../../src/components/feedback/FeedbackCard";
import FinalSurvey from "../../src/components/feedback/FinalSurvey";

describe("Góp ý và khảo sát", () => {
  it("Góp ý: thang 1–5, ô chữ, nút gửi phụ (không thêm nút hồng)", () => {
    const html = renderToStaticMarkup(<FeedbackCard />);
    expect(html).toContain("Góp ý cho Momchi");
    for (const n of [1, 2, 3, 4, 5]) expect(html).toContain(`>${n}</button>`);
    expect(html).toContain("<textarea");
    expect(html).toContain("Gửi góp ý");
    expect(html).not.toContain("btn-primary");
    expect(html).toMatch(/disabled=""[^>]*>Gửi góp ý/);
  });

  it("Khảo sát cuối không hiện trước khi kiểm điều kiện (render server)", () => {
    expect(renderToStaticMarkup(<FinalSurvey />)).toBe("");
  });
});
