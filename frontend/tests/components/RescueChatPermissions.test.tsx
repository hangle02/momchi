import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionsView } from "../../src/pages/Actions";
import { ChatView } from "../../src/pages/Chat";
import { FloatNoProposal, PermissionsView } from "../../src/pages/Permissions";
import { DoneCard, PlanView } from "../../src/pages/Rescue";
import type { PlanViewProps } from "../../src/pages/Rescue";
import { initialValues } from "../../src/lib/rescue";
import type {
  Fund,
  Proposal,
  RescueConfirmResult,
  RescuePlan,
  UserState,
} from "../../src/lib/types";
import { setUserState } from "../../src/lib/userState";
import CopyMessage from "../../src/components/ui/CopyMessage";
import PauseButton, { PauseNotice } from "../../src/components/layout/PauseButton";
import ProposalList from "../../src/components/rules/ProposalList";

const fund = (id: string, name: string, type: Fund["type"], balance: number, locked = false): Fund => ({
  id,
  name,
  emoji: "💰",
  type,
  balance,
  interest_on: false,
  categories: [],
  ai_locked: locked,
});

const state: UserState = {
  user_id: "sinhvien:t",
  today: "2026-10-28",
  funds: [
    fund("nha", "Quỹ Nhà & Hóa đơn", "bills", 495_000),
    fund("chi-tieu", "Quỹ Chi tiêu", "spending", 440_000),
    fund("du-phong", "Quỹ Dự phòng", "buffer", 55_000),
    fund("hoc-phi", "Quỹ Học phí", "goal", 900_000, true),
  ],
  wallet_balance: 100_000,
  rules: [],
  advances: [
    { id: "adv-1", from_fund: "nha", amount: 103_000, repaid: 0, repay_by: "2026-11-03", reason: "" },
  ],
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

const prop = (over: Partial<Proposal>): Proposal => ({
  id: "p1",
  kind: "transfer",
  payload: {},
  reason: "Vì Quỹ Nhà còn thiếu 300k vào ngày 5.",
  if_not: "Nếu không chuyển, Quỹ Nhà thiếu 300k.",
  status: "pending",
  ...over,
});

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(<StaticRouter location="/">{el}</StaticRouter>);

function list(proposals: Proposal[]) {
  return html(
    <ProposalList user="sinhvien" state={state} proposals={proposals} onDecided={() => undefined} />,
  );
}

describe("ProposalList", () => {
  it("hiện 3 phần + Duyệt / Sửa / Bỏ qua cho Lời dặn đang chờ", () => {
    const out = list([
      prop({ payload: { from_fund: "chi-tieu", to_fund: "nha", amount: 300_000 } }),
    ]);
    expect(out).toContain("Chuyển 300k từ Quỹ Chi tiêu sang Quỹ Nhà &amp; Hóa đơn");
    expect(out).toContain("Vì Quỹ Nhà còn thiếu 300k vào ngày 5.");
    expect(out).toContain("Nếu không chuyển, Quỹ Nhà thiếu 300k.");
    for (const label of ["Duyệt", "Sửa", "Bỏ qua"]) expect(out).toContain(`>${label}</button>`);
  });

  it("Lời dặn đã xử lý thì không còn nút, hiện trạng thái", () => {
    const out = list([prop({ status: "approved" }), prop({ id: "p2", status: "rejected" })]);
    expect(out).toContain("Đã duyệt");
    expect(out).toContain("Đã bỏ qua");
    expect(out).not.toContain(">Duyệt</button>");
  });

  it("Lời dặn lớp 2 có tin soạn sẵn thì hiện tin và nút Sao chép", () => {
    const out = list([
      prop({
        kind: "rescue",
        payload: {
          source: {
            kind: "group_fund",
            label: "Quỹ nhóm tạm nhờ gia đình",
            message: "Cả nhà ơi, con cần 232k sửa điện thoại.",
          },
        },
      }),
    ]);
    expect(out).toContain("Quỹ nhóm tạm nhờ gia đình");
    expect(out).toContain("Cả nhà ơi, con cần 232k sửa điện thoại.");
    expect(out).toContain("Sao chép");
    expect(out).toContain("Duyệt thì Momchi tạo Quỹ nhóm tạm ở trang Quỹ");
  });

  it("routing_confirm nêu khoản chi và Quỹ gợi ý", () => {
    const out = list([
      prop({
        kind: "routing_confirm",
        payload: {
          tx_id: "t1",
          raw_desc: "GrabMart - đơn hàng",
          amount: 156_000,
          candidates: ["chi-tieu"],
        },
      }),
    ]);
    expect(out).toContain("GrabMart 156k: tính vào Quỹ Chi tiêu?");
  });

  it("raise_autonomy: Momchi hỏi nâng mức, nói rõ việc nào", () => {
    const out = list([
      prop({ kind: "raise_autonomy", payload: { action: "wallet_float", to_level: "auto_notify" } }),
    ]);
    expect(out).toContain("Cho Momchi tự nạp lại tiền sẵn trong ví, báo sau");
  });
});

describe("CopyMessage", () => {
  it("hiện tin trong ô chỉ đọc kèm nút Sao chép, nói rõ bạn tự gửi", () => {
    const out = renderToStaticMarkup(<CopyMessage text="Hi Linh, bạn chuyển lại 95k nha." />);
    expect(out).toContain("Hi Linh, bạn chuyển lại 95k nha.");
    expect(out).toContain("readonly");
    expect(out).toContain("Sao chép");
    expect(out).toContain("bạn tự gửi");
  });
});

describe("PauseButton / PauseNotice (header)", () => {
  const store: Record<string, string> = { "momchi:user": "sinhvien" };
  beforeEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    };
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it("đang chạy: nút Tạm dừng Momchi, không có dòng báo", () => {
    setUserState("sinhvien", state);
    expect(renderToStaticMarkup(<PauseButton />)).toContain("Tạm dừng Momchi");
    expect(renderToStaticMarkup(<PauseNotice />)).toBe("");
  });

  it("đang tạm dừng: nút Bật lại Momchi + dòng 'chỉ là gợi ý'", () => {
    setUserState("sinhvien", { ...state, autonomy: { ...state.autonomy, paused: true } });
    const btn = renderToStaticMarkup(<PauseButton />);
    expect(btn).toContain("Bật lại Momchi");
    expect(btn).not.toContain("aria-pressed");
    expect(renderToStaticMarkup(<PauseNotice />)).toContain("mọi việc chỉ là gợi ý");
  });
});

// ---------- Cần tiền gấp ----------

const plan: RescuePlan = {
  id: "rescue-1",
  need: 1_500_000,
  reason: "Điện thoại vỡ màn hình",
  is_need: true,
  layer: 2,
  sources: [
    {
      kind: "fund",
      label: "Quỹ Dự phòng",
      amount: 55_000,
      available_on: "2026-10-28",
      certainty: 1,
      fund_id: "du-phong",
      max_amount: 55_000,
    },
    {
      kind: "fund",
      label: "Quỹ Nhà & Hóa đơn (ứng tạm)",
      amount: 103_000,
      available_on: "2026-10-28",
      certainty: 1,
      fund_id: "nha",
      max_amount: 300_000,
    },
    {
      kind: "fund",
      label: "Quỹ Học phí",
      amount: 0,
      available_on: "2026-10-28",
      certainty: 1,
      fund_id: "hoc-phi",
    },
    {
      kind: "group_fund",
      label: "Quỹ nhóm tạm nhờ gia đình hỗ trợ",
      amount: 232_000,
      available_on: "2026-10-30",
      certainty: 0.6,
      fund_id: null,
      message: "Cả nhà ơi, con cần giúp 232k.",
    },
    {
      kind: "credit",
      label: "Trả sau",
      amount: 500_000,
      available_on: "2026-10-28",
      certainty: 1,
      fund_id: null,
    },
  ],
  advances: [
    { id: "adv-1", from_fund: "nha", amount: 103_000, repaid: 0, repay_by: "2026-11-03", reason: "" },
  ],
  shortfall: 808_000,
  checkpoint: "2026-10-31",
  summary: "Tiếc quá! Các Quỹ gom được 692k, còn thiếu 808k. Mình cùng xoay nhé.",
  gap: 1_468_000,
  pay_now: false,
  question: "Máy còn bảo hành không?",
  risks: ["Quỹ Chi tiêu có thể âm ngày 31/10."],
};

function planHtml(over: Partial<PlanViewProps> = {}, p: RescuePlan = plan) {
  return html(
    <PlanView
      plan={p}
      state={state}
      values={initialValues(p)}
      onValues={() => undefined}
      busy={false}
      message=""
      stale={false}
      onConfirm={() => undefined}
      onRegenerate={() => undefined}
      onBack={() => undefined}
      {...over}
    />,
  );
}

describe("PlanView (Cần tiền gấp)", () => {
  it("mặc định chỉ 1 câu kết luận + nút Gom về Ví MoMo, chi tiết đóng", () => {
    const out = planHtml();
    expect(out).toContain("Tiếc quá! Các Quỹ gom được 692k");
    expect(out).toContain("Gom về Ví MoMo");
    expect(out).toContain('aria-expanded="false"');
    expect(out).not.toContain("Lịch hoàn trả");
    expect(out).not.toContain('type="range"');
    // câu hỏi lại để giảm số tiền cần chi
    expect(out).toContain("Máy còn bảo hành không?");
  });

  it("layer 2 chưa đủ trả ngay: nói rõ Momchi chưa rút tiền", () => {
    expect(planHtml()).toContain("chưa rút tiền nào");
  });

  it("mở chi tiết: thanh kéo từng nguồn, lịch hoàn trả, D-3, rủi ro", () => {
    const out = planHtml({ defaultOpen: true });
    expect(out.match(/type="range"/g)).toHaveLength(3);
    expect(out).toContain('max="55000"'); // Quỹ Dự phòng
    expect(out).toContain('max="300000"'); // max_amount của backend cho Quỹ Nhà
    expect(out).toContain("Lịch hoàn trả");
    expect(out).toContain("hạn 3/11");
    expect(out).toContain("còn 6 ngày");
    expect(out).toContain("Điểm kiểm tra D-3");
    expect(out).toContain("31/10");
    expect(out).toContain("Quỹ Chi tiêu có thể âm ngày 31/10.");
  });

  it("Quỹ khóa với Momchi: thanh kéo bị vô hiệu + nhãn khóa", () => {
    const out = planHtml({ defaultOpen: true });
    expect(out).toContain("Quỹ này đang khóa với Momchi");
    expect(out).toMatch(/id="src-hoc-phi"[^>]*disabled/);
  });

  it("khoản 'muốn': Quỹ Dự phòng không kéo được", () => {
    const out = planHtml({ defaultOpen: true }, { ...plan, is_need: false });
    expect(out).toMatch(/id="src-du-phong"[^>]*disabled/);
    expect(out).toContain("Khoản “muốn” không dùng Quỹ này.");
  });

  it("lớp 2: tin soạn sẵn + Sao chép; vay / trả sau ghi rõ là phương án cuối", () => {
    const out = planHtml();
    expect(out).toContain("Cách gom thêm (bạn tự quyết)");
    expect(out).toContain("Cả nhà ơi, con cần giúp 232k.");
    expect(out).toContain("Sao chép");
    expect(out).toContain("Phương án cuối, có chi phí");
    expect(out).toContain("Momchi không chủ động mời");
  });

  it("lớp 1 đủ tiền: không có phần lớp 2", () => {
    const l1: RescuePlan = {
      ...plan,
      layer: 1,
      pay_now: true,
      shortfall: 0,
      question: "",
      need: 158_000,
      gap: 158_000,
      sources: plan.sources.filter((s) => s.kind === "fund"),
    };
    const out = planHtml({}, l1);
    expect(out).not.toContain("Cách gom thêm");
    expect(out).toContain("giữ riêng cho khoản này");
  });

  it("lỗi 409 của backend: hiện lý do + nút Lập lại phương án", () => {
    const out = planHtml({ message: "Phương án này đã được thực hiện rồi nha.", stale: true });
    expect(out).toContain("Phương án này đã được thực hiện rồi nha.");
    expect(out).toContain("Lập lại phương án");
  });
});

function result(over: Partial<RescueConfirmResult> = {}): RescueConfirmResult {
  return {
    state,
    plan: { ...plan, layer: 1, pay_now: true, shortfall: 0 },
    action: null,
    proposals: [],
    transaction: null,
    message: "",
    ...over,
  };
}

describe("PlanView: thanh kéo thấp hơn khoản cần chi", () => {
  const l1: RescuePlan = {
    ...plan,
    layer: 1,
    pay_now: true,
    shortfall: 0,
    question: "",
    need: 150_000,
    gap: 150_000,
    sources: plan.sources.filter((s) => s.kind === "fund"),
  };
  const full = { "nha": 100_000, "du-phong": 50_000, "hoc-phi": 0 };

  it("đủ trả ngay: không cảnh báo, nút bật", () => {
    const out = planHtml({ values: full }, l1);
    expect(out).not.toContain("Kéo thêm");
    expect(out).toMatch(/<button type="button" class="[^"]*">Gom về Ví MoMo/);
  });

  it("kéo thiếu: cảnh báo 'Kéo thêm X để đủ trả ngay' và vô hiệu nút", () => {
    const out = planHtml({ values: { ...full, nha: 40_000 } }, l1);
    expect(out).toContain("Kéo thêm");
    expect(out).toContain("60k");
    expect(out).toContain("để đủ trả ngay");
    expect(out).toMatch(/<button type="button" disabled=""[^>]*>Gom về Ví MoMo/);
    expect(out).toContain("chưa rút tiền nào");
  });

  it("kéo thiếu mà có nguồn lớp 2: nút đổi thành 'Lưu để duyệt sau'", () => {
    const withL2 = { ...l1, sources: plan.sources };
    const out = planHtml({ values: { ...full, nha: 40_000 } }, withL2);
    expect(out).toContain("Lưu để duyệt sau");
    expect(out).not.toContain("Gom về Ví MoMo");
    expect(out).not.toMatch(/<button type="button" disabled/);
  });

  it("có thanh toán gốc: nút Gom & trả cửa hàng, câu giải thích nói trả luôn", () => {
    const out = planHtml(
      { values: full },
      { ...l1, payment: { tx_id: "t1", merchant: "Phúc Long" } },
    );
    expect(out).toContain("Gom &amp; trả Phúc Long");
    expect(out).toContain("trả Phúc Long luôn");
    expect(out).not.toContain("Gom về Ví MoMo");
  });

  it("mở chi tiết: mỗi nguồn có một câu vì sao", () => {
    const out = planHtml({ values: full, defaultOpen: true }, l1);
    expect(out).toContain("Ứng tạm, Momchi hoàn trước 3/11, kịp hạn hóa đơn.");
  });

  it("điểm kiểm tra D-3 nói rõ hạn hóa đơn = ngày kiểm tra + 3", () => {
    const out = planHtml({ defaultOpen: true });
    expect(out).toContain("kiểm tra lại, 3 ngày trước hạn hóa đơn của Quỹ bị ứng (3/11)");
    expect(out).not.toContain("3 ngày trước hạn hoàn");
  });

  it("thanh kéo hiển thị không vượt quá Tối đa", () => {
    const out = planHtml({ defaultOpen: true, values: { ...full, "du-phong": 900_000 } }, l1);
    expect(out).toMatch(/id="src-du-phong"[^>]*max="55000"[^>]*value="55000"/);
  });
});

describe("Permissions: ví đệm khi chat không tạo được Lời dặn", () => {
  it("giọng Momchi + nút sang /chat, không có câu 'chưa hiểu'", () => {
    const out = html(<FloatNoProposal amount={300_000} />);
    expect(out).toContain('href="/chat"');
    expect(out).toContain("Momchi chưa soạn sẵn được việc đổi mức tiền sẵn trong ví thành 300k");
    expect(out).not.toContain("chưa hiểu");
  });
});

describe("DoneCard (Peak-End)", () => {
  it("đã thanh toán: thẻ ấm áp dùng message của backend, lịch hoàn trả, nút về ngày demo", () => {
    const out = html(
      <DoneCard
        user="sinhvien"
        state={state}
        onAgain={() => undefined}
        result={result({
          message: "Xong rồi! Quỹ Nhà & Hóa đơn sẽ được hoàn 103k trước ngày 3/11.",
          transaction: {
            id: "t",
            date: "2026-10-28",
            amount: 1_500_000,
            direction: "out",
            merchant: "Cần tiền gấp",
            raw_desc: "",
            channel: "transfer",
            category: null,
            is_recurring: false,
            is_unexpected: false,
            fund_id: null,
          },
          action: {
            id: "a",
            at: "2026-10-28T10:00:00+07:00",
            action: "rescue_advance",
            description: "",
            reason: "",
            rule_type: null,
            undo_until: null,
            undone: false,
            payload: {},
          },
        })}
      />,
    );
    expect(out).toContain("Xong rồi!");
    expect(out).toContain("Quỹ Nhà &amp; Hóa đơn sẽ được hoàn 103k trước ngày 3/11.");
    expect(out).toContain("Lịch hoàn trả");
    expect(out).toContain("Về ngày demo 2/11"); // state.today là 28/10
  });

  it("chưa rút tiền (lớp 2): không ăn mừng, báo Quỹ giữ nguyên + link Lời dặn", () => {
    const out = html(
      <DoneCard
        user="sinhvien"
        state={state}
        onAgain={() => undefined}
        result={result({
          message: "Momchi chưa rút tiền khỏi Quỹ vì còn thiếu 1003k.",
          proposals: [prop({ id: "x1", kind: "rescue" }), prop({ id: "x2", kind: "rescue" })],
        })}
      />,
    );
    expect(out).not.toContain("Xong rồi!");
    expect(out).toContain("Các Quỹ vẫn giữ nguyên");
    expect(out).toContain("Momchi chưa rút tiền khỏi Quỹ vì còn thiếu 1003k.");
    expect(out).toContain('href="/actions"');
    expect(out).toContain("Xem việc cần duyệt (2)");
  });
});

// ---------- Hỏi Momchi / Lời dặn / Quyền ----------

describe("Chat", () => {
  it("chưa duyệt kế hoạch: vẫn chat được, nói trước là chưa soạn được Lời dặn", () => {
    const noPlan = { ...state, plan_approved: false, funds: [], rules: [] };
    const out = html(<ChatView user="sinhvien" state={noPlan} initial={[]} />);
    expect(out).toContain("Bạn chưa duyệt kế hoạch Quỹ nên Momchi chưa soạn được việc cần bạn duyệt");
    expect(out).toContain('href="/plan"');
    expect(out).toContain("Lập kế hoạch Quỹ");
    expect(out).toContain("<textarea");
    const withPlan = html(<ChatView user="sinhvien" state={state} initial={[]} />);
    expect(withPlan).not.toContain("Lập kế hoạch Quỹ");
  });

  it("gợi ý câu mẫu, bong bóng hai bên, Lời dặn ngay trong chat", () => {
    const out = html(
      <ChatView
        user="sinhvien"
        state={state}
        initial={[
          { role: "user", text: "Tháng sau mình đi Đà Lạt 3 triệu", proposals: [] },
          {
            role: "assistant",
            text: "Momchi soạn Quỹ Đà Lạt rồi nè.",
            proposals: [
              prop({
                id: "pc",
                kind: "create_fund",
                payload: { fund: { name: "Quỹ Đà Lạt", emoji: "🎯", target: 3_000_000 } },
              }),
            ],
          },
        ]}
      />,
    );
    expect(out).toContain('role="log"');
    expect(out).toContain('aria-live="polite"');
    expect(out).toContain('aria-relevant="additions"');
    for (const s of [
      "Tháng sau mình đi Đà Lạt 3 triệu",
      "Sao quỹ ăn uống hết nhanh vậy?",
      "Cơm trưa 55k",
    ]) {
      expect(out).toContain(s);
    }
    expect(out).toContain("Momchi soạn Quỹ Đà Lạt rồi nè.");
    expect(out).toContain("Tạo Quỹ Đà Lạt 3tr");
    expect(out).toContain(">Duyệt</button>");
    expect(out).toContain("justify-end"); // tin của người dùng nằm bên phải
    expect(out).toContain('maxLength="500"');
  });
});

describe("Actions", () => {
  it("tab Đang chờ / Đã xử lý có số lượng, danh sách Lời dặn đang chờ", () => {
    const out = html(
      <ActionsView
        user="sinhvien"
        state={state}
        reload={() => undefined}
        initial={[
          prop({ id: "a", payload: { from_fund: "chi-tieu", to_fund: "nha", amount: 300_000 } }),
          prop({ id: "b", status: "approved" }),
          prop({ id: "c", status: "rejected" }),
        ]}
      />,
    );
    expect(out).toContain("Đang chờ (1)");
    expect(out).toContain("Đã xử lý (2)");
    expect(out).toContain("Chuyển 300k từ Quỹ Chi tiêu sang Quỹ Nhà &amp; Hóa đơn");
  });

  it("không có Lời dặn đang chờ: câu ấm áp", () => {
    const out = html(
      <ActionsView user="sinhvien" state={state} reload={() => undefined} initial={[]} />,
    );
    expect(out).toContain("Không có việc nào cần bạn duyệt");
  });
});

describe("Permissions", () => {
  const view = (s: UserState = state, proposals: Proposal[] = []) =>
    html(
      <PermissionsView
        user="sinhvien"
        state={s}
        reload={() => undefined}
        data={{ proposals, actions: [] }}
      />,
    );

  it("màn đầu: 3 mức có sẵn + công tắc trừ đúng Quỹ + nút lưu; chi tiết thu gọn", () => {
    const out = view();
    for (const t of ["Momchi được làm gì", "Chỉ gợi ý", "Hỏi trước khi làm", "Tự làm việc nhỏ, báo sau"]) {
      expect(out).toContain(t);
    }
    expect(out.match(/type="radio"/g)!.length).toBe(3);
    // Mức đang chọn = default_level.
    expect(out).toMatch(/checked="" value="ask_first"/);
    expect(out).toContain("Tự trừ đúng Quỹ khi thanh toán");
    expect(out).toMatch(/role="switch" aria-checked="false"/);
    expect(out).toContain("Đang tắt: Momchi sẽ hỏi bạn trước mỗi lần trừ Quỹ.");
    expect(out).toContain("Chưa có gì thay đổi");
    // Tùy chỉnh từng việc: đóng sẵn, không có rãnh 3 mức nào.
    expect(out).toMatch(/aria-expanded="false"[^>]*>Tùy chỉnh từng việc/);
    expect(out).not.toContain('role="radiogroup"');
    expect(out).not.toContain("Hạn mức mỗi lần tự động");
    expect(out).not.toContain("Bạn đang đặt riêng");
    // Không bao giờ tự làm: 1 câu + Xem chi tiết, danh sách đóng.
    expect(out).toContain("Momchi không bao giờ tự chi tiền ra ngoài, tạo hay đóng Quỹ");
    expect(out).toMatch(/aria-expanded="false"[^>]*>Xem chi tiết/);
    expect(out).not.toContain("Ứng từ Quỹ Nhà &amp; Hóa đơn");
  });

  it("công tắc bật khi trừ đúng Quỹ đang tự làm; đặt riêng việc khác thì báo 1 dòng", () => {
    const out = view({
      ...state,
      autonomy: {
        ...state.autonomy,
        per_action: {
          payment_routing: "auto_notify",
          wallet_float: "auto_notify",
          sweep_leftover: "suggest_only",
          bill_reserve: "auto_notify",
        },
      },
    });
    expect(out).toMatch(/role="switch" aria-checked="true"/);
    expect(out).not.toContain("Đang tắt:");
    expect(out).toContain("Bạn đang đặt riêng 2 việc.");
    // Một chạm về bản mặc định của mức đang chọn.
    expect(out).toContain("Về mặc định");
  });

  it("thẻ Tự làm việc nhỏ nêu đúng hạn mức đang đặt; công tắc tắt thì liên kết câu giải thích", () => {
    const out = view({ ...state, autonomy: { ...state.autonomy, max_auto_amount: 500_000 } });
    expect(out).toContain("tối đa 500k/lần");
    expect(out).not.toContain("tối đa 300k/lần");
    expect(out).toMatch(/role="switch"[^>]*aria-describedby="[^"]+"/);
    // Phần thu gọn: không trỏ aria-controls tới phần tử chưa có.
    expect(out).not.toContain("aria-controls");
  });

  it("mở Tùy chỉnh từng việc: đủ 9 loại việc, 3 mức, hạn mức, số ngày", () => {
    const out = html(
      <PermissionsView
        user="sinhvien"
        state={state}
        reload={() => undefined}
        data={{ proposals: [], actions: [] }}
        initialTuningOpen
        initialNeverOpen
      />,
    );
    expect(out).toMatch(/aria-expanded="true"[^>]*>Tùy chỉnh từng việc/);
    for (const label of [
      "Trừ đúng Quỹ khi thanh toán",
      "Nạp lại tiền sẵn trong ví",
      "Nạp tiền tiêu hôm nay",
      "Cất tiền thừa",
      "Chia tiền khi có tiền về",
      "Góp Quỹ Mục tiêu",
      "Giữ đủ tiền hóa đơn",
      "Để dành đồ dùng cá nhân",
      "Trả lại Quỹ đã mượn",
    ]) {
      expect(out).toContain(label);
    }
    expect(out.match(/role="radiogroup"/g)!.length).toBeGreaterThanOrEqual(9);
    for (const lv of ["Hỏi trước", "Tự làm, báo sau"]) expect(out).toContain(lv);
    expect(out).toContain("Hạn mức mỗi lần tự động");
    expect(out).toContain("300k");
    expect(out).toContain("Bỏ qua thì không hỏi lại trong");
    expect(out).toContain("Ứng từ Quỹ Nhà &amp; Hóa đơn");
    // Vẫn chung một nút Lưu.
    expect(out.match(/Chưa có gì thay đổi/g)!.length).toBe(1);
  });

  it("Quỹ khóa hiện đúng trạng thái; ví đệm hiện mức hiện tại", () => {
    const out = view({
      ...state,
      rules: [{ type: "wallet_float", target: 200_000, top_up_from: "chi-tieu", instant_topup: true }],
    });
    expect(out).toContain("Khóa với Momchi (mức 1)");
    expect(out).toContain("Đang khóa");
    expect(out).toContain("Momchi đang giữ sẵn");
    expect(out).toContain("Đổi thành 150k");
    expect(out).not.toContain("Đổi thành 200k");
    expect(out).toContain("bạn duyệt mới đổi");
  });

  it("Lời dặn nâng mức đang chờ hiện ở đây, Momchi chỉ hỏi", () => {
    const out = view(state, [
      prop({
        id: "r",
        kind: "raise_autonomy",
        payload: { action: "payment_routing", to_level: "auto_notify" },
        reason: "Bạn đã duyệt việc trừ đúng Quỹ 10 lần rồi.",
      }),
    ]);
    expect(out).toContain("Momchi hỏi bạn");
    expect(out).toContain("không tự nâng mức");
    expect(out).toContain("Bạn đã duyệt việc trừ đúng Quỹ 10 lần rồi.");
  });

  it("đang tạm dừng: báo rõ", () => {
    const out = view({ ...state, autonomy: { ...state.autonomy, paused: true } });
    expect(out).toContain("Momchi đang tạm dừng");
  });
});
