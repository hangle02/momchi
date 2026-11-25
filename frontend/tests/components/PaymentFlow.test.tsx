import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it } from "vitest";
import { addRecords, emptyActivity, inlineProposalIds, mergeProposals, pendingProposals } from "../../src/lib/activity";
import { rememberedForRetry, routingChangeOf } from "../../src/lib/payments";
import type { Fund, Proposal, RouteResult, RoutingDecision, UserState } from "../../src/lib/types";
import ActionLogList from "../../src/components/home/ActionLogList";
import FundPicker from "../../src/components/funds/FundPicker";
import HomeProposals from "../../src/components/home/HomeProposals";
import { PaymentResult } from "../../src/components/home/TryPayment";

const anUong: Fund = {
  id: "an-uong",
  name: "Quỹ Ăn uống",
  emoji: "🍜",
  type: "spending",
  balance: 300_000,
  interest_on: false,
  categories: ["an_uong"],
  ai_locked: false,
};
const diChuyen: Fund = { ...anUong, id: "di-chuyen", name: "Quỹ Di chuyển", emoji: "🛵", categories: ["di_chuyen"] };

const state: UserState = {
  user_id: "u",
  today: "2026-11-02",
  funds: [anUong, diChuyen],
  wallet_balance: 15_000,
  rules: [{ type: "wallet_float", target: 100_000, top_up_from: "an-uong", instant_topup: true }],
  advances: [],
  autonomy: {
    paused: false,
    per_action: {},
    default_level: "ask_first",
    max_auto_amount: 300_000,
    snooze_days: 7,
  },
  overrides: [],
  plan_approved: true,
};

function decision(over: Partial<RoutingDecision> = {}): RoutingDecision {
  return {
    tx_id: "sim-1",
    category: "an_uong",
    sources: [["an-uong", 85_000]],
    fund_id: "an-uong",
    confidence: 1,
    needs_confirmation: false,
    note: "",
    timing: "topup_before",
    topup_before: 85_000,
    refill_after: 60_000,
    shortfall: 0,
    ...over,
  };
}

const tx = {
  id: "sim-1",
  date: "2026-11-02",
  amount: 85_000,
  direction: "out" as const,
  merchant: "Grab",
  raw_desc: "GrabFood - đơn đồ ăn",
  channel: "linked" as const,
  category: "an_uong",
  is_recurring: false,
  is_unexpected: false,
  fund_id: null,
};

const transfer: Proposal = {
  id: "p-sim-1-transfer",
  kind: "transfer",
  payload: { from_fund: "an-uong", to_fund: "vi", amount: 85_000, tx_id: "sim-1", merchant: "Grab" },
  reason: "GrabFood 85k là khoản Quỹ Ăn uống chịu. Ví đã trả trước, Momchi chuyển 85k nhé?",
  if_not: "Nếu không chuyển, ví còn 15k.",
  status: "pending",
};

const confirm: Proposal = {
  id: "p-sim-1-confirm",
  kind: "routing_confirm",
  payload: {
    tx_id: "sim-1",
    merchant: "Grab",
    raw_desc: "GrabMart - đơn tạp hóa",
    amount: 156_000,
    candidates: ["an-uong", "di-chuyen"],
    charged_fund: null,
    remember_match: "grabmart",
  },
  reason: "Đơn GrabMart 156k tính vào Quỹ nào nhỉ?",
  if_not: "",
  status: "pending",
};

function result(over: Partial<RouteResult>): RouteResult {
  return {
    status: "applied",
    decision: decision(),
    transaction: tx,
    action: null,
    proposals: [],
    rescue: null,
    message: "Xong rồi.",
    state,
    ...over,
  };
}

function render(r: RouteResult, onRetry?: () => void) {
  return renderToStaticMarkup(
    <StaticRouter location="/home">
      <PaymentResult user="u" state={state} result={r} onRetry={onRetry} />
    </StaticRouter>,
  );
}

describe("PaymentResult theo trạng thái", () => {
  it("applied: hiện Quỹ bị trừ, cách trừ, nạp trước / nạp lại và nhãn Đề xuất MoMo", () => {
    const html = render(result({}));
    expect(html).toContain("Quỹ Ăn uống");
    expect(html).toContain("Nạp tức thì trước khi trừ");
    expect(html).toContain("Đề xuất MoMo");
    expect(html).toContain("Nạp trước khi trừ");
    expect(html).toContain("Nạp lại sau khi trừ");
    expect(html).toContain("· còn");
  });

  it("pending: không có hộp nạp trước / nạp lại, không có Quỹ bị trừ; nói rõ chờ duyệt nạp lại", () => {
    const html = render(result({ status: "pending", proposals: [transfer] }));
    expect(html).not.toContain("Nạp trước khi trừ");
    expect(html).not.toContain("Nạp lại sau khi trừ");
    expect(html).not.toContain("Đề xuất MoMo");
    expect(html).not.toContain("Nạp tức thì trước khi trừ");
    expect(html).not.toContain("· còn"); // danh sách Quỹ bị trừ
    expect(html).toContain("Ví đã trả 85k, Momchi chờ bạn duyệt nạp lại 85k từ Quỹ Ăn uống.");
  });

  it("failed: chỉ thông báo, nói chưa có tiền nào được chuyển, link Cần tiền gấp", () => {
    const html = render(
      result({
        status: "failed",
        proposals: [],
        rescue: { amount: 85_000, reason: "GrabFood" } as RouteResult["rescue"],
        message: "Ví chưa đủ trả GrabFood 85k.",
      }),
    );
    expect(html).toContain("Ví chưa đủ trả GrabFood 85k.");
    expect(html).toContain("Chưa có tiền nào được chuyển");
    expect(html).toContain('href="/rescue?amount=85000');
    expect(html).not.toContain("Nạp trước khi trừ");
    expect(html).not.toContain("Nạp lại sau khi trừ");
    expect(html).not.toContain("Ví sau thanh toán");
  });

  it("failed + hỏi Quỹ: không nói 'Ví đã trả đơn này', báo chưa có tiền nào được chuyển", () => {
    const html = render(result({ status: "failed", proposals: [confirm] }), () => {});
    expect(html).toContain("Chưa có tiền nào được chuyển");
    expect(html).not.toContain("Ví đã trả đơn này");
  });
});

describe("FundPicker khi thanh toán thất bại", () => {
  const props = {
    user: "u",
    txId: "sim-1",
    label: "GrabMart",
    amount: 156_000,
    current: null,
    candidates: [anUong, diChuyen],
    matchKey: "grabmart",
    matchLabel: "GrabMart",
  };
  it("không có ô 'Lần sau … cũng vậy' (luôn nhớ), nói chưa chuyển tiền", () => {
    const html = renderToStaticMarkup(<FundPicker {...props} failed onRetry={() => {}} />);
    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain("Chưa có tiền nào được chuyển");
    expect(html).toContain("lần sau GrabMart tính vào Quỹ bạn chọn");
    expect(html).not.toContain("Ví đã trả");
  });
  it("câu sau khi chọn: nhớ rồi + bấm thử lại, không nói ví đã trả", () => {
    const msg = rememberedForRetry("GrabMart", anUong);
    expect(msg).toBe("Momchi nhớ rồi: lần sau GrabMart tính vào Quỹ Ăn uống. Bạn bấm thử lại nha.");
    expect(msg).not.toContain("Ví đã trả");
  });
  it("thanh toán thường (không failed) vẫn có ô nhớ", () => {
    expect(renderToStaticMarkup(<FundPicker {...props} />)).toContain('type="checkbox"');
  });
});

describe("Lời dặn transfer của thanh toán chờ duyệt / thất bại", () => {
  it("chỉ routing_confirm bị ẩn khỏi danh sách (đã hiện trong thẻ kết quả)", () => {
    const ids = inlineProposalIds([transfer, confirm]);
    expect(ids.has(confirm.id)).toBe(true);
    expect(ids.has(transfer.id)).toBe(false);
  });

  it("RouteResult pending: Lời dặn transfer vào danh sách Lời dặn và hiện câu chuyển tiền", () => {
    const res = result({ status: "pending", proposals: [transfer] });
    const act = addRecords(emptyActivity(), [res.action], res.proposals);
    const hidden = inlineProposalIds(res.proposals);
    const list = pendingProposals(
      mergeProposals([], act, new Set(["sim-1"])).filter((p) => !hidden.has(p.id)),
    );
    expect(list.map((p) => p.id)).toEqual([transfer.id]);
    const html = renderToStaticMarkup(
      <StaticRouter location="/home">
        <HomeProposals
          user="u"
          proposals={list}
          total={1}
          funds={state.funds}
          advances={[]}
          today={state.today}
          onDecided={() => {}}
        />
      </StaticRouter>,
    );
    expect(html).toContain("Chuyển 85k từ Quỹ Ăn uống về ví");
    expect(html).toContain("Duyệt");
  });
});

describe("Nhật ký: nút Đổi Quỹ cho payment_routing", () => {
  const action = {
    id: "a-1",
    at: "2026-11-02T08:00:00+07:00",
    action: "payment_routing",
    description: "Trừ 85k GrabFood vào Quỹ Ăn uống 🍜",
    reason: "",
    rule_type: null,
    undo_until: "2026-11-03T08:00:00+07:00",
    undone: false,
    payload: { tx_id: "sim-1", fund_id: "an-uong", amount: 85_000 },
  };
  it("lấy tx_id / Quỹ hiện tại / tên cửa hàng", () => {
    expect(routingChangeOf(action, [tx])).toEqual({
      txId: "sim-1",
      label: "GrabFood",
      matchKey: "GrabFood",
      amount: 85_000,
      current: "an-uong",
    });
    expect(routingChangeOf(action, [])!.label).toBe("GrabFood");
    expect(routingChangeOf({ ...action, undone: true })).toBeNull();
    expect(routingChangeOf({ ...action, action: "sweep_leftover" })).toBeNull();
  });
  it("chỉ mục payment_routing có nút", () => {
    const html = renderToStaticMarkup(
      <ActionLogList
        user="u"
        today="2026-11-02"
        funds={state.funds}
        actions={[action, { ...action, id: "a-2", action: "sweep_leftover", payload: {} }]}
        onUndone={() => {}}
      />,
    );
    expect(html.match(/Đổi Quỹ/g)).toHaveLength(1);
  });
});
