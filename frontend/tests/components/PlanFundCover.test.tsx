import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import vpPlan from "../../../backend/data/fixtures/vanphong/plan.json";
import PlanFundCover, { planAmount } from "../../src/components/onboarding/PlanFundCover";
import { fillAmount, monthlyAmount } from "../../src/lib/planDraft";
import type { Plan } from "../../src/lib/types";

const plan = vpPlan as unknown as Plan;
const esc = (t: string) => t.replace(/&/g, "&amp;");
const fund = (id: string) => plan.funds.find((f) => f.fund.id === id)!.fund;

describe("thẻ Quỹ ở màn Kế hoạch", () => {
  it("số tiền mỗi tháng giống số trong kế hoạch (Quỹ chia % và Quỹ hóa đơn)", () => {
    for (const { fund: f } of plan.funds) {
      const a = planAmount(plan, f);
      const expected = monthlyAmount(plan, f.id) ?? fillAmount(plan, f.id);
      if (expected != null) expect(a?.amount).toBe(expected);
    }
  });

  it("thẻ có ảnh bìa như màn Quỹ, tên, nhãn ngắn, số tiền/tháng, nút Sửa; phần sửa ẩn khi đóng", () => {
    const f = plan.funds[0].fund;
    const html = renderToStaticMarkup(
      <PlanFundCover plan={plan} fund={f} note="Chuyển ngay 1,8tr" open={false} onToggleOpen={() => {}} detailId="d1">
        <p>Phần sửa</p>
      </PlanFundCover>,
    );
    expect(html).toContain(esc(f.name));
    expect(html).toContain("Chuyển ngay 1,8tr");
    expect(html).toContain("/tháng");
    expect(html).toContain(`aria-label="Sửa ${esc(f.name)}"`);
    expect(html).toContain("<svg");
    expect(html).not.toContain("Phần sửa");
  });

  it("mở thì hiện phần sửa và nút đổi thành Xong", () => {
    const f = fund(plan.funds[1].fund.id);
    const html = renderToStaticMarkup(
      <PlanFundCover plan={plan} fund={f} note={null} open kept onToggleOpen={() => {}} detailId="d2">
        <p>Phần sửa</p>
      </PlanFundCover>,
    );
    expect(html).toContain("Phần sửa");
    expect(html).toContain(">Xong");
    expect(html).toContain('aria-expanded="true"');
  });

  it("có onEditAmount thì số tiền mỗi tháng là nút sửa; không có thì chỉ là chữ", () => {
    const f = fund("vui-choi");
    const label = `aria-label="Sửa số tiền mỗi tháng của ${esc(f.name)}"`;
    const withEdit = renderToStaticMarkup(
      <PlanFundCover plan={plan} fund={f} note={null} open={false} onToggleOpen={() => {}} onEditAmount={() => {}} detailId="d3" />,
    );
    expect(withEdit).toContain(label);
    const plain = renderToStaticMarkup(
      <PlanFundCover plan={plan} fund={f} note={null} open={false} onToggleOpen={() => {}} detailId="d3" />,
    );
    expect(plain).not.toContain(label);
  });
});
