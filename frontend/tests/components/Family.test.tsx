import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ChildSide from "../../src/components/family/ChildSide";
import ParentSide from "../../src/components/family/ParentSide";
import { acceptInvite, addChild, advanceDay, changeRent, emptyFamily, sendStuck, spend } from "../../src/lib/family";
import type { FamilyState } from "../../src/lib/family";

// Không có DOM: render markup từ state đã dựng bằng đúng các hàm mà nút bấm gọi.
const noop = () => {};
const child = (s: FamilyState) => s.children[0];
const parentHtml = (s: FamilyState) =>
  renderToStaticMarkup(<ParentSide child={child(s)} state={s} apply={noop} />);
const childHtml = (s: FamilyState) => renderToStaticMarkup(<ChildSide child={child(s)} state={s} apply={noop} />);

function study(): FamilyState {
  const { state, child: c } = addChild(emptyFamily("2026-11-02"), { name: "Lan", age: 19, scenario: "study" });
  return acceptInvite(state, c.id, "total");
}

describe("Nhà Mình: màn hình", () => {
  it("con chưa nhận lời mời: ba mẹ thấy mã mời, con thấy bước chọn riêng tư", () => {
    const { state } = addChild(emptyFamily("2026-11-02"), { name: "Minh", age: 16, scenario: "allowance" });
    expect(parentHtml(state)).toContain("Mời Minh");
    expect(parentHtml(state)).toContain("xác minh trực tiếp");
    const html = childHtml(state);
    expect(html).toContain("Nhận lời mời");
    expect(html).toContain("Chỉ tổng chi tiêu");
  });

  it("con học xa nhà thấy một con số: hôm nay còn tiêu được", () => {
    const html = childHtml(study());
    expect(html).toContain("Hôm nay còn tiêu được");
    expect(html).toContain("65k");
    expect(html).toContain("Con hơi kẹt");
  });

  it("dự báo thiếu tiền trọ: con thấy số, ba mẹ chưa thấy gì", () => {
    const s = changeRent(study(), "c1", 2_200_000);
    const c = childHtml(s);
    expect(c).toContain("Ví có thể thiếu cho tiền trọ");
    expect(c).toContain("400k");
    expect(c).toContain("Con tự lo được");
    expect(parentHtml(s)).toContain("Không có gì cần ba mẹ lo");
  });

  it("con nhắn không kèm số: ba mẹ thấy lời nhắc tình cảm, nút chính Gọi con, không có số thiếu", () => {
    let s = changeRent(study(), "c1", 2_200_000);
    s = sendStuck(s, "c1", child(s).stuck[0].id, "Ba mẹ gọi con chút nhé", null);
    const html = parentHtml(s);
    expect(html).toContain("gọi hỏi thăm con nhé");
    expect(html).toMatch(/btn btn-primary[^>]*>.*Gọi con/);
    expect(html).toContain("Gửi chút tiền");
    expect(html).not.toContain("400k");
  });

  it("con im lặng tới sát hạn: ba mẹ nhận lời nhắc chung", () => {
    const s = advanceDay(advanceDay(changeRent(study(), "c1", 2_200_000)));
    expect(parentHtml(s)).toContain("có vẻ bận, ba mẹ gọi hỏi thăm");
  });

  it("tiền tiêu vặt: khoản vượt ngưỡng hiện trong hộp của ba mẹ với nút Duyệt", () => {
    const { state, child: c } = addChild(emptyFamily("2026-11-02"), { name: "Minh", age: 13, scenario: "allowance" });
    const s = spend(acceptInvite(state, c.id, "category"), c.id, { merchant: "Sách tham khảo", category: "study", amount: 150_000 }).state;
    const html = parentHtml(s);
    expect(html).toContain("Minh xin 150k cho Sách tham khảo");
    expect(html).toContain("Duyệt");
    expect(childHtml(s)).toContain("Đang chờ ba mẹ");
  });

  it("không có emoji trong màn Nhà Mình", () => {
    let s = changeRent(study(), "c1", 2_200_000);
    s = sendStuck(s, "c1", child(s).stuck[0].id, "Tháng này con hơi hụt chút ạ", 400_000);
    const all = parentHtml(s) + childHtml(s);
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("Nhà Mình trên Tổng quan", () => {
  it("chưa có con: lối vào; có con nhắn: đếm việc cần ba mẹ", async () => {
    const { MemoryRouter } = await import("react-router-dom");
    const { default: FamilyHomeCard } = await import("../../src/components/family/FamilyHomeCard");
    const html = (f: FamilyState) =>
      renderToStaticMarkup(
        <MemoryRouter>
          <FamilyHomeCard user="u" family={f} />
        </MemoryRouter>,
      );
    expect(html(emptyFamily("2026-11-02"))).toContain("Cùng con dùng Quỹ");
    let s = changeRent(study(), "c1", 2_200_000);
    expect(html(s)).toContain("Lan đang ổn");
    s = sendStuck(s, "c1", child(s).stuck[0].id, "Ba mẹ gọi con chút nhé", null);
    const h = html(s);
    expect(h).toContain("1 cần ba mẹ");
    expect(h).toContain("Lan vừa nhắn cho ba mẹ");
    expect(h).toContain("/family?child=c1");
  });
});

describe("Quỹ nguồn khi ba mẹ gửi con", () => {
  it("bỏ Dự phòng, Quỹ hết tiền, Quỹ khóa để dành; Quỹ chi tiêu lên đầu", async () => {
    const { sourceFunds } = await import("../../src/lib/familyMoney");
    const f = (id: string, type: "spending" | "buffer" | "goal" | "bills", balance: number, lock?: string) => ({
      id, name: id, emoji: "", type, balance, interest_on: false, categories: [], ai_locked: false,
      saving_lock: lock ? { until: lock } : null,
    });
    const out = sourceFunds(
      [f("nha", "bills", 3_000_000), f("du-phong", "buffer", 2_000_000), f("an", "spending", 500_000),
       f("rong", "spending", 0), f("dalat", "goal", 1_000_000, "2027-01-01")],
      "2026-11-02",
    );
    expect(out.map((x) => x.id)).toEqual(["an", "nha"]);
  });
});

describe("Lối vào Nhà Mình ở trang Quỹ và Tổng quan", () => {
  it("chưa có con: một dòng gọn có nút ẩn + Thêm con, dải giới thiệu hiện; có con: hiện tổng, dải ẩn", async () => {
    const { MemoryRouter } = await import("react-router-dom");
    const { FamilyFundRow, FamilyAnnouncement } = await import("../../src/components/family/FamilyEntry");
    const html = (f: FamilyState) =>
      renderToStaticMarkup(
        <MemoryRouter>
          <FamilyFundRow user="u" family={f} />
          <FamilyAnnouncement user="u" family={f} />
        </MemoryRouter>,
      );
    const empty = html(emptyFamily("2026-11-02"));
    expect(empty).toContain("Thêm con");
    expect(empty).toContain('aria-label="Ẩn Quỹ Nhà Mình khỏi trang Quỹ"');
    expect(empty).not.toContain("min-h-[132px]"); // không còn thẻ lớn khi chưa dùng
    expect(empty).toContain("Khám phá");
    const withKid = html(study());
    expect(withKid).toContain("Tiền các con đang giữ");
    expect(withKid).toContain("4.000.000");
    expect(withKid).not.toContain("Khám phá");
    expect(withKid).not.toContain("Ẩn Quỹ Nhà Mình");
  });
});
