import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HoldCards, { HoldCard } from "../../src/components/home/HoldCard";
import ProposalCard from "../../src/components/rules/ProposalCard";
import type { Proposal, WalletHold } from "../../src/lib/types";

const hold: WalletHold = {
  id: "h1",
  plan_id: "rescue-1",
  reason: "Hàn răng",
  amount: 1_500_000,
  used: 0,
  released: 0,
  created: "2026-11-02",
  sources: [{ fund_id: "nha", amount: 1_500_000, returned: 0 }],
  status: "active",
};

const EMOJI = /\p{Extended_Pictographic}/u;

describe("HoldCard", () => {
  const html = renderToStaticMarkup(<HoldCard user="vanphong" hold={hold} onSettled={() => {}} />);

  it("tiêu đề, cách trả và hai lối chốt", () => {
    expect(html).toContain("Đang giữ 1,5tr cho Hàn răng");
    expect(html).toContain("Tiền đã gom");
    expect(html).toContain("Hết ít hơn?");
    expect(html).toContain("Không dùng nữa");
    expect(html).not.toContain("Đã trả");
  });
  it("không có nút chính và không emoji", () => {
    expect(html).not.toContain("btn-primary");
    expect(EMOJI.test(html)).toBe(false);
  });
  it("form chỉ hiện khi bấm Hết ít hơn", () => {
    expect(html).not.toContain("Thực tế hết bao nhiêu");
  });
  it("đã trả một phần thì nói rõ, số giữ là phần còn lại", () => {
    const out = renderToStaticMarkup(
      <HoldCard user="vanphong" hold={{ ...hold, used: 500_000 }} onSettled={() => {}} />,
    );
    expect(out).toContain("Đang giữ 1tr cho Hàn răng");
    expect(out).toContain("Đã trả 500k từ khoản này.");
  });
});

describe("HoldCards", () => {
  it("không có khoản giữ thì không hiện gì", () => {
    expect(renderToStaticMarkup(<HoldCards user="u" state={{ holds: [] }} />)).toBe("");
    expect(renderToStaticMarkup(<HoldCards user="u" state={{}} />)).toBe("");
  });
  it("bỏ qua khoản đã đóng", () => {
    const out = renderToStaticMarkup(
      <HoldCards user="u" state={{ holds: [{ ...hold, status: "closed" }] }} />,
    );
    expect(out).toBe("");
  });
  it("mỗi khoản đang giữ một thẻ, kèm vùng báo kết quả", () => {
    const out = renderToStaticMarkup(<HoldCards user="u" state={{ holds: [hold] }} />);
    expect(out).toContain("Đang giữ 1,5tr cho Hàn răng");
    expect(out).toContain('role="status"');
  });
});

describe("ProposalCard release_hold", () => {
  const p: Proposal = {
    id: "p-release-h1",
    kind: "release_hold",
    payload: { hold_id: "h1", spent: 300_000, amount: 1_200_000, kept: 300_000, key: "release_hold:h1" },
    reason: "Vì hàn răng chỉ hết 300k, Momchi trả phần thừa 1,2tr về lại.",
    if_not: "Nếu không, 1,2tr vẫn nằm trong ví.",
    status: "pending",
  };
  it("nhãn loại và lý do", () => {
    const out = renderToStaticMarkup(<ProposalCard proposal={p} />);
    expect(out).toContain("Trả phần thừa về Quỹ");
    expect(out).toContain("hàn răng chỉ hết 300k");
  });
});
