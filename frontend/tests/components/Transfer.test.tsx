import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { QUICK_ACTIONS } from "../../src/components/home/QuickActions";
import { TransferScreen } from "../../src/pages/Transfer";
import type { Fund, UserState } from "../../src/lib/types";

function fund(p: Partial<Fund> & { id: string }): Fund {
  return { name: p.id, emoji: "", type: "spending", balance: 0, interest_on: false, categories: [], ai_locked: false, ...p };
}

const state = {
  user_id: "u",
  today: "2026-11-02",
  wallet_balance: 100_000,
  funds: [
    fund({ id: "an-uong", name: "Quỹ Ăn uống", balance: 1_200_000, categories: ["an_uong"] }),
    fund({ id: "vui-choi", name: "Quỹ Vui chơi", balance: 300_000, categories: ["giai_tri"] }),
    fund({ id: "du-phong", name: "Quỹ Dự phòng", type: "buffer", balance: 6_000_000, target: 6_000_000 }),
  ],
  rules: [],
  advances: [],
  plan_approved: true,
} as unknown as UserState;

function render(from?: string, to?: string) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <TransferScreen user="u" state={state} from={from} to={to} />
    </MemoryRouter>,
  );
}

describe("Transfer", () => {
  it("trạng thái đầu: hai ô Từ / Đến, nút đổi chiều, chip số tiền, nút chính tắt", () => {
    const html = render();
    expect(html).toContain('aria-label="Từ"');
    expect(html).toContain('aria-label="Đến"');
    expect(html).toContain('aria-label="Đổi chiều"');
    for (const chip of ["100k", "200k", "500k", "Tất cả"]) expect(html).toContain(`>${chip}<`);
    expect(html).toContain("Ghi chú");
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*class="btn btn-primary w-full">Chuyển<\/button>/);
  });

  it("mặc định từ ví sang Quỹ đầu tiên, hiện số có thể chuyển", () => {
    const html = render();
    expect(html).toContain("Ví MoMo");
    expect(html).toContain("Có thể chuyển 100k");
    expect(html).toContain("Quỹ Ăn uống");
  });

  it("?from= & ?to= chọn sẵn", () => {
    const html = render("vui-choi", "an-uong");
    expect(html).toContain("Từ: Quỹ Vui chơi");
    expect(html).toContain("Đến: Quỹ Ăn uống");
    expect(html).toContain("Có thể chuyển 300k");
  });

  it("Dự phòng chưa vượt mức: có thể chuyển 0đ và ghi chú", () => {
    const html = render("du-phong", "vi");
    expect(html).toContain("Có thể chuyển 0đ");
    expect(html).toContain("Chỉ phần vượt mức dự phòng");
  });

  it("lối tắt Chuyển quỹ trên Home dẫn tới /transfer", () => {
    expect(QUICK_ACTIONS.find((a) => a.label === "Chuyển quỹ")?.to).toBe("/transfer");
  });
});
