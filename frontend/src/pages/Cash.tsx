import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "../components/ui/icons";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { formatMoneyInput } from "../components/onboarding/CreateProfile";
import { useMoneyInput } from "../components/ui/useMoneyInput";
import { FIELD, FIELD_LABEL } from "../components/ui/fields";
import { api } from "../lib/api";
import { ADJUST_MERCHANT, cashByDay, cashSpendByCategory, cashSummary, countAdjustment } from "../lib/cash";
import { categoryLabel } from "../lib/categories";
import { imageToJpegBase64 } from "../lib/receipt";
import { decisionFailure, friendlyError } from "../lib/errors";
import { formatShortDate, formatShortVND, getCurrentUser } from "../lib/format";
import { RECORD_MAX_AMOUNT, amountValue } from "../lib/record";
import type { Category, ReceiptRead, Transaction } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { useUserState } from "../lib/userState";

/* Ví tiền mặt: chỉ để theo dõi (không đụng ví MoMo, Quỹ hay kế hoạch). Số dư = nhận vào − chi ra,
 * từ các khoản người dùng tự ghi. Ba việc: chi ra, nhận vào, đếm lại cho khớp với ví thật. */

type Tab = "out" | "in" | "count";

const QUICK = [20_000, 50_000, 100_000, 200_000];
const START_QUICK = [100_000, 200_000, 500_000, 1_000_000];
const SPEND_CATS: Category[] = ["an_uong", "di_chuyen", "mua_sam", "cham_soc_ca_nhan", "giai_tri", "khac"];
const SOURCES = ["Rút ATM", "Được cho", "Bán đồ", "Khác"];
const TABS: { id: Tab; label: string }[] = [
  { id: "out", label: "Chi ra" },
  { id: "in", label: "Nhận vào" },
  { id: "count", label: "Đếm lại" },
];

export default function Cash() {
  const user = getCurrentUser()!;
  const { state } = useUserState(user);
  const txs = useAsync(() => api.transactions(user), [user]);
  if (!txs.data && txs.loading) return <SkeletonCards count={2} label="Momchi đang mở ví tiền mặt…" />;
  if (!txs.data) return <ErrorState {...friendlyError(txs.error)} onRetry={txs.reload} />;
  return <CashScreen user={user} today={state?.today ?? ""} txs={txs.data} onSaved={txs.reload} />;
}

function CashScreen({
  user,
  today,
  txs,
  onSaved,
}: {
  user: string;
  today: string;
  txs: Transaction[];
  onSaved: () => void;
}) {
  const sum = cashSummary(txs);
  const month = (today || new Date().toISOString()).slice(0, 7);
  const spend = cashSpendByCategory(txs, month);
  const days = cashByDay(txs);
  const [tab, setTab] = useState<Tab>("out");
  const [done, setDone] = useState<string | null>(null);

  const saved = (msg: string) => {
    setDone(msg);
    onSaved();
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
        <section aria-labelledby="cash-balance" className="card flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-mint-text">
              <Icon name="cash" size={20} />
            </span>
            <h2 id="cash-balance" className="card-title flex-1">
              Đang cầm
            </h2>
          </div>
          <p className="tabular mt-2 text-[32px] leading-10 font-semibold text-ink">
            <Money amount={sum.balance} />
          </p>
          <p className="text-xs text-muted">Chỉ theo dõi, không tính vào Quỹ.</p>
          {sum.balance < 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-text">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              Số đang âm: có khoản nhận vào chưa ghi. Bấm "Đếm lại" để khớp với ví thật nha.
            </p>
          )}
        </section>

        {!sum.tracked ? (
          <StartCard user={user} onSaved={saved} />
        ) : (
          <section aria-label="Ghi tiền mặt" className="card flex flex-col gap-4">
            <div role="tablist" aria-label="Việc cần ghi" className="grid grid-cols-3 gap-1 rounded-full bg-raised p-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => {
                    setTab(t.id);
                    setDone(null);
                  }}
                  className={`min-h-11 rounded-full text-sm font-semibold transition-colors lg:min-h-9 ${
                    tab === t.id ? "bg-surface text-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {tab === "out" && <SpendEntry user={user} balance={sum.balance} onSaved={saved} />}
            {tab === "in" && <MoveForm key="in" user={user} direction="in" balance={sum.balance} onSaved={saved} />}
            {tab === "count" && <CountForm user={user} balance={sum.balance} onSaved={saved} />}
            {done && (
              <p role="status" className="flex items-start gap-2 rounded-xl bg-mint-soft px-3 py-2.5 text-sm font-medium text-mint-text">
                <Icon name="check" size={16} className="mt-0.5 shrink-0" />
                {done}
              </p>
            )}
          </section>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
        <section aria-labelledby="cash-month" className="card flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="cash-month" className="card-title">
              Tháng {Number(month.slice(5))} đã chi tiền mặt
            </h2>
            <Money amount={spend.total} format="short" className="text-base font-semibold text-ink" />
          </div>
          {spend.rows.length === 0 ? (
            <p className="text-sm text-muted">Chưa có khoản chi tiền mặt nào trong tháng.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {spend.rows.map((r, i) => (
                <li key={r.category} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className={i === 0 ? "font-medium text-ink" : "text-ink"}>{categoryLabel(r.category)}</span>
                    <Money amount={r.amount} format="short" className="font-medium text-ink" />
                  </div>
                  <span aria-hidden className="h-0.5 rounded-full bg-active">
                    <span
                      className={`block h-full rounded-full ${i === 0 ? "bg-ink" : "bg-control"}`}
                      style={{ width: `${(r.amount / spend.rows[0].amount) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="cash-history" className="card flex flex-col gap-2">
          <h2 id="cash-history" className="card-title">
            Lịch sử tiền mặt
          </h2>
          {days.length === 0 ? (
            <p className="text-sm text-muted">Chưa có khoản nào.</p>
          ) : (
            days.slice(0, 7).map((d) => (
              <div key={d.date} className="flex flex-col">
                <p className="tabular pt-2 text-xs font-semibold text-muted">
                  {d.date === today ? "Hôm nay" : formatShortDate(d.date)}
                </p>
                <ul className="flex flex-col divide-y divide-rule">
                  {d.items.map((t) => (
                    <li key={t.id} className="flex min-h-12 items-center gap-3 py-1.5">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium text-ink">{t.merchant}</span>
                        <span className="truncate text-xs text-muted">
                          {t.merchant === ADJUST_MERCHANT
                            ? "Đếm lại cho khớp"
                            : t.direction === "in"
                              ? "Nhận vào"
                              : categoryLabel(t.category)}
                        </span>
                      </span>
                      <span className={`tabular text-sm font-semibold ${t.direction === "in" ? "text-mint-text" : "text-ink"}`}>
                        {t.direction === "in" ? "+" : "-"}
                        <Money amount={t.amount} format="short" />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}

function AmountField({
  label,
  value,
  onChange,
  quick,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  quick: number[];
  error?: string | null;
}) {
  const money = useMoneyInput(onChange);
  return (
    <div className="flex flex-col gap-2">
      <label className={FIELD_LABEL}>
        {label}
        <input
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={money.onChange}
          aria-invalid={error ? true : undefined}
          className={`${FIELD} tabular text-lg`}
        />
        {!error && money.hint}
      </label>
      <div className="flex flex-wrap gap-2">
        {quick.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onChange(formatMoneyInput(String(q)))}
            className="min-h-9 rounded-full border border-control bg-surface px-3 text-sm font-medium text-ink hover:bg-raised"
          >
            {formatShortVND(q)}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-coral-text">
          {error}
        </p>
      )}
    </div>
  );
}

function amountError(text: string): string | null {
  const v = amountValue(text);
  if (!v || v <= 0) return "Bạn nhập số tiền giúp Momchi nha.";
  if (v > RECORD_MAX_AMOUNT) return "Số tiền lớn quá, bạn kiểm tra lại nha.";
  return null;
}

async function record(
  user: string,
  direction: "in" | "out",
  amount: number,
  merchant: string,
  note: string,
  category: Category | null,
  adjust = false,
) {
  await api.recordTransaction(user, {
    direction,
    amount,
    merchant: merchant.slice(0, 60),
    note: note.slice(0, 120),
    category: direction === "out" ? category : null,
    fund_id: null,
    cash: true,
    adjust,
  });
}

/** Lần đầu: khai số tiền mặt đang cầm. */
function StartCard({ user, onSaved }: { user: string; onSaved: (msg: string) => void }) {
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const err = touched ? amountError(amount) : null;
  const save = async () => {
    setTouched(true);
    if (amountError(amount)) return;
    setBusy(true);
    setError(null);
    try {
      const v = amountValue(amount)!;
      await record(user, "in", v, "Tiền mặt đang có", "", null);
      onSaved(`Đã bắt đầu theo dõi ${formatShortVND(v)} tiền mặt.`);
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa lưu được, bạn thử lại nha.").message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="cash-start" className="card flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="cash-start" className="card-title">
          Bạn đang cầm bao nhiêu tiền mặt?
        </h2>
        <p className="text-sm text-muted">
          Đếm ví rồi ghi vào.
        </p>
      </div>
      <AmountField label="Số tiền mặt đang có" value={amount} onChange={setAmount} quick={START_QUICK} error={err} />
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {error}
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => void save()} className="btn btn-primary min-h-11 w-full sm:w-fit">
        {busy ? "Đang lưu…" : "Bắt đầu theo dõi"}
      </button>
    </section>
  );
}

/** Chi ra / nhận vào: số tiền (có nút nhanh) + việc gì / từ đâu bằng chip + ghi chú tùy chọn. */
function MoveForm({
  user,
  direction,
  balance,
  onSaved,
  prefill,
}: {
  user: string;
  direction: "in" | "out";
  balance: number;
  onSaved: (msg: string) => void;
  /** Điền sẵn từ ảnh hóa đơn (người dùng vẫn sửa được trước khi ghi). */
  prefill?: { amount?: number | null; category?: Category | null; note?: string | null };
}) {
  const out = direction === "out";
  const [amount, setAmount] = useState(prefill?.amount ? formatMoneyInput(String(prefill.amount)) : "");
  const [cat, setCat] = useState<Category>(
    prefill?.category && SPEND_CATS.includes(prefill.category) ? prefill.category : "an_uong",
  );
  const [source, setSource] = useState(SOURCES[0]);
  const [note, setNote] = useState(prefill?.note ?? "");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const err = touched ? amountError(amount) : null;
  const v = amountValue(amount) ?? 0;

  const save = async () => {
    setTouched(true);
    if (amountError(amount)) return;
    setBusy(true);
    setError(null);
    const what = out ? note.trim() || categoryLabel(cat) : note.trim() || source;
    try {
      await record(user, direction, v, what, out ? "" : source, out ? cat : null);
      setAmount("");
      setNote("");
      setTouched(false);
      onSaved(
        out
          ? `Đã ghi chi ${formatShortVND(v)} tiền mặt cho ${categoryLabel(cat).toLowerCase()}.`
          : `Đã ghi nhận ${formatShortVND(v)} tiền mặt (${source.toLowerCase()}).`,
      );
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa ghi được, bạn thử lại nha.").message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <AmountField label="Số tiền" value={amount} onChange={setAmount} quick={QUICK} error={err} />
      {out && v > balance && balance >= 0 && (
        <p className="-mt-2 text-xs text-amber-text">
          Lớn hơn số đang cầm ({formatShortVND(balance)}). Vẫn ghi được, rồi bạn Đếm lại cho khớp nha.
        </p>
      )}
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-ink">{out ? "Cho việc gì" : "Từ đâu"}</p>
        <div role="radiogroup" aria-label={out ? "Cho việc gì" : "Từ đâu"} className="flex flex-wrap gap-2">
          {(out ? SPEND_CATS : SOURCES).map((x) => {
            const on = out ? cat === x : source === x;
            return (
              <button
                key={x}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => (out ? setCat(x as Category) : setSource(x))}
                className={`min-h-9 rounded-full border px-3 text-sm font-medium ${
                  on ? "border-ink bg-ink text-surface" : "border-control bg-surface text-ink hover:bg-raised"
                }`}
              >
                {out ? categoryLabel(x) : x}
              </button>
            );
          })}
        </div>
      </div>
      <label className={FIELD_LABEL}>
        Ghi chú (tùy chọn)
        <input
          value={note}
          maxLength={60}
          placeholder={out ? "VD: Bánh mì, gửi xe" : "VD: Rút ở Vietcombank"}
          onChange={(e) => setNote(e.target.value)}
          className={FIELD}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {error}
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => void save()} className="btn btn-primary min-h-11 w-full sm:w-fit">
        {busy ? "Đang ghi…" : out ? "Ghi khoản chi" : "Ghi khoản nhận"}
      </button>
    </div>
  );
}

/** Chi ra: 3 cách ghi. Quét QR thì trả qua MoMo (Momchi tự trừ Quỹ, khỏi ghi tay); chụp hóa đơn thì
 *  Momchi đọc và điền sẵn; tự nhập thì điền form. */
function SpendEntry({
  user,
  balance,
  onSaved,
}: {
  user: string;
  balance: number;
  onSaved: (msg: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState<ReceiptRead | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setReadError(null);
    setRead(null);
    try {
      const image_base64 = await imageToJpegBase64(file);
      const r = await api.readReceipt(user, { image_base64, media_type: "image/jpeg" });
      setRead(r);
      setFormKey((k) => k + 1);
    } catch (e) {
      setReadError(decisionFailure(e, "Momchi chưa đọc được ảnh này, bạn nhập tay giúp nha.").message);
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const tone =
    read?.source === "ai"
      ? "bg-mint-soft text-mint-text"
      : read?.source === "demo"
        ? "bg-amber-soft text-amber-text"
        : "bg-raised text-ink";

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Cách ghi khoản chi" className="grid grid-cols-3 gap-2">
        <Link to="/pay?mode=qr" className={METHOD}>
          <Icon name="qr" size={20} className="text-brand-text" />
          <span className="text-sm font-semibold text-ink">Quét QR</span>
          <span className="text-[11px] leading-4 text-muted">Trả qua MoMo, khỏi ghi tay</span>
        </Link>
        <button type="button" disabled={reading} onClick={() => fileRef.current?.click()} className={METHOD}>
          <Icon name="image" size={20} className="text-brand-text" />
          <span className="text-sm font-semibold text-ink">{reading ? "Đang đọc…" : "Chụp hóa đơn"}</span>
          <span className="text-[11px] leading-4 text-muted">Momchi đọc, điền sẵn</span>
        </button>
        <button type="button" onClick={() => { setRead(null); setFormKey((k) => k + 1); }} className={METHOD}>
          <Icon name="receipt" size={20} className="text-brand-text" />
          <span className="text-sm font-semibold text-ink">Tự nhập</span>
          <span className="text-[11px] leading-4 text-muted">Gõ số tiền bên dưới</span>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Chọn ảnh hóa đơn"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <Link to="/receipt-split" className="btn-text inline-flex items-center gap-1 self-start text-sm">
        Hóa đơn nhiều món? Chia theo từng món
        <Icon name="chevron-right" size={16} />
      </Link>
      {reading && (
        <p role="status" className="well text-sm text-muted">
          Momchi đang đọc hóa đơn…
        </p>
      )}
      {readError && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {readError}
        </p>
      )}
      {read && (
        <p role="status" className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${tone}`}>
          <Icon name={read.source === "none" ? "alert" : "sparkle"} size={16} className="mt-0.5 shrink-0" />
          <span>
            {read.source !== "none" && read.amount != null && (
              <>
                Đọc được: <strong className="font-semibold">{read.merchant ?? "Hóa đơn"}</strong> ·{" "}
                <Money amount={read.amount} format="short" className="font-semibold" />.{" "}
              </>
            )}
            {read.note}
          </span>
        </p>
      )}
      <MoveForm
        key={`out-${formKey}`}
        user={user}
        direction="out"
        balance={balance}
        prefill={read && read.source !== "none" ? { amount: read.amount, category: read.category, note: read.merchant } : undefined}
        onSaved={(msg) => {
          setRead(null);
          onSaved(msg);
        }}
      />
    </div>
  );
}

const METHOD =
  "flex min-h-[104px] flex-col items-start gap-1 rounded-2xl border border-line bg-surface p-3 text-left hover:border-control disabled:opacity-60";

/** Đếm lại: nhập số tiền thật trong ví, Momchi ghi một khoản điều chỉnh cho khớp. */
function CountForm({ user, balance, onSaved }: { user: string; balance: number; onSaved: (msg: string) => void }) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const money = useMoneyInput(setAmount);
  const counted = amount ? amountValue(amount) : null;
  const adj = counted == null ? null : countAdjustment(balance, counted);

  const save = async () => {
    if (counted == null) {
      setError("Bạn nhập số tiền đang có trong ví nha.");
      return;
    }
    if (!adj) {
      onSaved("Khớp rồi, không cần sửa gì.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await record(user, adj.direction, adj.amount, ADJUST_MERCHANT, "", null, true);
      setAmount("");
      onSaved(`Đã cập nhật: đang cầm ${formatShortVND(counted)}.`);
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa cập nhật được, bạn thử lại nha.").message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Tiền mặt hay lệch vì quên ghi. Đếm ví thật rồi nhập vào, Momchi sửa cho khớp. Khoản điều chỉnh không
        tính vào chi tiêu theo danh mục.
      </p>
      <label className={FIELD_LABEL}>
        Trong ví thật đang có
        <input
          inputMode="numeric"
          autoComplete="off"
          placeholder={formatMoneyInput(String(Math.max(0, balance)))}
          value={amount}
          onChange={money.onChange}
          className={`${FIELD} tabular text-lg`}
        />
        {money.hint}
      </label>
      {adj && (
        <p className="well text-sm text-ink">
          {adj.direction === "out" ? "Ít" : "Nhiều"} hơn <Money amount={adj.amount} format="short" className="font-semibold" />{" "}
          so với số Momchi đang theo dõi. Momchi sẽ ghi một khoản điều chỉnh{" "}
          {adj.direction === "out" ? "-" : "+"}
          <Money amount={adj.amount} format="short" />.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-coral-text">
          {error}
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => void save()} className="btn btn-primary min-h-11 w-full sm:w-fit">
        {busy ? "Đang cập nhật…" : "Cập nhật cho khớp"}
      </button>
    </div>
  );
}
