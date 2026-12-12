import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FamilyMembers, { canRemove } from "../../src/components/family/FamilyMembers";
import JoinFamily from "../../src/components/family/JoinFamily";
import ParentSide from "../../src/components/family/ParentSide";
import { acceptInvite, addChild, emptyFamily } from "../../src/lib/family";
import type { FamilyMeta } from "../../src/lib/familyStore";

// Nhà Mình nhiều người (backend app/family_group.py): "Mình là con", thành viên, mã mời.
const noop = () => {};
const join = async () => null;

function family() {
  const { state, child } = addChild(emptyFamily("2026-11-02"), { name: "Lan", age: 16, scenario: "allowance" });
  return { state, child };
}

const meta = (over: Partial<FamilyMeta> = {}): FamilyMeta => ({
  role: "owner",
  owner_name: "An",
  child_id: null,
  version: 3,
  parent_code: "NM-PAR3NT",
  members: [
    { id: "m-an", name: "An", role: "owner", child_id: null, is_me: true },
    { id: "m-binh", name: "Bình", role: "child", child_id: "c1", is_me: false },
    { id: "m-chi", name: "Chi", role: "parent", child_id: null, is_me: false },
  ],
  ...over,
});

describe("Mình là con", () => {
  it("ô nhập mã của con, điền sẵn mã từ link mời, một nút chính", () => {
    const html = renderToStaticMarkup(<JoinFamily initialCode="NM-AB3K9P" onJoin={join} />);
    expect(html).toContain("Mình là con");
    expect(html).toContain('value="NM-AB3K9P"');
    expect(html).toContain("Vào Nhà Mình");
    expect(html.match(/btn btn-primary/g)).toHaveLength(1);
    expect(html).not.toContain("Tôi là con");
  });

  it("ba/mẹ thứ hai: cùng ô nhập mã, câu chữ cùng quản lý", () => {
    const html = renderToStaticMarkup(<JoinFamily asParent onJoin={join} />);
    expect(html).toContain("Cùng quản lý Nhà Mình");
    expect(html).toContain("Mã mời cùng quản lý");
  });
});

describe("Thành viên Nhà Mình", () => {
  it("ba mẹ thấy ai đang ở trong nhà và mã mời ba/mẹ còn lại", () => {
    const { state } = family();
    const html = renderToStaticMarkup(<FamilyMembers meta={meta()} children={state.children} />);
    expect(html).toContain("An");
    expect(html).toContain("(bạn)");
    expect(html).toContain("là Lan trong nhà");
    expect(html).toContain("NM-PAR3NT");
    expect(html).toContain("Nhập mã cùng quản lý");
    expect(html).not.toContain("Rời Nhà Mình này"); // chủ nhà không rời
  });

  it("ba/mẹ được mời có nút rời nhà; con không thấy mã của ba mẹ", () => {
    const { state } = family();
    const co = renderToStaticMarkup(
      <FamilyMembers meta={meta({ role: "parent" })} children={state.children} onLeave={async () => {}} />,
    );
    expect(co).toContain("Rời Nhà Mình này");
    const kid = renderToStaticMarkup(
      <FamilyMembers meta={meta({ role: "child", parent_code: null })} children={state.children} />,
    );
    expect(kid).not.toContain("NM-PAR3NT");
  });
});

describe("Thẻ mời con", () => {
  it("chưa kết nối: hướng dẫn vào bằng Mình là con, không còn câu bản thử cùng trình duyệt", () => {
    const { state, child } = family();
    const html = renderToStaticMarkup(<ParentSide child={child} state={state} apply={noop} />);
    expect(html).toContain("Mình là con");
    expect(html).toContain(child.invite);
    expect(html).not.toContain("cùng trình duyệt");
    expect(html).not.toContain("Mở màn của con");
  });

  it("con đã vào bằng tài khoản riêng: thẻ mời đổi thành đang chờ con chọn riêng tư", () => {
    const { state, child } = family();
    const html = renderToStaticMarkup(<ParentSide child={child} state={state} apply={noop} linked />);
    expect(html).toContain("Lan đã vào Nhà Mình");
    const accepted = acceptInvite(state, child.id, "total");
    const after = renderToStaticMarkup(
      <ParentSide child={accepted.children[0]} state={accepted} apply={noop} linked />,
    );
    expect(after).toContain("đã vào Nhà Mình bằng tài khoản của con");
  });
});

describe("Gỡ khỏi nhà", () => {
  const remove = async () => null;
  const m = meta().members;

  it("người tạo nhà gỡ được con và ba/mẹ cùng quản lý, không gỡ chính mình", () => {
    expect(m.map((x) => canRemove("owner", x))).toEqual([false, true, true]);
  });

  it("ba/mẹ cùng quản lý chỉ gỡ được con; con không gỡ được ai", () => {
    const co = m.map((x) => (x.role === "parent" ? { ...x, is_me: true } : { ...x, is_me: false }));
    expect(co.map((x) => canRemove("parent", x))).toEqual([false, true, false]);
    expect(m.map((x) => canRemove("child", x))).toEqual([false, false, false]);
  });

  it("nút Gỡ khỏi nhà hiện cạnh từng thành viên gỡ được", () => {
    const { state } = family();
    const html = renderToStaticMarkup(<FamilyMembers meta={meta()} children={state.children} onRemove={remove} />);
    expect(html.match(/Gỡ khỏi nhà/g)).toHaveLength(2);
    const kid = renderToStaticMarkup(
      <FamilyMembers meta={meta({ role: "child", parent_code: null })} children={state.children} onRemove={remove} />,
    );
    expect(kid).not.toContain("Gỡ khỏi nhà");
  });
});
