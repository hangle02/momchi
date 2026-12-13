import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AddChild from "../../src/components/family/AddChild";
import ChildSide from "../../src/components/family/ChildSide";
import ParentSide from "../../src/components/family/ParentSide";
import {
  acceptInvite,
  addChild,
  confirmLixiSplit,
  decideGoal,
  emptyFamily,
  markChoreDone,
  matchGoal,
  proposeGoal,
  receive,
  todayChores,
} from "../../src/lib/family";
import type { FamilyState } from "../../src/lib/family";

// Không có DOM: render markup từ state dựng bằng đúng các hàm mà nút bấm gọi.
const noop = () => {};
const c0 = (s: FamilyState) => s.children[0];
const parentHtml = (s: FamilyState) => renderToStaticMarkup(<ParentSide child={c0(s)} state={s} apply={noop} />);
const childHtml = (s: FamilyState) => renderToStaticMarkup(<ChildSide child={c0(s)} state={s} apply={noop} />);
const primaries = (html: string) => (html.match(/btn btn-primary/g) ?? []).length;

function bin(): FamilyState {
  const { state, child } = addChild(emptyFamily("2026-11-02"), { name: "Bin", age: 9, scenario: "kid" });
  return acceptInvite(state, child.id, "detail");
}
function withGoal(s: FamilyState): FamilyState {
  s = proposeGoal(s, "c1", { title: "Bộ lego", price: 100_000, image: "box" });
  return decideGoal(s, "c1", c0(s).goals![0].id, true);
}

describe("Nhà Mình, con nhỏ: thêm con", () => {
  it("tình huống Con nhỏ đứng đầu danh sách", () => {
    const html = renderToStaticMarkup(<AddChild onCreate={noop} />);
    expect(html).toContain("Con nhỏ: để dành mua món mình thích");
    expect(html.indexOf("Con nhỏ")).toBeLessThan(html.indexOf("Lì xì"));
  });
});

describe("Nhà Mình, con nhỏ: màn của con", () => {
  it("tiền và sao ở trên cùng, việc hôm nay, đặt mục tiêu; đúng một nút chính; không emoji", () => {
    const html = childHtml(bin());
    expect(html).toContain("Tiền của con");
    expect(html).toContain("sao");
    expect(html).toContain("Việc hôm nay");
    expect(html).toContain("Dọn giường");
    expect(html).toContain("Con làm xong rồi");
    expect(html).toContain("Con muốn để dành mua gì?");
    expect(html).toContain("Gửi ba mẹ xem");
    expect(html).not.toContain("Con hơi kẹt"); // con nhỏ không có flow thiếu tiền
    expect(primaries(html)).toBe(1);
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("đã gửi mục tiêu: con chờ ba mẹ; ba mẹ thấy Đồng ý / Mình bàn thêm nha", () => {
    const s = proposeGoal(bin(), "c1", { title: "Bộ lego", price: 100_000, image: "box" });
    expect(childHtml(s)).toContain("Đã gửi ba mẹ");
    const p = parentHtml(s);
    expect(p).toContain("Bin muốn để dành mua Bộ lego");
    expect(p).toContain("Đồng ý");
    expect(p).toContain("Mình bàn thêm nha");
  });

  it("đang để dành: thanh tiến độ và Bỏ tiền vào mục tiêu; đủ tiền thì nút chính là Mua món này", () => {
    let s = withGoal(receive(bin(), "c1", "spend", { from: "Ba mẹ", amount: 30_000, message: "" }));
    let html = childHtml(s);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("Bỏ tiền vào mục tiêu");
    expect(html).toContain("Con đổi ý");
    s = matchGoal(s, "c1", 100_000, "Ba mẹ góp");
    html = childHtml(s);
    expect(html).toContain("Đủ rồi! Con mua luôn nhé?");
    expect(html).toMatch(/btn btn-primary[^>]*>.*Mua món này/);
    expect(primaries(html)).toBe(1);
    expect(parentHtml(s)).toContain("tự mua");
  });

  it("ba mẹ nhờ làm lại: con thấy câu nhắn và làm lại được", async () => {
    const { redoChore } = await import("../../src/lib/family");
    let s = bin();
    const run = todayChores(c0(s), s.today)[0].run;
    s = redoChore(markChoreDone(s, "c1", run.id), "c1", run.id, "Còn chút xíu nữa thôi");
    expect(childHtml(s)).toContain("Ba mẹ nhắn: &quot;Còn chút xíu nữa thôi&quot;");
  });
});

describe("Nhà Mình, con nhỏ: màn của ba mẹ", () => {
  it("con báo xong: khung Chờ ba mẹ xem với Giỏi lắm và Làm lại chút nha, không có nút từ chối", () => {
    let s = bin();
    const run = todayChores(c0(s), s.today)[0].run;
    s = markChoreDone(s, "c1", run.id);
    const html = parentHtml(s);
    expect(html).toContain("Bin làm xong 1 việc, chờ ba mẹ xem.");
    expect(html).toContain("Chờ ba mẹ xem");
    expect(html).toContain("Bin làm xong: Dọn giường");
    expect(html).toContain("Giỏi lắm");
    expect(html).toContain("Làm lại chút nha");
    expect(html).not.toContain("Từ chối");
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("mục tiêu đang để dành: ba mẹ thấy tiến độ và Góp thêm", () => {
    const html = parentHtml(withGoal(bin()));
    expect(html).toContain("Mục tiêu của Bin");
    expect(html).toContain("Góp thêm");
  });
});

describe("Sổ lì xì", () => {
  it("sau Tết: ba mẹ thấy dòng của năm và nút mở Quỹ Lì Xì Tết này", () => {
    const { state, child } = addChild(emptyFamily("2027-02-10"), { name: "Na", age: 9, scenario: "lixi" });
    let s = acceptInvite(state, child.id, "detail");
    s = receive(s, "c1", "lixi", { from: "Ông bà", amount: 500_000, message: "" });
    s = confirmLixiSplit(confirmLixiSplit(s, "c1", "parent"), "c1", "child");
    const html = parentHtml(s);
    expect(html).toContain("Tết 2027");
    expect(html).toContain("1 người gửi");
    expect(html).toContain("Để dành tới hôm nay");
    expect(html).toContain("Mở Quỹ Lì Xì Tết này");
    expect(childHtml(s)).not.toContain("Mở Quỹ Lì Xì Tết này");
  });
});
