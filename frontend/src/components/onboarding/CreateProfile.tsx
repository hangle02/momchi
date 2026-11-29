import { useState } from "react";
import { apiDetailLines, apiStatus } from "../../lib/errors";
import type { CustomSubscription, CustomSubscriptionCategory, IncomeKind, ProfileSpec } from "../../lib/types";
import { FIELD } from "../ui/fields";
import Icon from "../ui/icons";

const VND = new Intl.NumberFormat("vi-VN");

export interface ProfileForm {
  income_kind: IncomeKind;
  monthly_income: string;
  income_day: number;
  rent: string;
  rent_day: number;
  daily_spend: string;
  subscriptions: string[];
  custom: CustomSubscription[];
  cooks: boolean;
  balance: string;
}

export const DEFAULT_FORM: ProfileForm = {
  income_kind: "fixed",
  monthly_income: "10.000.000",
  income_day: 5,
  rent: "3.000.000",
  rent_day: 5,
  daily_spend: "120.000",
  subscriptions: ["netflix"],
  custom: [],
  cooks: false,
  balance: "3.000.000",
};

type MoneyKey = "monthly_income" | "rent" | "daily_spend" | "balance";

/** Giới hạn trùng backend. */
export const LIMITS: Record<MoneyKey, { min: number; max: number; label: string }> = {
  monthly_income: { min: 1_000_000, max: 200_000_000, label: "Thu nhập mỗi tháng" },
  rent: { min: 0, max: 100_000_000, label: "Tiền nhà" },
  daily_spend: { min: 20_000, max: 2_000_000, label: "Chi tiêu mỗi ngày" },
  balance: { min: 0, max: 500_000_000, label: "Số tiền bạn đang có" },
};

const SUBS: [string, string][] = [
  ["netflix", "Netflix"],
  ["spotify", "Spotify"],
  ["youtube", "YouTube Premium"],
  ["icloud", "iCloud"],
  ["gym", "Phòng gym"],
  ["internet", "Internet"],
];

/** Loại của khoản tự thêm: quyết định Momchi xếp nó vào Quỹ nào. */
export const CUSTOM_CATEGORIES: [CustomSubscriptionCategory, string][] = [
  ["dang_ky", "Gói đăng ký"],
  ["hoa_don", "Hóa đơn"],
  ["hoc_tap", "Học phí"],
  ["suc_khoe", "Sức khỏe, bảo hiểm"],
  ["khac", "Khác"],
];
export const MAX_CUSTOM = 10;
export const CUSTOM_LIMITS = { min: 1_000, max: 50_000_000, nameMax: 40 };

export interface CustomDraft {
  name: string;
  amount: string;
  day: number;
  category: CustomSubscriptionCategory;
}

export const EMPTY_CUSTOM: CustomDraft = { name: "", amount: "", day: 1, category: "dang_ky" };

/** Lỗi của khoản đang thêm (trùng luật backend); hợp lệ thì {}. */
export function validateCustom(
  d: CustomDraft,
  existing: CustomSubscription[],
): { name?: string; amount?: string } {
  const errors: { name?: string; amount?: string } = {};
  const name = d.name.trim().replace(/\s+/g, " ");
  if (!name) errors.name = "Bạn đặt tên cho khoản này giúp Momchi nha.";
  else if (name.length > CUSTOM_LIMITS.nameMax) errors.name = `Tên tối đa ${CUSTOM_LIMITS.nameMax} ký tự nha.`;
  else if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase()))
    errors.name = "Khoản này bạn thêm rồi.";
  const v = moneyValue(d.amount);
  if (v == null) errors.amount = "Bạn nhập số tiền mỗi tháng nha.";
  else if (v < CUSTOM_LIMITS.min || v > CUSTOM_LIMITS.max)
    errors.amount = `Số tiền nên từ ${VND.format(CUSTOM_LIMITS.min)} đ đến ${VND.format(CUSTOM_LIMITS.max)} đ nha.`;
  return errors;
}

/** Khoản đã kiểm tra → dạng gửi backend (tên gọn khoảng trắng, tiền làm tròn nghìn). */
export function toCustom(d: CustomDraft): CustomSubscription {
  return {
    name: d.name.trim().replace(/\s+/g, " "),
    amount: Math.floor((moneyValue(d.amount) ?? 0) / 1000) * 1000,
    day: d.day,
    category: d.category,
  };
}

const KINDS: { id: IncomeKind; label: string; hint: string }[] = [
  { id: "fixed", label: "Lương cố định", hint: "Mỗi tháng nhận một khoản đều đặn." },
  { id: "variable", label: "Thất thường", hint: "Gia đình gửi + làm thêm." },
  { id: "lump", label: "Dồn cục", hint: "Freelancer, vài khoản lớn mỗi tháng." },
];

/** "1500000" / "1.500.000" -> 1500000; rỗng -> null. Chỉ lấy chữ số. */
export function moneyValue(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

/** Gõ tới đâu hiện dấu chấm ngăn nghìn tới đó. */
export function formatMoneyInput(text: string): string {
  const v = moneyValue(text);
  return v == null ? "" : VND.format(v);
}

/** Lỗi (tiếng Việt) theo từng ô tiền; ô hợp lệ thì không có khóa. */
export function validateForm(f: ProfileForm): Partial<Record<MoneyKey, string>> {
  const errors: Partial<Record<MoneyKey, string>> = {};
  (Object.keys(LIMITS) as MoneyKey[]).forEach((k) => {
    const { min, max, label } = LIMITS[k];
    const v = moneyValue(f[k]);
    if (v == null) errors[k] = `${label} đang để trống, bạn nhập giúp Momchi nha.`;
    else if (v < min || v > max)
      errors[k] = `${label} nên từ ${VND.format(min)} đ đến ${VND.format(max)} đ nha.`;
  });
  return errors;
}

export function toSpec(f: ProfileForm): ProfileSpec {
  return {
    income_kind: f.income_kind,
    monthly_income: moneyValue(f.monthly_income) ?? 0,
    income_day: f.income_day,
    rent: moneyValue(f.rent) ?? 0,
    rent_day: f.rent_day,
    daily_spend: moneyValue(f.daily_spend) ?? 0,
    subscriptions: f.subscriptions,
    custom_subscriptions: f.custom,
    cooks: f.cooks,
    balance: moneyValue(f.balance) ?? 0,
  };
}

/** Câu lỗi khi tạo hồ sơ thất bại: không hiện "API 422: {json}" cho người dùng. */
export function createErrorText(err: unknown): string {
  const status = apiStatus(err);
  // 409: đã có kế hoạch (backend nói rõ cách làm lại).
  if (status === 409) return apiDetailLines(err)[0] ?? "bạn đã có kế hoạch, vào Bắt đầu lại để làm lại nha.";
  if (status === 422) return "có câu trả lời chưa hợp lệ, bạn xem lại giúp Momchi nha.";
  return "máy chủ đang bận hoặc mất kết nối, bạn thử lại sau ít phút nha.";
}

/** Ngày nhận ẩn khi dồn cục; ngày đóng nhà ẩn khi không có tiền nhà. */
export function visibleDays(f: ProfileForm): { income: boolean; rent: boolean } {
  return { income: f.income_kind !== "lump", rent: (moneyValue(f.rent) ?? 0) > 0 };
}

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

function MoneyField({
  label,
  note,
  value,
  error,
  onChange,
}: {
  label: string;
  note?: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-ink">
      {label}
      <input
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(formatMoneyInput(e.target.value))}
        aria-invalid={error ? true : undefined}
        className={`${FIELD} tabular`}
      />
      {note && !error && <span className="text-xs font-normal text-muted">{note}</span>}
      {error && (
        <span role="alert" className="text-xs font-normal text-coral-text">
          {error}
        </span>
      )}
    </label>
  );
}

function DayField({ label, value, onChange }: { label: string; value: number; onChange: (d: number) => void }) {
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-ink">
      {label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={FIELD}>
        {DAYS.map((d) => (
          <option key={d} value={d}>
            Ngày {d}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface CreateProfileProps {
  /** Gửi câu trả lời (VD PUT /auth/me/profile). Lỗi ném ra thì form hiện câu lỗi. */
  submit: (spec: ProfileSpec) => Promise<void>;
  title?: string;
  submitLabel?: string;
  /** Câu chân form. */
  note?: string;
}

/** Form câu hỏi về thu chi: backend dựng 6 tháng giao dịch giả lập theo câu trả lời. */
export default function CreateProfile({
  submit: send,
  title = "Kể Momchi nghe về bạn",
  submitLabel = "Bắt đầu",
  note = "Momchi sẽ tạo 6 tháng giao dịch giả lập theo đúng các câu trả lời này. Không cần dữ liệu thật.",
}: CreateProfileProps) {
  const [form, setForm] = useState<ProfileForm>(DEFAULT_FORM);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CustomDraft | null>(null);
  const [draftTouched, setDraftTouched] = useState(false);

  const set = <K extends keyof ProfileForm>(k: K, v: ProfileForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = touched ? validateForm(form) : {};
  const show = visibleDays(form);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(validateForm(form)).length > 0) return;
    // Khoản đang nhập dở mà chưa bấm "Thêm khoản": thêm luôn, sai thì dừng để sửa.
    let toSend = form;
    if (draft && (draft.name.trim() || draft.amount)) {
      setDraftTouched(true);
      if (Object.keys(validateCustom(draft, form.custom)).length > 0) return;
      toSend = { ...form, custom: [...form.custom, toCustom(draft)] };
      setForm(toSend);
      setDraft(null);
      setDraftTouched(false);
    }
    setBusy(true);
    setError(null);
    try {
      await send(toSpec(toSend));
    } catch (err) {
      setError(createErrorText(err));
      setBusy(false);
    }
  };

  const draftErrors = draft && draftTouched ? validateCustom(draft, form.custom) : {};
  const addCustom = () => {
    if (!draft) return;
    setDraftTouched(true);
    if (Object.keys(validateCustom(draft, form.custom)).length > 0) return;
    set("custom", [...form.custom, toCustom(draft)]);
    setDraft(null);
    setDraftTouched(false);
  };
  const categoryLabel = (c: CustomSubscriptionCategory) => CUSTOM_CATEGORIES.find(([id]) => id === c)?.[1] ?? "";

  const toggleSub = (id: string) =>
    set("subscriptions", form.subscriptions.includes(id) ? form.subscriptions.filter((s) => s !== id) : [...form.subscriptions, id]);

  return (
    <section aria-labelledby="create-profile-title" className="card flex flex-col gap-5">
      <h2 id="create-profile-title" className="card-title">
        {title}
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-ink">Thu nhập của bạn</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {KINDS.map((k) => (
              <label
                key={k.id}
                className={`flex min-h-11 cursor-pointer flex-col gap-1 rounded-xl border px-3 py-2 ${
                  form.income_kind === k.id ? "border-brand-text bg-surface" : "border-control"
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <input
                    type="radio"
                    name="income_kind"
                    value={k.id}
                    checked={form.income_kind === k.id}
                    onChange={() => set("income_kind", k.id)}
                  />
                  {k.label}
                </span>
                <span className="text-xs text-muted">{k.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField
            label="Mỗi tháng khoảng"
            value={form.monthly_income}
            error={errors.monthly_income}
            onChange={(v) => set("monthly_income", v)}
          />
          {show.income && (
            <DayField
              label={form.income_kind === "variable" ? "Ngày gia đình gửi" : "Ngày nhận"}
              value={form.income_day}
              onChange={(d) => set("income_day", d)}
            />
          )}
          <MoneyField
            label="Tiền nhà mỗi tháng"
            note="Để 0 nếu ở cùng gia đình."
            value={form.rent}
            error={errors.rent}
            onChange={(v) => set("rent", v)}
          />
          {show.rent && <DayField label="Ngày đóng" value={form.rent_day} onChange={(d) => set("rent_day", d)} />}
          <MoneyField
            label="Chi tiêu mỗi ngày khoảng"
            value={form.daily_spend}
            error={errors.daily_spend}
            onChange={(v) => set("daily_spend", v)}
          />
          <MoneyField
            label="Tiền bạn đang có"
            value={form.balance}
            error={errors.balance}
            onChange={(v) => set("balance", v)}
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-ink">Khoản trả hằng tháng</legend>
          <p className="text-xs text-muted">Chọn khoản có sẵn, hoặc thêm khoản của bạn: học phí, bảo hiểm, trả góp…</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SUBS.map(([id, label]) => (
              <label key={id} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={form.subscriptions.includes(id)} onChange={() => toggleSub(id)} />
                {label}
              </label>
            ))}
          </div>

          {form.custom.length > 0 && (
            <ul className="flex flex-col" aria-label="Khoản bạn tự thêm">
              {form.custom.map((c) => (
                <li key={c.name} className="flex min-h-11 items-center justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-ink">{c.name}</span>
                    <span className="text-xs text-muted">
                      <span className="tabular">{VND.format(c.amount)} đ</span> · ngày {c.day} · {categoryLabel(c.category)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => set("custom", form.custom.filter((x) => x.name !== c.name))}
                    aria-label={`Bỏ khoản ${c.name}`}
                    className="btn-text inline-flex min-h-11 shrink-0 items-center text-sm"
                  >
                    Bỏ
                  </button>
                </li>
              ))}
            </ul>
          )}

          {draft ? (
            <div className="well flex flex-col gap-3" role="group" aria-label="Thêm khoản trả hằng tháng">
              <label className="flex flex-col gap-2 text-sm font-medium text-ink">
                Tên khoản
                <input
                  value={draft.name}
                  maxLength={CUSTOM_LIMITS.nameMax + 10}
                  placeholder="VD: Học tiếng Anh"
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustom();
                    }
                  }}
                  aria-invalid={draftErrors.name ? true : undefined}
                  className={FIELD}
                />
                {draftErrors.name && (
                  <span role="alert" className="text-xs font-normal text-coral-text">
                    {draftErrors.name}
                  </span>
                )}
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <MoneyField
                  label="Mỗi tháng"
                  value={draft.amount}
                  error={draftErrors.amount}
                  onChange={(v) => setDraft({ ...draft, amount: v })}
                />
                <DayField label="Ngày trả" value={draft.day} onChange={(d) => setDraft({ ...draft, day: d })} />
                <label className="flex flex-col gap-2 text-sm font-medium text-ink">
                  Loại
                  <select
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value as CustomSubscriptionCategory })}
                    className={FIELD}
                  >
                    {CUSTOM_CATEGORIES.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={addCustom} className="btn btn-secondary min-h-11">
                  Thêm khoản
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(null);
                    setDraftTouched(false);
                  }}
                  className="btn-text inline-flex min-h-11 items-center px-2 text-sm"
                >
                  Thôi
                </button>
              </div>
            </div>
          ) : (
            form.custom.length < MAX_CUSTOM && (
              <button
                type="button"
                onClick={() => setDraft({ ...EMPTY_CUSTOM })}
                className="btn btn-secondary min-h-11 w-full gap-2 sm:w-fit"
              >
                <Icon name="plus" size={16} />
                Thêm khoản khác
              </button>
            )
          )}
        </fieldset>

        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
          <input type="checkbox" checked={form.cooks} onChange={(e) => set("cooks", e.target.checked)} />
          Tự nấu ăn (đi chợ mỗi tuần)
        </label>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-coral-soft px-4 py-3 text-sm text-coral-text">
            <Icon name="alert" size={16} className="mt-0.5" />
            Momchi chưa tạo được hồ sơ: {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full sm:w-fit">
          {busy ? "Momchi đang dựng lịch sử chi tiêu…" : submitLabel}
        </button>
        <p className="text-xs text-muted">{note}</p>
      </form>
    </section>
  );
}
