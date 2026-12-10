import type { ReactNode } from "react";
import { spokenVND } from "../../lib/format";
import { toneForId } from "../../lib/fundStyle";
import FundMark from "../funds/FundMark";
import Money from "../ui/Money";

/* Thẻ tổng tiền của Tổng quan: thẻ hồng nhạt theo design.md (không gradient đậm), chữ ink.
 * Số tổng, ví + ví giữ sẵn, rồi "An tâm đến …" và Nhìn lại tháng (children). Hồng đậm toả từ
 * góc phải trên, phía trái (nơi có chữ) vẫn sáng để chữ xanh / xám đủ tương phản 4.5:1. */

/** 32px answer figure with "đ" as a smaller suffix. */
function BigMoney({ amount }: { amount: number }) {
  const n = new Intl.NumberFormat("vi-VN").format(Math.round(amount));
  const spoken = spokenVND(amount);
  return (
    <p aria-label={spoken} className="tabular text-[32px] leading-10 font-semibold text-ink">
      <span aria-hidden>
        {n}
        <span className="ml-1 text-xl font-medium text-[#655259] dark:text-muted">đ</span>
      </span>
      <span className="sr-only">{spoken}</span>
    </p>
  );
}

export default function HeroBalance({
  total,
  wallet,
  float,
  children,
}: {
  /** Tổng tiền trong các Quỹ (chưa tính ví). */
  total: number;
  wallet: number;
  /** Ví giữ sẵn (ví đệm); 0 thì không nói. */
  float: number;
  /** "An tâm đến …" và dòng Nhìn lại tháng. */
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="total"
      className="flex flex-col gap-3 rounded-[24px] border border-[#f0c4d8] bg-[radial-gradient(130%_140%_at_100%_0%,#f4bdd5_0%,#f9d6e5_30%,#fde9f2_62%,#fff6fa_100%)] p-5 text-ink dark:border-[#4a2a3a] dark:bg-[radial-gradient(130%_140%_at_100%_0%,#5a2740_0%,#3a1d2b_35%,#2a1820_70%,#21151b_100%)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="total" className="text-xs font-semibold tracking-wide text-[#655259] uppercase dark:text-muted">
          Tổng tiền trong các Quỹ
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/90 px-2.5 py-1 text-xs text-muted ring-1 ring-line">
          <FundMark tone={toneForId("vi")} size={24} className="!size-4 !rounded-md" />
          <span>
            Ví <Money amount={wallet} format="short" className="font-semibold text-ink" />
            {float > 0 && (
              <>
                {" · "}giữ sẵn <Money amount={float} format="short" />
              </>
            )}
          </span>
        </span>
      </div>

      <BigMoney amount={total} />

      {children}
    </section>
  );
}
