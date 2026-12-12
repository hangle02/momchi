// Nháp màn /start (tài khoản thật kể về thu chi): lưu mỗi lần sửa để tải lại trang, đổi đường
// link, đăng xuất rồi vào lại vẫn còn những gì đã nhập. Gửi hồ sơ xong thì xóa. Thuần, dễ test.
import type { ProfileForm } from "../components/onboarding/CreateProfile";
import type { Answers } from "./followUp";
import type { KeyValueStorage } from "./session";

export interface StartDraft {
  form: ProfileForm;
  answers: Answers;
  /** Lúc lưu (ms); nháp quá MAX_AGE_MS thì bỏ. */
  saved_at: number;
}

/** Giữ nháp tối đa 7 ngày: đủ cho người bỏ dở rồi quay lại, không giữ mãi số liệu thu chi. */
export const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

const KEY = (user: string) => `momchi:start-draft:${user}`;

type Store = KeyValueStorage & { removeItem?(key: string): void };

function localStore(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadStartDraft(
  user: string,
  now: number = Date.now(),
  storage: Store | null = localStore(),
): StartDraft | null {
  try {
    const raw = storage?.getItem(KEY(user));
    if (!raw) return null;
    const d = JSON.parse(raw) as StartDraft;
    const ok =
      d && typeof d.form === "object" && d.form !== null && Array.isArray(d.form.extras) &&
      typeof d.saved_at === "number" && now - d.saved_at <= MAX_AGE_MS;
    if (!ok) {
      storage?.removeItem?.(KEY(user));
      return null;
    }
    return { ...d, answers: d.answers && typeof d.answers === "object" ? d.answers : {} };
  } catch {
    return null;
  }
}

export function saveStartDraft(
  user: string,
  form: ProfileForm,
  answers: Answers,
  now: number = Date.now(),
  storage: Store | null = localStore(),
): void {
  try {
    storage?.setItem(KEY(user), JSON.stringify({ form, answers, saved_at: now }));
  } catch {
    /* hết chỗ / private mode: nháp chỉ sống trong trang */
  }
}

export function clearStartDraft(user: string, storage: Store | null = localStore()): void {
  try {
    storage?.removeItem?.(KEY(user));
  } catch {
    /* bỏ qua */
  }
}
