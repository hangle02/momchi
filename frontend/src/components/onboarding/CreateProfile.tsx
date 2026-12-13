import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../lib/api";
import { apiDetailLines, apiStatus } from "../../lib/errors";
import { formatVND } from "../../lib/format";
import type {
  AgeBand,
  CohortPrior,
  CohortQuery,
  CustomSubscription,
  CustomSubscriptionCategory,
  ExtraIncome,
  ExtraIncomeKind,
  IncomeKind,
  Occupation,
  ProfileSpec,
  Region,
} from "../../lib/types";
import { FIELD } from "../ui/fields";
import { useMoneyInput } from "../ui/useMoneyInput";
import Icon from "../ui/icons";

const VND = new Intl.NumberFormat("vi-VN");

export interface ProfileForm {
  income_kind: IncomeKind;
  monthly_income: string;
  /** Thất thường / dồn cục: tháng ít nhất và nhiều nhất (thay cho monthly_income). */
  income_min: string;
  income_max: string;
  income_day: number;
  /** Nguồn thu thêm ngoài nguồn chính (VD bố mẹ gửi, làm thêm), tối đa MAX_EXTRAS. */
  extras: ExtraRow[];
  rent: string;
  rent_day: number;
  daily_spend: string;
  subscriptions: string[];
  /** Khoản có sẵn người dùng đã sửa (giá, ngày, tên…): id → khoản; gửi lên như khoản tự thêm. */
  edited: Record<string, CustomSubscription>;
  custom: CustomSubscription[];
  cooks: boolean;
  balance: string;
  /** Câu hỏi nhóm, không bắt buộc (null = chưa trả lời). */
  region: Region | null;
  age_band: AgeBand | null;
  occupation: Occupation | null;
}

export const DEFAULT_FORM: ProfileForm = {
  income_kind: "fixed",
  monthly_income: "10.000.000",
  income_min: "",
  income_max: "",
  income_day: 5,
  extras: [],
  rent: "3.000.000",
  rent_day: 5,
  daily_spend: "120.000",
  subscriptions: ["netflix"],
  edited: {},
  custom: [],
  cooks: false,
  balance: "3.000.000",
  region: null,
  age_band: null,
  occupation: null,
};

/** Form trống cho tài khoản thật: không điền sẵn số của hồ sơ demo. */
export const EMPTY_FORM: ProfileForm = {
  income_kind: "fixed",
  monthly_income: "",
  income_min: "",
  income_max: "",
  income_day: 5,
  extras: [],
  rent: "",
  rent_day: 5,
  daily_spend: "",
  subscriptions: [],
  edited: {},
  custom: [],
  cooks: false,
  balance: "",
  region: null,
  age_band: null,
  occupation: null,
};

type MoneyKey = "monthly_income" | "rent" | "daily_spend" | "balance";

/** Một dòng nguồn thu thêm trong form (tiền còn là chữ người dùng gõ). */
export interface ExtraRow {
  kind: ExtraIncomeKind;
  /** Tên tự đặt, chỉ dùng khi kind là "khac". */
  label: string;
  amount: string;
  day: number;
}

/** Tên hiển thị trùng backend. */
export const EXTRA_KINDS: [ExtraIncomeKind, string][] = [
  ["gia_dinh", "Bố mẹ gửi"],
  ["lam_them", "Làm thêm"],
  ["cho_thue", "Cho thuê"],
  ["khac", "Khác"],
];
export const MAX_EXTRAS = 3;
export const EXTRA_LIMITS = { min: 100_000, max: 100_000_000, labelMax: 30 };
export const EMPTY_EXTRA: ExtraRow = { kind: "gia_dinh", label: "", amount: "", day: 1 };

/** Tên một nguồn thu thêm: "Bố mẹ gửi", "Làm thêm", "Cho thuê", tên tự đặt hoặc "Khoản khác". */
export function extraName(x: { kind: ExtraIncomeKind; label?: string | null }): string {
  if (x.kind === "khac") return x.label?.trim() || "Khoản khác";
  return EXTRA_KINDS.find(([k]) => k === x.kind)?.[1] ?? "Khoản khác";
}

/** Dòng trong form → dạng gửi backend: tiền làm tròn xuống nghìn; tên chỉ gửi cho "Khác" và khi có chữ. */
export function toExtraIncome(r: ExtraRow): ExtraIncome {
  const out: ExtraIncome = { kind: r.kind, amount: Math.floor((moneyValue(r.amount) ?? 0) / 1000) * 1000, day: r.day };
  const label = r.label.trim().replace(/\s+/g, " ").slice(0, EXTRA_LIMITS.labelMax);
  if (r.kind === "khac" && label) out.label = label;
  return out;
}

/** Thêm một dòng nguồn thu thêm (đủ MAX_EXTRAS thì giữ nguyên). */
export function addExtraRow(f: ProfileForm): ProfileForm {
  return f.extras.length >= MAX_EXTRAS ? f : { ...f, extras: [...f.extras, { ...EMPTY_EXTRA }] };
}

/** Bỏ dòng nguồn thu thêm thứ i. */
export function removeExtraRow(f: ProfileForm, i: number): ProfileForm {
  return { ...f, extras: f.extras.filter((_, j) => j !== i) };
}

/** Thu nhập thất thường / dồn cục hỏi theo khoảng "tháng ít nhất – tháng nhiều nhất". */
export function hasRange(f: ProfileForm): boolean {
  return f.income_kind !== "fixed";
}

/** Nguồn thu chính mỗi tháng: lương cố định thì số đã nhập, có khoảng thì trung bình hai đầu
 *  (làm tròn nghìn, như backend); thiếu một đầu thì 0. */
export function mainIncome(f: ProfileForm): number {
  if (!hasRange(f)) return moneyValue(f.monthly_income) ?? 0;
  const lo = moneyValue(f.income_min ?? "");
  const hi = moneyValue(f.income_max ?? "");
  if (lo == null || hi == null) return 0;
  return Math.floor((lo + hi) / 2 / 1000) * 1000;
}

/** Tổng thu mỗi tháng = nguồn chính + các nguồn thu thêm (ô trống tính 0). */
export function totalIncome(f: ProfileForm): number {
  return mainIncome(f) + f.extras.reduce((sum, r) => sum + toExtraIncome(r).amount, 0);
}

/** Tổng để hiện dưới danh sách: chỉ khi nguồn chính và mọi dòng thu thêm đều hợp lệ, không thì null. */
export function shownTotal(f: ProfileForm): number | null {
  const e = validateForm(f);
  if (e.monthly_income || e.income_min || e.income_max || f.extras.some((_, i) => e[`extra_${i}`])) return null;
  return totalIncome(f);
}

/** Giới hạn trùng backend. */
export const LIMITS: Record<MoneyKey, { min: number; max: number; label: string }> = {
  monthly_income: { min: 1_000_000, max: 200_000_000, label: "Thu nhập mỗi tháng" },
  rent: { min: 0, max: 100_000_000, label: "Tiền nhà" },
  daily_spend: { min: 20_000, max: 2_000_000, label: "Chi tiêu mỗi ngày" },
  balance: { min: 0, max: 500_000_000, label: "Tiền đang có trong ví" },
};

/** Khoản có sẵn. Tiền, ngày, loại trùng `SUBSCRIPTIONS` ở backend/app/store/synth.py (đổi thì sửa cả hai). */
export const SUBS: { id: string; item: CustomSubscription }[] = [
  { id: "netflix", item: { name: "Netflix", amount: 108_000, day: 15, category: "dang_ky" } },
  { id: "spotify", item: { name: "Spotify", amount: 59_000, day: 22, category: "dang_ky" } },
  { id: "youtube", item: { name: "YouTube Premium", amount: 79_000, day: 18, category: "dang_ky" } },
  { id: "icloud", item: { name: "iCloud", amount: 19_000, day: 20, category: "dang_ky" } },
  { id: "gym", item: { name: "Phòng gym", amount: 500_000, day: 1, category: "suc_khoe" } },
  { id: "internet", item: { name: "Internet", amount: 220_000, day: 14, category: "hoa_don" } },
];
const PRESET = new Map(SUBS.map((s) => [s.id, s.item]));

/** Khoản đang dùng của một khoản có sẵn: bản đã sửa, không thì mặc định. */
export function presetItem(f: ProfileForm, id: string): CustomSubscription {
  return f.edited[id] ?? PRESET.get(id)!;
}

/** Số khoản sẽ gửi lên dạng tự thêm (khoản có sẵn đã sửa + khoản tự thêm); backend giới hạn MAX_CUSTOM. */
export function customCount(f: ProfileForm): number {
  return f.subscriptions.filter((id) => f.edited[id]).length + f.custom.length;
}

/** Ai đang được sửa trong form khoản trả hằng tháng. */
export type DraftTarget = { kind: "new" } | { kind: "preset"; id: string } | { kind: "custom"; name: string };

/** Mọi khoản đang hiện trong danh sách, trừ khoản đang sửa: để kiểm tra trùng tên. */
export function otherItems(f: ProfileForm, target: DraftTarget): CustomSubscription[] {
  const presets = f.subscriptions
    .filter((id) => !(target.kind === "preset" && target.id === id))
    .map((id) => presetItem(f, id));
  const custom = f.custom.filter((c) => !(target.kind === "custom" && target.name === c.name));
  return [...presets, ...custom];
}

/** Lưu khoản vừa nhập / sửa vào form. Khoản có sẵn sửa về đúng mặc định thì thôi coi là đã sửa. */
export function saveDraft(f: ProfileForm, target: DraftTarget, d: CustomDraft): ProfileForm {
  const item = toCustom(d);
  if (target.kind === "preset") {
    const def = PRESET.get(target.id)!;
    const same =
      def.name === item.name && def.amount === item.amount && def.day === item.day && def.category === item.category;
    const edited = { ...f.edited };
    if (same) delete edited[target.id];
    else edited[target.id] = item;
    return { ...f, edited };
  }
  if (target.kind === "custom") {
    return { ...f, custom: f.custom.map((c) => (c.name === target.name ? item : c)) };
  }
  return { ...f, custom: [...f.custom, item] };
}

/** Khoản → bản nháp để sửa. */
export function toDraft(c: CustomSubscription): CustomDraft {
  return { name: c.name, amount: VND.format(c.amount), day: c.day, category: c.category };
}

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
  { id: "variable", label: "Thất thường", hint: "Có khoản chính, số tiền lên xuống mỗi tháng." },
  { id: "lump", label: "Dồn cục", hint: "Nhận theo dự án, vài khoản lớn không cố định." },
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

export type FormErrors = Partial<Record<MoneyKey | "income_min" | "income_max" | `extra_${number}`, string>>;

/** Lỗi (tiếng Việt) theo từng ô tiền; ô hợp lệ thì không có khóa. Nguồn thu thêm thứ i: khóa `extra_i`. */
export function validateForm(f: ProfileForm): FormErrors {
  const errors: FormErrors = {};
  (Object.keys(LIMITS) as MoneyKey[]).forEach((k) => {
    if (k === "monthly_income" && hasRange(f)) return; // hỏi theo khoảng, kiểm tra bên dưới
    const { min, max, label } = LIMITS[k];
    const v = moneyValue(f[k]);
    if (v == null) errors[k] = `${label} đang để trống, bạn nhập giúp Momchi nha.`;
    else if (v < min || v > max)
      errors[k] = `${label} nên từ ${VND.format(min)} đ đến ${VND.format(max)} đ nha.`;
  });
  if (hasRange(f)) {
    const lo = moneyValue(f.income_min ?? "");
    const hi = moneyValue(f.income_max ?? "");
    const top = LIMITS.monthly_income.max;
    if (lo == null) errors.income_min = "Tháng ít nhất bạn nhận khoảng bao nhiêu? Bạn nhập giúp Momchi nha.";
    else if (lo > top) errors.income_min = `Tháng ít nhất nên tới ${VND.format(top)} đ thôi nha.`;
    if (hi == null) errors.income_max = "Tháng nhiều nhất bạn nhận khoảng bao nhiêu? Bạn nhập giúp Momchi nha.";
    else if (hi > top) errors.income_max = `Tháng nhiều nhất nên tới ${VND.format(top)} đ thôi nha.`;
    else if (lo != null && hi < lo) errors.income_max = "Tháng nhiều nhất cần lớn hơn hoặc bằng tháng ít nhất nha.";
    else if (lo != null && mainIncome(f) < LIMITS.monthly_income.min)
      errors.income_max = `Trung bình mỗi tháng cần từ ${VND.format(LIMITS.monthly_income.min)} đ nha.`;
  }
  f.extras.forEach((r, i) => {
    const v = moneyValue(r.amount);
    const { min, max } = EXTRA_LIMITS;
    if (v == null || v < min) errors[`extra_${i}`] = `Nguồn thu thêm ${i + 1}: điền số tiền mỗi tháng (từ ${VND.format(min)} đ).`;
    else if (v > max) errors[`extra_${i}`] = `Nguồn thu thêm ${i + 1}: tối đa ${VND.format(max)} đ mỗi tháng nha.`;
  });
  return errors;
}

export function toSpec(f: ProfileForm): ProfileSpec {
  return {
    income_kind: f.income_kind,
    monthly_income: mainIncome(f),
    ...(hasRange(f)
      ? { income_min: moneyValue(f.income_min) ?? 0, income_max: moneyValue(f.income_max) ?? 0 }
      : {}),
    income_day: f.income_day,
    // Không có nguồn thu thêm thì bỏ hẳn trường: payload cũ giữ nguyên.
    ...(f.extras.length > 0 ? { extra_incomes: f.extras.map(toExtraIncome) } : {}),
    rent: moneyValue(f.rent) ?? 0,
    rent_day: f.rent_day,
    daily_spend: moneyValue(f.daily_spend) ?? 0,
    // Khoản có sẵn chưa sửa gửi theo mã; đã sửa thì gửi như khoản tự thêm (đúng tiền, ngày người dùng nhập).
    subscriptions: f.subscriptions.filter((id) => !f.edited[id]),
    custom_subscriptions: [...f.subscriptions.filter((id) => f.edited[id]).map((id) => f.edited[id]), ...f.custom],
    cooks: f.cooks,
    balance: moneyValue(f.balance) ?? 0,
    // Câu hỏi nhóm: chỉ gửi khi đã trả lời, không thì payload giữ nguyên như cũ.
    ...(f.region ? { region: f.region } : {}),
    ...(f.age_band ? { age_band: f.age_band } : {}),
    ...(f.occupation ? { occupation: f.occupation } : {}),
  };
}

export const REGION_OPTIONS: { id: Region; label: string }[] = [
  { id: "ha_noi", label: "Hà Nội" },
  { id: "tp_hcm", label: "TP.HCM" },
  { id: "thanh_thi", label: "Thành phố, thị xã khác" },
  { id: "nong_thon", label: "Nông thôn" },
];

export const AGE_OPTIONS: { id: AgeBand; label: string }[] = [
  { id: "duoi_23", label: "Dưới 23" },
  { id: "23_30", label: "23–30" },
  { id: "31_45", label: "31–45" },
  { id: "tren_45", label: "Trên 45" },
];

export const OCCUPATION_OPTIONS: { id: Occupation; label: string }[] = [
  { id: "sinh_vien", label: "Đi học" },
  { id: "van_phong", label: "Văn phòng" },
  { id: "cong_nhan", label: "Công nhân, lao động" },
  { id: "tu_do", label: "Tự do, freelancer" },
  { id: "kinh_doanh", label: "Buôn bán, kinh doanh" },
  { id: "khac", label: "Khác" },
];

/** Câu hỏi gửi /benchmarks/suggest; null khi chưa có thu nhập hoặc chưa trả lời câu nhóm nào. */
export function cohortQuery(f: ProfileForm): CohortQuery | null {
  const income = totalIncome(f);
  if (income <= 0 || !(f.region || f.age_band || f.occupation)) return null;
  const subs = f.subscriptions.reduce((sum, id) => sum + presetItem(f, id).amount, 0);
  const custom = f.custom.reduce((sum, c) => sum + c.amount, 0);
  return {
    monthly_income: income,
    rent: moneyValue(f.rent) ?? 0,
    fixed_monthly: subs + custom,
    region: f.region,
    age_band: f.age_band,
    occupation: f.occupation,
  };
}

const REGION_PHRASE: Record<Region, string> = {
  ha_noi: "ở Hà Nội",
  tp_hcm: "ở TP.HCM",
  thanh_thi: "ở thành phố",
  nong_thon: "ở nông thôn",
};
const OCCUPATION_PHRASE: Record<Occupation, string | null> = {
  sinh_vien: "đang đi học",
  van_phong: "làm văn phòng",
  cong_nhan: "làm công nhân",
  tu_do: "làm tự do",
  kinh_doanh: "buôn bán",
  khac: null,
};
const AGE_PHRASE: Record<AgeBand, string> = {
  duoi_23: "dưới 23 tuổi",
  "23_30": "23–30 tuổi",
  "31_45": "31–45 tuổi",
  tren_45: "trên 45 tuổi",
};

/** Câu giải thích gợi ý, VD "Người ở Hà Nội, làm văn phòng, 23–30 tuổi có thu nhập như bạn thường chi khoảng 160.000 đ mỗi ngày."
 *  Bị chặn theo tiền nhà, khoản cố định của bạn (`capped`): nói số của nhóm, rồi nói riêng số Momchi gợi ý. */
export function suggestionText(p: CohortPrior, f: ProfileForm): string {
  const parts = [
    f.region ? REGION_PHRASE[f.region] : null,
    f.occupation ? OCCUPATION_PHRASE[f.occupation] : null,
    f.age_band ? AGE_PHRASE[f.age_band] : null,
  ].filter((x): x is string => !!x);
  const who = parts.length > 0 ? `Người ${parts.join(", ")}` : "Người";
  const group = `${who} có thu nhập như bạn thường chi khoảng ${formatVND(p.cohort_daily)} mỗi ngày.`;
  if (!p.capped) return group;
  return `${group} Sau tiền nhà và các khoản trả hằng tháng của bạn, Momchi gợi ý ${formatVND(p.daily_spend)}.`;
}

/** Hỏi gợi ý cho form; null khi không đủ dữ liệu, lỗi, hoặc `isStale()` báo kết quả đã cũ (form đã đổi). */
export async function loadSuggestion(f: ProfileForm, isStale: () => boolean = () => false): Promise<CohortPrior | null> {
  const q = cohortQuery(f);
  if (!q) return null;
  try {
    const p = await api.suggestDaily(q);
    return isStale() ? null : p;
  } catch {
    return null;
  }
}

/** Nút "Dùng số này" chỉ hiện khi ô chi tiêu mỗi ngày chưa bằng số gợi ý. */
export function canUseSuggestion(f: ProfileForm, p: CohortPrior): boolean {
  return moneyValue(f.daily_spend) !== p.daily_spend;
}

/** Điền số gợi ý vào ô chi tiêu mỗi ngày (chỉ gọi khi người dùng bấm). */
export function applySuggestion(f: ProfileForm, p: CohortPrior): ProfileForm {
  return { ...f, daily_spend: formatMoneyInput(String(p.daily_spend)) };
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
  placeholder,
  onChange,
}: {
  label: string;
  note?: string;
  value: string;
  error?: string;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  const money = useMoneyInput(onChange);
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-ink">
      {label}
      <input
        inputMode="numeric"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={money.onChange}
        aria-invalid={error ? true : undefined}
        className={`${FIELD} tabular`}
      />
      {!error && money.hint}
      {note && !error && !money.rejected && <span className="text-xs font-normal text-muted">{note}</span>}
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
  /** Giá trị ban đầu của form (tài khoản thật dùng EMPTY_FORM); mặc định DEFAULT_FORM. */
  initial?: ProfileForm;
  /** Gọi mỗi lần form đổi (VD lưu nháp ở /start). */
  onFormChange?: (form: ProfileForm) => void;
}

/** Form câu hỏi về thu chi: backend dựng 6 tháng giao dịch giả lập theo câu trả lời. */
export default function CreateProfile({
  submit: send,
  title = "Kể Momchi nghe về bạn",
  submitLabel = "Bắt đầu",
  note = "Momchi tạo 6 tháng giao dịch giả lập theo các câu trả lời này.",
  initial = DEFAULT_FORM,
  onFormChange,
}: CreateProfileProps) {
  const [form, setForm] = useState<ProfileForm>(initial);
  const onFormChangeRef = useRef(onFormChange);
  onFormChangeRef.current = onFormChange;
  const firstForm = useRef(true);
  useEffect(() => {
    if (firstForm.current) {
      firstForm.current = false;
      return;
    }
    onFormChangeRef.current?.(form);
  }, [form]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CustomDraft | null>(null);
  const [target, setTarget] = useState<DraftTarget>({ kind: "new" });
  const [draftTouched, setDraftTouched] = useState(false);

  const set = <K extends keyof ProfileForm>(k: K, v: ProfileForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Nguồn thu thêm: thêm dòng thì đưa focus vào dòng mới, xóa dòng thì đưa về nút thêm.
  const uid = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const firstControls = useRef<(HTMLButtonElement | null)[]>([]);
  const pendingFocus = useRef<number | "add" | null>(null);
  useEffect(() => {
    const p = pendingFocus.current;
    if (p == null) return;
    pendingFocus.current = null;
    if (p === "add") addRef.current?.focus();
    else firstControls.current[p]?.focus();
  }, [form.extras.length]);
  const addExtra = () => {
    if (form.extras.length >= MAX_EXTRAS) return;
    pendingFocus.current = form.extras.length;
    setForm(addExtraRow);
  };
  const removeExtra = (i: number) => {
    pendingFocus.current = "add";
    setForm((f) => removeExtraRow(f, i));
  };
  const updateExtra = (i: number, patch: Partial<ExtraRow>) =>
    setForm((f) => ({ ...f, extras: f.extras.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));

  // Gợi ý mức chi theo nhóm: hỏi sau khi ngừng gõ ~400ms; bỏ kết quả cũ và lỗi (chỉ ẩn dòng gợi ý).
  const [suggestion, setSuggestion] = useState<CohortPrior | null>(null);
  const queryKey = JSON.stringify(cohortQuery(form));
  const formRef = useRef(form);
  formRef.current = form;
  useEffect(() => {
    setSuggestion(null); // câu trả lời đổi thì gợi ý cũ không còn đúng
    if (queryKey === "null") return;
    let stale = false;
    const timer = setTimeout(() => {
      void loadSuggestion(formRef.current, () => stale).then((p) => {
        if (!stale) setSuggestion(p);
      });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [queryKey]);
  const errors = touched ? validateForm(form) : {};
  const show = visibleDays(form);
  const total = form.extras.length > 0 ? shownTotal(form) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(validateForm(form)).length > 0) return;
    // Khoản đang nhập dở mà chưa bấm "Thêm khoản": thêm luôn, sai thì dừng để sửa.
    let toSend = form;
    if (draft && (draft.name.trim() || draft.amount)) {
      setDraftTouched(true);
      if (Object.keys(draftCheck(draft)).length > 0) return;
      toSend = saveDraft(form, target, draft);
      setForm(toSend);
      closeDraft();
    }
    setBusy(true);
    setError(null);
    try {
      await send(toSpec(toSend));
    } catch (err) {
      setError(createErrorText(err));
    } finally {
      // Form có thể vẫn còn (VD /start giữ form khi sang bước câu hỏi thêm): mở lại nút.
      setBusy(false);
    }
  };

  // Sửa một khoản có sẵn lần đầu cũng thành khoản tự thêm: chặn nếu đã đủ MAX_CUSTOM.
  const draftCheck = (d: CustomDraft) => {
    const errors = validateCustom(d, otherItems(form, target));
    const grows = target.kind === "new" || (target.kind === "preset" && !form.edited[target.id]);
    if (!errors.name && grows && customCount(form) >= MAX_CUSTOM)
      errors.name = `Momchi nhận tối đa ${MAX_CUSTOM} khoản tự thêm hoặc đã sửa nha.`;
    return errors;
  };
  const draftErrors = draft && draftTouched ? draftCheck(draft) : {};
  const closeDraft = () => {
    setDraft(null);
    setTarget({ kind: "new" });
    setDraftTouched(false);
  };
  const openDraft = (t: DraftTarget, d: CustomDraft) => {
    setTarget(t);
    setDraft(d);
    setDraftTouched(false);
  };
  const saveCurrent = () => {
    if (!draft) return;
    setDraftTouched(true);
    if (Object.keys(draftCheck(draft)).length > 0) return;
    setForm((f) => saveDraft(f, target, draft));
    closeDraft();
  };
  const categoryLabel = (c: CustomSubscriptionCategory) => CUSTOM_CATEGORIES.find(([id]) => id === c)?.[1] ?? "";

  const removePreset = (id: string) => {
    setForm((f) => {
      const edited = { ...f.edited };
      delete edited[id];
      return { ...f, subscriptions: f.subscriptions.filter((s) => s !== id), edited };
    });
    if (target.kind === "preset" && target.id === id) closeDraft();
  };
  const toggleSub = (id: string) =>
    form.subscriptions.includes(id) ? removePreset(id) : set("subscriptions", [...form.subscriptions, id]);

  const isEditing = (t: DraftTarget) =>
    draft !== null &&
    t.kind === target.kind &&
    (t.kind === "new" ||
      (t.kind === "preset" && target.kind === "preset" && t.id === target.id) ||
      (t.kind === "custom" && target.kind === "custom" && t.name === target.name));

  const rows: { key: string; item: CustomSubscription; t: DraftTarget }[] = [
    ...SUBS.filter((s) => form.subscriptions.includes(s.id)).map((s) => ({
      key: `p:${s.id}`,
      item: presetItem(form, s.id),
      t: { kind: "preset", id: s.id } as DraftTarget,
    })),
    ...form.custom.map((c) => ({ key: `c:${c.name}`, item: c, t: { kind: "custom", name: c.name } as DraftTarget })),
  ];

  const editor = (d: CustomDraft, saveLabel: string) => (
    <div className="well flex flex-col gap-3" role="group" aria-label={target.kind === "new" ? "Thêm khoản trả hằng tháng" : `Sửa khoản ${d.name}`}>
      <label className="flex flex-col gap-2 text-sm font-medium text-ink">
        Tên khoản
        <input
          value={d.name}
          maxLength={CUSTOM_LIMITS.nameMax + 10}
          placeholder="VD: Học tiếng Anh"
          onChange={(e) => setDraft({ ...d, name: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              saveCurrent();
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
        <MoneyField label="Mỗi tháng" value={d.amount} error={draftErrors.amount} onChange={(v) => setDraft({ ...d, amount: v })} />
        <DayField label="Ngày trả" value={d.day} onChange={(day) => setDraft({ ...d, day })} />
        <label className="flex flex-col gap-2 text-sm font-medium text-ink">
          Loại
          <select
            value={d.category}
            onChange={(e) => setDraft({ ...d, category: e.target.value as CustomSubscriptionCategory })}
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
        <button type="button" onClick={saveCurrent} className="btn btn-secondary min-h-11">
          {saveLabel}
        </button>
        <button type="button" onClick={closeDraft} className="btn-text inline-flex min-h-11 items-center px-2 text-sm">
          Thôi
        </button>
      </div>
    </div>
  );

  return (
    <section aria-labelledby="create-profile-title" className="card flex flex-col gap-5">
      <h2 id="create-profile-title" className="card-title">
        {title}
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-ink">Nguồn thu chính</legend>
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
          {hasRange(form) ? (
            <>
              <MoneyField
                label="Tháng ít nhất"
                placeholder="VD 4.000.000"
                value={form.income_min}
                error={errors.income_min}
                onChange={(v) => set("income_min", v)}
              />
              <MoneyField
                label="Tháng nhiều nhất"
                placeholder="VD 9.000.000"
                note="Thu nhập lên xuống thì nhập khoảng, Momchi tính theo cả tháng ít lẫn tháng nhiều."
                value={form.income_max}
                error={errors.income_max}
                onChange={(v) => set("income_max", v)}
              />
            </>
          ) : (
            <MoneyField
              label="Mỗi tháng khoảng"
              placeholder="VD 10.000.000"
              value={form.monthly_income}
              error={errors.monthly_income}
              onChange={(v) => set("monthly_income", v)}
            />
          )}
          {show.income && (
            <DayField
              label={form.income_kind === "variable" ? "Ngày nhận khoản chính" : "Ngày nhận"}
              value={form.income_day}
              onChange={(d) => set("income_day", d)}
            />
          )}
        </div>

        <fieldset className="min-w-0">
          <legend className="sr-only">Nguồn thu thêm</legend>
          <div className="flex flex-col gap-2">
          {form.extras.length > 0 && (
            <ul className="flex flex-col" aria-label="Nguồn thu thêm của bạn">
              {form.extras.map((r, i) => {
                const err = errors[`extra_${i}`];
                const name = `Nguồn thu thêm ${i + 1}`;
                const nameId = `${uid}-extra-${i}`;
                return (
                  <li
                    key={i}
                    role="group"
                    aria-labelledby={nameId}
                    className="flex flex-col gap-3 border-t border-rule py-3 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span id={nameId} className="text-sm font-medium text-ink">{name}</span>
                      <button
                        type="button"
                        onClick={() => removeExtra(i)}
                        aria-label={`Xóa ${name}`}
                        className="btn-text inline-flex min-h-11 items-center px-2 text-sm"
                      >
                        Xóa
                      </button>
                    </div>
                    <div role="group" aria-label={`Loại của ${name}`} className="flex flex-wrap gap-2">
                      {EXTRA_KINDS.map(([k, label], ki) => (
                        <button
                          key={k}
                          type="button"
                          ref={ki === 0 ? (el) => void (firstControls.current[i] = el) : undefined}
                          aria-pressed={r.kind === k}
                          onClick={() => updateExtra(i, { kind: k })}
                          className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${
                            r.kind === k ? "border-brand-text bg-surface font-semibold text-ink" : "border-control text-muted"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {r.kind === "khac" && (
                        <label className="flex flex-col gap-2 text-sm font-medium text-ink sm:col-span-2">
                          Tên khoản
                          <input
                            value={r.label}
                            maxLength={EXTRA_LIMITS.labelMax}
                            placeholder="VD: Học bổng"
                            autoComplete="off"
                            onChange={(e) => updateExtra(i, { label: e.target.value })}
                            className={FIELD}
                          />
                        </label>
                      )}
                      <MoneyField
                        label="Mỗi tháng"
                        placeholder="VD 2.000.000"
                        value={r.amount}
                        error={err}
                        onChange={(v) => updateExtra(i, { amount: v })}
                      />
                      <DayField label="Ngày nhận" value={r.day} onChange={(day) => updateExtra(i, { day })} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {form.extras.length < MAX_EXTRAS && (
            <button
              ref={addRef}
              type="button"
              onClick={addExtra}
              className="btn-text inline-flex min-h-11 w-fit items-center px-2 text-sm"
            >
              + Thêm nguồn thu khác
            </button>
          )}
          {form.extras.length > 0 && total != null && (
            <p className="text-xs text-muted">
              Tổng thu mỗi tháng khoảng <span className="tabular">{formatVND(total)}</span>
            </p>
          )}
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="mb-1 text-sm font-medium text-ink">Về bạn</legend>
          <div className="flex flex-col gap-3">
          <p className="text-xs text-muted">Không bắt buộc. Momchi dùng để gợi ý mức chi theo số liệu Cục Thống kê.</p>
          {(
            [
              ["Bạn đang sống ở đâu?", "region", REGION_OPTIONS],
              ["Bạn bao nhiêu tuổi?", "age_band", AGE_OPTIONS],
              ["Bạn đang làm gì?", "occupation", OCCUPATION_OPTIONS],
            ] as const
          ).map(([label, key, options]) => (
            <div key={key} className="flex flex-col gap-2">
              <span className="text-sm text-ink">{label}</span>
              <div role="group" aria-label={label} className="flex flex-wrap gap-2">
                {options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={form[key] === o.id}
                    onClick={() => set(key, (form[key] === o.id ? null : o.id) as never)}
                    className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${
                      form[key] === o.id ? "border-brand-text bg-surface font-semibold text-ink" : "border-control text-muted"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField
            label="Tiền nhà mỗi tháng"
            note="Để 0 nếu ở cùng gia đình."
            placeholder="VD 0 hoặc 3.000.000"
            value={form.rent}
            error={errors.rent}
            onChange={(v) => set("rent", v)}
          />
          {show.rent && <DayField label="Ngày đóng" value={form.rent_day} onChange={(d) => set("rent_day", d)} />}
          <div className="flex flex-col gap-1">
            <MoneyField
              label="Chi tiêu mỗi ngày khoảng"
              placeholder="VD 150.000"
              value={form.daily_spend}
              error={errors.daily_spend}
              onChange={(v) => set("daily_spend", v)}
            />
            {suggestion && (
              <>
                <p className="text-xs text-muted">{suggestionText(suggestion, form)}</p>
                {canUseSuggestion(form, suggestion) && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => applySuggestion(f, suggestion))}
                    className="btn-text inline-flex min-h-11 w-fit items-center px-2 text-sm"
                  >
                    Dùng số này
                  </button>
                )}
              </>
            )}
          </div>
          <MoneyField
            label="Tiền đang có trong ví"
            note="Duyệt kế hoạch xong, Momchi chia số này vào các Quỹ."
            placeholder="VD 2.000.000"
            value={form.balance}
            error={errors.balance}
            onChange={(v) => set("balance", v)}
          />
        </div>

        <fieldset className="min-w-0">
          <legend className="mb-1 text-sm font-medium text-ink">Khoản trả hằng tháng</legend>
          <div className="flex flex-col gap-2">
          <p className="text-xs text-muted">Tick khoản bạn đang trả, bấm Sửa để chỉnh giá và ngày.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SUBS.map(({ id, item }) => (
              <label key={id} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={form.subscriptions.includes(id)} onChange={() => toggleSub(id)} />
                {item.name}
              </label>
            ))}
          </div>

          {rows.length > 0 && (
            <ul className="flex flex-col" aria-label="Khoản trả hằng tháng của bạn">
              {rows.map(({ key, item, t }) =>
                isEditing(t) && draft ? (
                  <li key={key} className="border-t border-rule py-2 first:border-t-0">
                    {editor(draft, "Lưu")}
                  </li>
                ) : (
                  <li key={key} className="flex min-h-11 items-center justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium text-ink">{item.name}</span>
                      <span className="text-xs text-muted">
                        <span className="tabular">{VND.format(item.amount)} đ</span> · ngày {item.day} · {categoryLabel(item.category)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openDraft(t, toDraft(item))}
                        aria-label={`Sửa khoản ${item.name}`}
                        className="btn-text inline-flex min-h-11 items-center px-2 text-sm"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          t.kind === "preset"
                            ? removePreset(t.id)
                            : set("custom", form.custom.filter((x) => x.name !== item.name))
                        }
                        aria-label={`Bỏ khoản ${item.name}`}
                        className="btn-text inline-flex min-h-11 items-center px-2 text-sm"
                      >
                        Bỏ
                      </button>
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}

          {draft && target.kind === "new"
            ? editor(draft, "Thêm khoản")
            : !draft &&
              customCount(form) < MAX_CUSTOM && (
                <button
                  type="button"
                  onClick={() => openDraft({ kind: "new" }, { ...EMPTY_CUSTOM })}
                  className="btn btn-secondary min-h-11 w-full gap-2 sm:w-fit"
                >
                  <Icon name="plus" size={16} />
                  Thêm khoản khác
                </button>
              )}
          </div>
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
