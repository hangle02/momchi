// Trang xem nhanh bộ component dùng chung (chỉ có ở môi trường dev: /ui).
import FundCard from "../components/funds/FundCard";
import MobileShell from "../components/layout/MobileShell";
import MomchiBubble from "../components/ui/MomchiBubble";
import Money from "../components/ui/Money";
import ProposalCard from "../components/rules/ProposalCard";
import RuleSentence from "../components/rules/RuleSentence";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import StatusBadge from "../components/ui/StatusBadge";
import type { Fund, InternalAdvance, Proposal, Rule } from "../lib/types";

// Không emoji: FundCard dùng FundMark theo id / loại Quỹ.
const f = (id: string, name: string, emoji: string, type: Fund["type"], balance: number): Fund => ({
  id,
  name,
  emoji,
  type,
  balance,
  interest_on: type === "buffer",
  categories: [],
  ai_locked: false,
});

const FUNDS: Fund[] = [
  f("an-uong", "Quỹ Ăn uống", "", "spending", 400_000),
  f("nha", "Quỹ Nhà & Hóa đơn", "", "bills", 1_200_000),
  // Dự phòng gộp Sinh lời: nhận tiền thừa cuối ngày, vượt mức thì hiện dòng "phần dư".
  { ...f("du-phong", "Quỹ Dự phòng", "", "buffer", 2_350_000), target: 2_000_000 },
  f("do-dung", "Quỹ Đồ dùng cá nhân", "", "spending", 130_000),
  f("da_lat", "Quỹ Đà Lạt", "", "goal", 900_000),
];
const ADV: InternalAdvance[] = [
  {
    id: "a1",
    from_fund: "nha",
    amount: 800_000,
    repaid: 300_000,
    repay_by: "2026-12-19",
    reason: "sửa điện thoại",
  },
];
const TODAY = "2026-10-12";
const RULES: Rule[] = [
  {
    type: "on_income_split",
    min_income: 500_000,
    allocations: { "an-uong": 0.6, nha: 0.2, da_lat: 0.2 },
  },
  { type: "daily_allowance", from_fund: "an-uong", amount: 150_000 },
  { type: "sweep_leftover", to_fund: "du-phong", period: "daily", keep_in_wallet: 200_000 },
  {
    type: "bill_reserve",
    fund_id: "nha",
    name: "tiền trọ",
    amount: 2_000_000,
    day_of_month: 5,
    remind_days_before: 3,
  },
  { type: "goal_contribution", fund_id: "da_lat", amount: 200_000, period: "weekly" },
  {
    type: "restock_reserve",
    fund_id: "do-dung",
    name: "Đồ dùng ở Watsons",
    expected_amount: 513_000,
    next_date: "2026-11-07",
    interval_days: 31,
    remind_days_before: 5,
  },
  { type: "wallet_float", target: 200_000, top_up_from: "an-uong", instant_topup: true },
  { type: "repay_first" },
];
const PROPOSAL: Proposal = {
  id: "p1",
  kind: "transfer",
  payload: { title: "Chuyển 300k phần dư Quỹ Dự phòng sang Quỹ Nhà & Hóa đơn" },
  reason: "Tiền trọ 2tr đến hạn ngày 5, Quỹ Nhà mới có 1,7tr.",
  if_not: "Nếu không chuyển, Quỹ Nhà sẽ thiếu 300k vào ngày 5.",
  status: "pending",
};

export default function UiGallery() {
  const log = (field: string) => console.info("edit", field);
  return (
    <MobileShell title="Bộ component">
      {/* Hai cột trên desktop: thẻ Quỹ bên trái, quy tắc + Lời dặn + trạng thái bên phải. */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="card flex flex-wrap items-center gap-2">
            <StatusBadge status="ok" />
            <StatusBadge status="watch" />
            <StatusBadge status="tight" />
            <Money amount={280_000} className="font-semibold" />
            <Money amount={-45_000} format="short" signed />
          </div>
          <FundCard fund={FUNDS[0]} coverage={1.4} rule={RULES[1]} funds={FUNDS} />
          <FundCard fund={FUNDS[1]} coverage={0.8} rule={RULES[3]} advances={ADV} funds={FUNDS} />
          <FundCard fund={FUNDS[3]} coverage={0.3} rule={RULES[5]} funds={FUNDS} today={TODAY} />
          <FundCard fund={FUNDS[2]} rule={RULES[2]} funds={FUNDS} onClick={() => undefined} />
        </div>
        <div className="flex flex-col gap-4">
          <section className="card flex flex-col gap-2">
            <h2 className="card-title">Quy tắc</h2>
            {RULES.map((r) => (
              <RuleSentence key={r.type} rule={r} funds={FUNDS} advances={ADV} today={TODAY} onEdit={log} />
            ))}
          </section>
          <ProposalCard proposal={PROPOSAL} />
          <ProposalCard
            proposal={{
              ...PROPOSAL,
              id: "p2",
              kind: "add_rule",
              payload: { rule: RULES[4] },
              status: "approved",
            }}
            funds={FUNDS}
          />
          <MomchiBubble>3 tháng qua bạn có 2 khoản ngoài dự kiến, tổng 4,2tr.</MomchiBubble>
          <EmptyState
            icon="inbox"
            title="Chưa có việc nào cần duyệt"
            message="Momchi sẽ báo khi có việc cần bạn duyệt nha."
          />
          <ErrorState onRetry={() => undefined} />
          <SkeletonCards count={2} />
        </div>
      </div>
    </MobileShell>
  );
}
