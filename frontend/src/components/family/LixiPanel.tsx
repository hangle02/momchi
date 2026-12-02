import { useState } from "react";
import {
  LIXI_POCKETS,
  TET_2027,
  adjustSplit,
  askWithdraw,
  confirmLixiSplit,
  daysBetween,
  lixiSuggestFrom,
  lixiTotal,
  pocket,
  receive,
  setLixiSplit,
  splitAmounts,
} from "../../lib/family";
import type { Child, FamilyState } from "../../lib/family";
import { formatShortDate } from "../../lib/format";
import type { Viewer } from "../../lib/familyStore";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { MessageFeed, MoneyField, Section } from "./parts";

/** Họ hàng mẫu cho bản demo "quét QR". */
const RELATIVES = [
  { from: "Ông bà nội", amount: 500_000, message: "Cháu ngoan, học giỏi nha", sticker: "heart" as const },
  { from: "Bác Hai", amount: 200_000, message: "Năm mới mau lớn", sticker: "star" as const },
  { from: "Cô Út", amount: 100_000, message: "Hay ăn chóng lớn nha con", sticker: "sparkle" as const },
  { from: "Chú Tư", amount: 200_000, message: "Chăm ngoan, nghe lời ba mẹ", sticker: "star" as const },
  { from: "Dì Năm", amount: 150_000, message: "Năm nay đọc thật nhiều sách nhé", sticker: "heart" as const },
];

type Apply = (fn: (s: FamilyState) => FamilyState) => void;

export default function LixiPanel({
  child,
  viewer,
  today,
  apply,
}: {
  child: Child;
  viewer: Viewer;
  today: string;
  apply: Apply;
}) {
  const lixi = child.lixi!;
  const total = lixiTotal(child);
  const id = child.id;

  if (lixi.stage === "done") return <LixiDone child={child} viewer={viewer} apply={apply} />;

  if (lixi.stage === "splitting") {
    const parts = splitAmounts(total, lixi.split);
    const mine = viewer === "parent" ? lixi.parentOk : lixi.childOk;
    const other = viewer === "parent" ? lixi.childOk : lixi.parentOk;
    return (
      <Section title="Ra Giêng, cùng chia Quỹ Lì Xì">
        <p className="text-sm text-muted">
          Quỹ có <Money amount={total} format="short" className="font-semibold text-ink" />. Ba mẹ và con cùng kéo, cả hai
          chốt thì Momchi chia. Phần Để dành sẽ khóa, rút ra cần ba mẹ duyệt.
        </p>
        <ul className="flex flex-col gap-4">
          {LIXI_POCKETS.map((name, i) => (
            <li key={name} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between text-sm">
                <span className="flex items-center gap-1 font-medium text-ink">
                  {i === 1 && <Icon name="lock" size={12} />}
                  {name} <span className="tabular text-muted">{lixi.split[i]}%</span>
                </span>
                <Money amount={parts[i]} format="short" className="font-semibold text-ink" />
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={lixi.split[i]}
                aria-label={`Phần trăm ${name}`}
                onChange={(e) => apply((s) => setLixiSplit(s, id, adjustSplit(lixi.split, i, Number(e.target.value))))}
                className="w-full accent-[var(--color-brand)]"
              />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2 text-xs">
          <Status ok={lixi.parentOk} label="Ba mẹ" />
          <Status ok={lixi.childOk} label="Con" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={mine}
            onClick={() => apply((s) => confirmLixiSplit(s, id, viewer))}
            className="btn btn-primary"
          >
            {mine ? "Bạn đã chốt" : "Chốt cách chia này"}
          </button>
          {mine && !other && (
            <p className="text-sm text-muted">
              Chờ {viewer === "parent" ? child.name : "ba mẹ"} chốt. Bạn có thể chuyển góc nhìn ở trên để thử.
            </p>
          )}
        </div>
      </Section>
    );
  }

  const next = RELATIVES[child.incoming.length % RELATIVES.length];
  const tetIn = daysBetween(today, TET_2027);
  return (
    <>
      <section aria-label="Quỹ Lì Xì" className="flex flex-col gap-4 rounded-card bg-coral-soft p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="card-title">Quỹ Lì Xì của {child.name}</h2>
          <span className="text-xs text-muted">Tết còn {tetIn} ngày</span>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-col items-center gap-2 rounded-tile bg-surface p-4">
            <Icon name="qr" size={96} className="text-ink" />
            <span className="tabular text-xs text-muted">QR của {child.name} · {child.invite}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Money amount={total} format="short" className="text-[40px] leading-[48px] font-semibold text-ink" />
            <p className="text-sm text-muted">
              {child.incoming.length > 0
                ? `${child.incoming.length} lời chúc đã vào Quỹ. ${viewer === "child" ? "Con đọc từng lời chúc bên dưới nha." : ""}`
                : `Họ hàng quét QR, nhập tiền kèm lời chúc. Momchi gợi ý bật từ ${formatShortDate(lixiSuggestFrom())} (khoảng 23 tháng Chạp).`}
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => apply((s) => receive(s, id, "lixi", next))}
                className="btn btn-secondary"
              >
                <Icon name="qr" size={16} />
                Thử: {next.from} quét QR
              </button>
              <button
                type="button"
                disabled={total === 0}
                onClick={() => apply((s) => setLixiSplit(s, id, lixi.split))}
                className="btn-text"
              >
                Ra Giêng, cùng chia Quỹ
              </button>
            </div>
          </div>
        </div>
      </section>
      <Section title="Lời chúc">
        <MessageFeed items={child.incoming} empty="Chưa có lời chúc nào. Tết tới, Quỹ sẽ đầy dần ở đây." max={20} />
      </Section>
    </>
  );
}

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 font-medium ${
        ok ? "bg-mint-soft text-mint-text" : "bg-raised text-muted"
      }`}
    >
      {ok && <Icon name="check" size={12} />}
      {label} {ok ? "đã chốt" : "chưa chốt"}
    </span>
  );
}

function LixiDone({ child, viewer, apply }: { child: Child; viewer: Viewer; apply: Apply }) {
  const saved = pocket(child, "lx-1")?.balance ?? 0;
  const [amount, setAmount] = useState(50_000);
  const pending = child.asks.some((a) => a.kind === "withdraw" && a.status === "pending");
  return (
    <Section title="Quỹ Lì Xì đã chia">
      <ul className="grid grid-cols-3 gap-2">
        {child.pockets
          .filter((p) => p.id !== "lixi")
          .map((p) => (
            <li key={p.id} className="flex flex-col gap-0.5 rounded-tile bg-raised px-3 py-2">
              <span className="flex items-center gap-1 text-xs text-muted">
                {p.locked && <Icon name="lock" size={12} />}
                {p.name}
              </span>
              <Money amount={p.balance} format="short" className="text-base font-semibold text-ink" />
            </li>
          ))}
      </ul>
      <p className="flex items-start gap-2 text-sm text-muted">
        <Icon name="calendar" size={16} className="mt-0.5" />
        Tết năm sau Momchi sẽ nhắc: "Năm ngoái {viewer === "child" ? "con" : child.name} để dành được{" "}
        <Money amount={saved} format="short" />
        ".
      </p>
      {viewer === "child" && (
        <div className="well flex flex-col gap-3">
          <p className="text-sm font-semibold text-ink">Muốn dùng tiền Để dành?</p>
          <MoneyField label="Số tiền muốn rút" value={amount} onChange={setAmount} />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={pending || amount <= 0 || amount > saved}
              onClick={() => apply((s) => askWithdraw(s, child.id, "lx-1", amount))}
              className="btn btn-secondary"
            >
              Xin ba mẹ
            </button>
            {pending && <p className="text-sm text-muted">Đã gửi, chờ ba mẹ duyệt nha.</p>}
          </div>
        </div>
      )}
    </Section>
  );
}
