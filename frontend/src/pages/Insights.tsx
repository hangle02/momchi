// Màn "Momchi hiểu bạn" (design.md §7A bước 2; spec §6 Onboarding).
// Câu hỏi của màn: "Momchi đã hiểu đúng cách mình kiếm và tiêu tiền chưa?"
// Desktop (≥1024): hai cột bằng nhau, 2 × 552 + 16 = 1120. Trái: nhận xét của Momchi + chi theo
// danh mục + nhịp chi; phải: thu nhập, khoản cố định, khoản ngoài dự kiến (hai cột cân chiều cao).
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import FundMark from "../components/funds/FundMark";
import Icon from "../components/ui/icons";
import MomchiMark from "../components/ui/MomchiMark";
import Money from "../components/ui/Money";
import {
  CappedList,
  DataRow,
  EmptyLine,
  PrimaryButton,
  Section,
  BackToPlan,
  StepHeader,
  StickyAction,
} from "../components/onboarding/Onboarding";
import { EmptyState, ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { categoryLabel } from "../lib/categories";
import { isRealUser } from "../lib/auth";
import { friendlyError } from "../lib/errors";
import { formatShortDate, getCurrentUser } from "../lib/format";
import {
  averageIncome,
  avgSpendingByCategory,
  insightViews,
  isEmptyAnalysis,
  restockText,
  rhythmText,
} from "../lib/insights";
import type { InsightView } from "../lib/insights";
import type { Analysis } from "../lib/types";
import { useAsync } from "../lib/useAsync";

function Observations({ views }: { views: InsightView[] }) {
  return (
    <Section title="Điều Momchi thấy">
      {views.length === 0 ? (
        <EmptyLine>Momchi chưa rút ra được nhận xét nào, bạn xem số liệu bên cạnh nha.</EmptyLine>
      ) : (
        <ul className="-my-3 divide-y divide-rule">
          {views.map((v, i) => (
            <li key={i} className="flex items-start gap-3 py-3">
              <MomchiMark size={24} className="mt-0.5" />
              <p className="min-w-0 text-sm leading-6 text-ink">{v.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function IncomeSection({ a }: { a: Analysis }) {
  const regular = a.income_type === "regular";
  const upcoming = [...a.upcoming_income].sort((x, y) => x.date.localeCompare(y.date));
  return (
    <Section
      title="Thu nhập"
      aside={
        <span
          className={`inline-flex h-6 flex-none items-center gap-1 rounded-full px-2.5 text-xs font-medium ${
            regular ? "bg-mint-soft text-mint-text" : "bg-raised text-muted"
          }`}
        >
          <Icon name={regular ? "check" : "trend"} size={12} />
          {regular ? "Đều" : "Biến động"}
        </span>
      }
    >
      <div>
        <p className="text-xs text-muted">Trung bình mỗi tháng</p>
        <Money amount={averageIncome(a)} className="text-xl font-semibold text-ink" />
      </div>
      <h3 className="text-xs font-medium text-muted">Khoản sắp về</h3>
      {upcoming.length === 0 ? (
        <EmptyLine>Momchi chưa thấy khoản tiền nào sắp về.</EmptyLine>
      ) : (
        <CappedList
          label="Khoản sắp về"
          more="Xem thêm"
          items={upcoming.map((f) => (
            <DataRow
              key={`${f.date}-${f.source}`}
              title={f.source}
              sub={
                <>
                  <span className="tabular">{formatShortDate(f.date)}</span> ·{" "}
                  {f.certainty < 1
                    ? `Chưa chắc (khoảng ${Math.round(f.certainty * 100)}%)`
                    : "Chắc chắn"}
                </>
              }
              right={<Money amount={f.amount} format="short" signed className="text-mint-text" />}
            />
          ))}
        />
      )}
    </Section>
  );
}

function RecurringSection({ a }: { a: Analysis }) {
  const total = a.recurring.reduce((s, r) => s + r.amount, 0);
  return (
    <Section
      title="Khoản cố định & định kỳ"
      aside={
        total > 0 ? (
          <span className="text-sm text-muted">
            <Money amount={total} format="short" className="font-semibold text-ink" />
            /tháng
          </span>
        ) : null
      }
    >
      {a.recurring.length === 0 ? (
        <EmptyLine>Momchi chưa thấy khoản nào lặp lại hằng tháng.</EmptyLine>
      ) : (
        <CappedList
          label="Khoản cố định"
          items={[...a.recurring]
            .sort((x, y) => x.day_of_month - y.day_of_month)
            .map((r) => (
              <DataRow
                key={`${r.merchant}-${r.day_of_month}`}
                mark={<FundMark category={r.category} size={32} />}
                title={r.merchant}
                sub={
                  <>
                    Ngày <span className="tabular">{r.day_of_month}</span> hằng tháng ·{" "}
                    {categoryLabel(r.category)}
                  </>
                }
                right={<Money amount={r.amount} format="short" />}
              />
            ))}
        />
      )}
    </Section>
  );
}

/** Thin bar list (app-screens §7.9): a 2px grey bar under each label, the top item in ink. */
function SpendingSection({ a }: { a: Analysis }) {
  const rows = avgSpendingByCategory(a);
  const max = rows[0]?.avg ?? 0;
  const [open, setOpen] = useState(false);
  const CAP = 6;
  const shown = open ? rows : rows.slice(0, CAP);
  return (
    <Section title="Chi theo danh mục" aside={<span className="text-xs text-muted">Trung bình/tháng</span>}>
      {rows.length === 0 ? (
        <EmptyLine>Chưa có khoản chi nào để Momchi xem.</EmptyLine>
      ) : (
        <>
          <ul className="flex flex-col gap-1" aria-label="Chi trung bình mỗi tháng theo danh mục">
            {shown.map((r, i) => {
              const top = i === 0;
              return (
                <li key={r.category} className="flex items-center gap-3 py-1">
                  <FundMark category={r.category} size={24} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className={`truncate ${top ? "font-medium text-ink" : "text-ink"}`}>
                        {categoryLabel(r.category)}
                      </span>
                      <Money
                        amount={r.avg}
                        format="short"
                        className={top ? "font-semibold text-ink" : "text-ink"}
                      />
                    </div>
                    <div
                      aria-hidden
                      className="mt-1.5 h-0.5 rounded-full"
                      style={{
                        width: `${Math.max(2, Math.round((r.avg / max) * 100))}%`,
                        background: top ? "var(--color-ink)" : "var(--color-control)",
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {rows.length > CAP && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="btn-text inline-flex min-h-11 items-center gap-1 self-start text-sm lg:min-h-9"
            >
              {open ? "Thu gọn" : `Xem tất cả (${rows.length})`}
              <Icon name="chevron-down" size={16} className={open ? "rotate-180" : ""} />
            </button>
          )}
        </>
      )}
    </Section>
  );
}

function RhythmSection({ a }: { a: Analysis }) {
  const rhythms = a.rhythms
    .map((r) => ({ r, text: rhythmText(r) }))
    .filter((x): x is { r: (typeof a.rhythms)[number]; text: string } => x.text !== null);
  return (
    <Section title="Nhịp chi & chu kỳ mua">
      <h3 className="text-xs font-medium text-muted">Nhịp chi</h3>
      {rhythms.length === 0 ? (
        <EmptyLine>Chưa đủ dữ liệu để Momchi đoán nhịp chi.</EmptyLine>
      ) : (
        <ul className="flex flex-col gap-2">
          {rhythms.map(({ r, text }) => (
            <li key={r.category} className="flex items-start gap-3 text-sm text-ink">
              <FundMark category={r.category} size={24} />
              <span className="min-w-0 pt-0.5">
                <strong className="font-semibold">{categoryLabel(r.category)}</strong>: {text}
              </span>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mt-1 text-xs font-medium text-muted">Chu kỳ mua đồ dùng</h3>
      {a.restock_cycles.length === 0 ? (
        <EmptyLine>Momchi chưa thấy cửa hàng nào bạn mua đều đặn.</EmptyLine>
      ) : (
        <ul className="flex flex-col gap-2">
          {a.restock_cycles.map((c) => (
            <li key={c.merchant} className="flex items-start gap-3 text-sm text-ink">
              <FundMark category={c.category} size={24} />
              <span className="min-w-0 pt-0.5">
                <strong className="font-semibold">{c.merchant}</strong>: {restockText(c)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function UnexpectedSection({ a }: { a: Analysis }) {
  const total = a.unexpected.reduce((s, t) => s + t.amount, 0);
  return (
    <Section
      title="Khoản ngoài dự kiến"
      aside={total > 0 ? <Money amount={total} format="short" className="text-sm font-semibold" /> : null}
    >
      {a.unexpected.length === 0 ? (
        <EmptyLine>Không có khoản bất thường nào. Tuyệt quá!</EmptyLine>
      ) : (
        <CappedList
          label="Khoản ngoài dự kiến"
          items={a.unexpected.map((t) => (
            <DataRow
              key={t.id}
              mark={<FundMark category={t.category} size={32} />}
              title={t.merchant}
              sub={
                <>
                  <span className="tabular">{formatShortDate(t.date)}</span>
                  {t.raw_desc ? ` · ${t.raw_desc}` : ""}
                </>
              }
              right={<Money amount={t.amount} format="short" />}
            />
          ))}
        />
      )}
    </Section>
  );
}

export default function Insights() {
  const user = getCurrentUser() ?? "";
  const navigate = useNavigate();
  const real = isRealUser(user);
  // Tài khoản thật: chỉ nhìn lại khoản bạn đã tự ghi, không hiện số ước tính từ câu trả lời.
  const { data, error, loading, reload } = useAsync(() => api.analysis(user, { observed: real }), [user]);

  if (loading) return <SkeletonCards count={4} label="Momchi đang đọc lịch sử của bạn…" />;
  if (error || !data) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (isEmptyAnalysis(data))
    return (
      <EmptyState
        icon="inbox"
        title="Chưa có lịch sử thanh toán"
        message="Khi bạn có vài giao dịch, Momchi sẽ đọc và hiểu cách bạn chi tiêu nha."
        action={
          real && (
            <PrimaryButton onClick={() => navigate("/plan")}>
              Xem kế hoạch
              <Icon name="arrow-right" size={16} />
            </PrimaryButton>
          )
        }
      />
    );

  const views = insightViews(data.insights);
  const next = () => navigate("/plan");

  return (
    <div className="flex flex-col gap-4">
      <StepHeader
        start={<BackToPlan />}
        action={
          <PrimaryButton onClick={next}>
            Xem kế hoạch
            <Icon name="arrow-right" size={16} />
          </PrimaryButton>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Observations views={views} />
          <SpendingSection a={data} />
          <RhythmSection a={data} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <IncomeSection a={data} />
          <RecurringSection a={data} />
          <UnexpectedSection a={data} />
        </div>
      </div>
      <StickyAction>
        <PrimaryButton onClick={next} className="w-full">
          Xem kế hoạch
        </PrimaryButton>
      </StickyAction>
    </div>
  );
}
