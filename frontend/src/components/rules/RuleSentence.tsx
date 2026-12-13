import type { ReactNode } from "react";
import { formatShortDate, formatShortVND, spokenVND } from "../../lib/format";
import { toneForId } from "../../lib/fundStyle";
import { restockWeekly, ruleText } from "../../lib/ruleSentence";
import type { Fund, InternalAdvance, Rule } from "../../lib/types";
import { WALLET_ID } from "../../lib/types";
import Icon from "../ui/icons";

interface RuleSentenceProps {
  rule: Rule;
  funds?: Fund[];
  advances?: InternalAdvance[];
  today?: string;
  /** Có callback thì các ô số liệu trở thành nút bấm để sửa (design.md §6). */
  onEdit?: (field: string, rule: Rule) => void;
  /** Dạng rút gọn 1 dòng (dùng trên thẻ nhỏ có line-clamp). */
  compact?: boolean;
  className?: string;
}

const PERIOD_WORD = { daily: "ngày", weekly: "tuần", monthly: "tháng" } as const;

function money(n: number): string {
  return n === 0 ? "0đ" : formatShortVND(n);
}

function shortFundName(id: string, funds?: Fund[]): string {
  if (id === WALLET_ID) return "Ví MoMo";
  const name = funds?.find((f) => f.id === id)?.name ?? id;
  return name.replace(/^Quỹ\s+/, "");
}

function fullFundName(id: string, funds?: Fund[]): string {
  if (id === WALLET_ID) return "Ví MoMo";
  return funds?.find((f) => f.id === id)?.name ?? id;
}

function Arrow() {
  return <Icon name="arrow-right" size={14} className="shrink-0 text-muted" />;
}

function FundChip({
  id,
  funds,
  extra,
}: {
  id: string;
  funds?: Fund[];
  extra?: ReactNode;
}) {
  if (id === WALLET_ID) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-semibold text-ink">
        <Icon name="wallet" size={12} className="shrink-0 text-muted" />
        <span>Ví MoMo</span>
        {extra}
      </span>
    );
  }
  const glyph = toneForId(id, funds).glyph;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-semibold text-ink">
      <Icon name={glyph} size={12} className="shrink-0 text-muted" />
      <span>{shortFundName(id, funds)}</span>
      {extra}
    </span>
  );
}

function WalletChip({ label = "Ví MoMo" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-semibold text-ink">
      <Icon name="wallet" size={12} className="shrink-0 text-muted" />
      <span>{label}</span>
    </span>
  );
}

function Value({
  text,
  field,
  label,
  rule,
  onEdit,
  embedded = false,
}: {
  text: string;
  field?: string;
  label?: string;
  rule: Rule;
  onEdit?: (field: string, rule: Rule) => void;
  /** Nằm bên trong chip Quỹ (VD tỉ lệ % trong chip chia thu nhập). */
  embedded?: boolean;
}) {
  if (field && onEdit) {
    return (
      <button
        type="button"
        data-field={field}
        aria-label={label ?? `Sửa ${text}`}
        onClick={() => onEdit(field, rule)}
        className={`tabular relative rounded-md font-semibold text-ink underline decoration-brand-text decoration-2 underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-text ${
          embedded
            ? "bg-surface px-1.5 py-0.5 text-xs max-lg:text-[13px] hover:bg-blush-100"
            : "bg-blush-100 px-1.5 py-0.5 text-xs max-lg:text-[13px] hover:bg-active"
        }`}
      >
        {text}
      </button>
    );
  }
  return <strong className="tabular font-semibold text-ink">{text}</strong>;
}

function ExpiryChip({
  on,
  rule,
  onEdit,
}: {
  on?: string | null;
  rule: Rule;
  onEdit?: (field: string, rule: Rule) => void;
}) {
  if (!on) return null;
  const text = formatShortDate(on);
  return (
    <span className="inline-flex items-center gap-1 text-xs max-lg:text-[13px] text-muted">
      <span>đến</span>
      <Value
        text={text}
        field="expires_on"
        label={`Sửa ngày ${text}`}
        rule={rule}
        onEdit={onEdit}
      />
    </span>
  );
}

/** Quy tắc Quỹ dạng luồng trực quan (chip + mũi tên →); chạm vào ô số gạch chân để sửa. */
export default function RuleSentence({
  rule,
  funds,
  advances,
  today,
  onEdit,
  compact = false,
  className = "",
}: RuleSentenceProps) {
  const ctx = { funds, advances, today };

  if (compact) {
    return (
      <p className={`text-xs leading-5 text-muted ${className}`} data-rule={rule.type}>
        {ruleText(rule, ctx)}
      </p>
    );
  }

  const flow = "flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-sm text-ink";

  switch (rule.type) {
    case "on_income_split": {
      const fill = Object.entries(rule.fill_to ?? {}).filter(([, v]) => v > 0);
      const allocs = Object.entries(rule.allocations);
      return (
        <div
          className={`flex flex-col gap-2 text-sm text-ink ${className}`}
          data-rule={rule.type}
        >
          <div className={flow}>
            <span className="inline-flex items-center gap-1 text-xs max-lg:text-[13px] font-medium text-muted">
              <Icon name="coins" size={14} className="shrink-0" />
              Tiền về
            </span>
            <Value
              text={rule.min_income > 0 ? `≥ ${money(rule.min_income)}` : "mọi khoản"}
              field="min_income"
              label={rule.min_income > 0 ? `Sửa ${spokenVND(rule.min_income)}` : undefined}
              rule={rule}
              onEdit={onEdit}
            />
            <Arrow />
            {fill.length > 0 && (
              <>
                <span className="text-xs max-lg:text-[13px] text-muted">bù</span>
                {fill.map(([fid, v]) => (
                  <FundChip
                    key={fid}
                    id={fid}
                    funds={funds}
                    extra={<strong className="tabular text-xs max-lg:text-[13px] font-semibold text-ink">{money(v)}</strong>}
                  />
                ))}
                <Arrow />
              </>
            )}
            <span className="text-xs max-lg:text-[13px] text-muted">chia</span>
            <ExpiryChip on={rule.expires_on} rule={rule} onEdit={onEdit} />
          </div>
          {allocs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {allocs.map(([fid, ratio]) => {
                const pct = `${Math.round(ratio * 100)}%`;
                return (
                  <FundChip
                    key={fid}
                    id={fid}
                    funds={funds}
                    extra={
                      <Value
                        text={pct}
                        field={`allocations.${fid}`}
                        label={`Sửa tỉ lệ ${pct} vào ${fullFundName(fid, funds)}`}
                        rule={rule}
                        onEdit={onEdit}
                        embedded
                      />
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      );
    }

    case "daily_allowance":
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <span className="text-xs max-lg:text-[13px] font-medium text-muted">Mỗi sáng</span>
          <FundChip id={rule.from_fund} funds={funds} />
          <Arrow />
          <Value
            text={money(rule.amount)}
            field="amount"
            label={`Sửa ${spokenVND(rule.amount)}`}
            rule={rule}
            onEdit={onEdit}
          />
          <Arrow />
          <WalletChip />
          <ExpiryChip on={rule.expires_on} rule={rule} onEdit={onEdit} />
        </div>
      );

    case "sweep_leftover":
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <span className="text-xs max-lg:text-[13px] font-medium text-muted">Cuối</span>
          <Value text={PERIOD_WORD[rule.period]} field="period" rule={rule} onEdit={onEdit} />
          <WalletChip label="Tiền thừa ví" />
          <Arrow />
          <FundChip id={rule.to_fund} funds={funds} />
          <span className="text-xs max-lg:text-[13px] text-muted">
            (chừa <strong className="tabular font-semibold text-ink">{money(rule.keep_in_wallet)}</strong>)
          </span>
        </div>
      );

    case "sweep_surplus":
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <span className="inline-flex items-center gap-1 text-xs max-lg:text-[13px] font-medium text-muted">
            <Icon name="coins" size={14} className="shrink-0" />
            Tiền về
          </span>
          <Value
            text={rule.min_income > 0 ? `≥ ${money(rule.min_income)}` : "mọi khoản"}
            field="min_income"
            label={rule.min_income > 0 ? `Sửa ${spokenVND(rule.min_income)}` : undefined}
            rule={rule}
            onEdit={onEdit}
          />
          <span className="rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-medium text-ink">
            Dư Quỹ chi tiêu
          </span>
          <Arrow />
          <FundChip id={rule.to_fund} funds={funds} />
        </div>
      );

    case "bill_reserve":
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <span className="inline-flex items-center gap-1 rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-semibold text-ink">
            <Icon name="bill" size={12} className="shrink-0 text-muted" />
            {rule.name}
          </span>
          <Value
            text={money(rule.amount)}
            field="amount"
            label={`Sửa ${spokenVND(rule.amount)} ${rule.name.toLowerCase()}`}
            rule={rule}
            onEdit={onEdit}
          />
          <Arrow />
          <span className="text-xs max-lg:text-[13px] text-muted">trước</span>
          <Value
            text={`ngày ${rule.day_of_month}`}
            field="day_of_month"
            rule={rule}
            onEdit={onEdit}
          />
          <span className="inline-flex items-center gap-1 text-xs max-lg:text-[13px] text-muted">
            <Icon name="clock" size={12} className="shrink-0" />
            nhắc trước
          </span>
          <Value
            text={`${rule.remind_days_before} ngày`}
            field="remind_days_before"
            rule={rule}
            onEdit={onEdit}
          />
        </div>
      );

    case "goal_contribution":
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <span className="text-xs max-lg:text-[13px] font-medium text-muted">Mỗi</span>
          <Value
            text={rule.period === "weekly" ? "tuần" : "tháng"}
            field="period"
            rule={rule}
            onEdit={onEdit}
          />
          <Value
            text={money(rule.amount)}
            field="amount"
            label={`Sửa ${spokenVND(rule.amount)}`}
            rule={rule}
            onEdit={onEdit}
          />
          <Arrow />
          <FundChip id={rule.fund_id} funds={funds} />
        </div>
      );

    case "restock_reserve": {
      const weekly = restockWeekly(rule, ctx);
      const roundedWeekly = Math.ceil(weekly / 10_000) * 10_000;
      return (
        <div
          className={`flex flex-col gap-1.5 text-sm text-ink ${className}`}
          data-rule={rule.type}
        >
          <div className={flow}>
            <span className="rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-semibold text-ink">
              {rule.name}
            </span>
            <Value
              text={`~${rule.interval_days} ngày`}
              field="interval_days"
              rule={rule}
              onEdit={onEdit}
            />
            <Arrow />
            <Value
              text={formatShortDate(rule.next_date)}
              field="next_date"
              label={`Sửa ngày ${formatShortDate(rule.next_date)}`}
              rule={rule}
              onEdit={onEdit}
            />
            <Value
              text={`~${money(rule.expected_amount)}`}
              field="expected_amount"
              label={`Sửa ${spokenVND(rule.expected_amount)}`}
              rule={rule}
              onEdit={onEdit}
            />
          </div>
          <div className={flow}>
            <Arrow />
            {weekly > 0 ? (
              <span className="text-xs max-lg:text-[13px] text-muted">
                góp <strong className="tabular font-semibold text-ink">{money(roundedWeekly)}</strong>/tuần
              </span>
            ) : (
              <span className="text-xs max-lg:text-[13px] font-medium text-mint-text">đã đủ</span>
            )}
            <span className="inline-flex items-center gap-1 text-xs max-lg:text-[13px] text-muted">
              <Icon name="clock" size={12} className="shrink-0" />
              nhắc trước
            </span>
            <Value
              text={`${rule.remind_days_before} ngày`}
              field="remind_days_before"
              rule={rule}
              onEdit={onEdit}
            />
          </div>
        </div>
      );
    }

    case "wallet_float":
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <WalletChip label="Giữ sẵn ví" />
          <Value
            text={money(rule.target)}
            field="target"
            label={`Sửa ${spokenVND(rule.target)}`}
            rule={rule}
            onEdit={onEdit}
          />
          <Arrow />
          <span className="text-xs max-lg:text-[13px] text-muted">
            trừ xong <strong className="font-semibold text-ink">nạp lại từ đúng Quỹ</strong>
          </span>
        </div>
      );

    case "repay_first": {
      const open = (advances ?? [])
        .filter((a) => a.repaid < a.amount)
        .sort((a, b) => a.repay_by.localeCompare(b.repay_by));
      const next = open[0];
      return (
        <div className={`${flow} ${className}`} data-rule={rule.type}>
          <span className="inline-flex items-center gap-1 text-xs max-lg:text-[13px] font-medium text-muted">
            <Icon name="coins" size={14} className="shrink-0" />
            Tiền về
          </span>
          <Arrow />
          {next ? (
            <>
              <span className="text-xs max-lg:text-[13px] font-medium text-muted">hoàn trước</span>
              <FundChip id={next.from_fund} funds={funds} />
              <span className="tabular text-xs max-lg:text-[13px] text-muted">
                còn <strong className="tabular font-semibold text-ink">{money(next.amount - next.repaid)}</strong> · hạn{" "}
                <strong className="tabular font-semibold text-ink">{formatShortDate(next.repay_by)}</strong>
              </span>
            </>
          ) : (
            <span className="rounded-lg bg-raised px-2 py-0.5 text-xs max-lg:text-[13px] font-semibold text-ink">
              Ưu tiên hoàn Quỹ đã mượn
            </span>
          )}
        </div>
      );
    }
  }
}
