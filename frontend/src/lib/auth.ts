// Trạng thái đăng nhập (docs/accounts-spec.md §3.1). Hàm thuần, storage tiêm được như `session.ts`.
// localStorage `momchi:auth` = { token, account: AccountView }. Token gửi qua `Authorization: Bearer`.
import { api } from "./api";
import type { KeyValueStorage } from "./session";
import type { AccountView, AuthResult } from "./types";

export const AUTH_KEY = "momchi:auth";

/** Câu bắt buộc cho tài khoản thật (product.md): Momchi không nối ví MoMo thật. */
export const REAL_DISCLAIMER =
  "Momchi chưa kết nối ví MoMo thật: số dư và Quỹ ở đây là sổ theo dõi bạn tự ghi. Bản mô phỏng — không phải sản phẩm chính thức của MoMo.";
const USER_KEY = "momchi:user";

/** Storage đủ để dọn khóa theo tiền tố (localStorage thật có đủ các hàm này). */
export interface ListableStorage extends KeyValueStorage {
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

function local(): ListableStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function session(): ListableStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Id `/users/{id}` của tài khoản thật ("acct:<username>"). */
export function isRealUser(userId: string | null | undefined): boolean {
  return !!userId && userId.startsWith("acct:");
}

function isAuth(x: unknown): x is AuthResult {
  if (!x || typeof x !== "object") return false;
  const a = x as Partial<AuthResult>;
  return (
    typeof a.token === "string" &&
    a.token.length > 0 &&
    !!a.account &&
    typeof a.account.username === "string" &&
    typeof a.account.user_id === "string"
  );
}

export function getAuth(storage: KeyValueStorage | null = local()): AuthResult | null {
  try {
    const raw = storage?.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isAuth(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function setAuth(auth: AuthResult, storage: KeyValueStorage | null = local()): void {
  try {
    storage?.setItem(AUTH_KEY, JSON.stringify(auth));
  } catch {
    /* private mode: phiên chỉ sống tới khi tải lại trang */
  }
}

/** Cập nhật AccountView (VD sau khi gửi hồ sơ), giữ nguyên token. */
export function updateAccount(account: AccountView, storage: KeyValueStorage | null = local()): void {
  const cur = getAuth(storage);
  if (cur) setAuth({ ...cur, account }, storage);
}

export function clearAuth(storage: (KeyValueStorage & { removeItem?(k: string): void }) | null = local()): void {
  try {
    storage?.removeItem?.(AUTH_KEY);
  } catch {
    /* bỏ qua */
  }
}

export function getToken(storage: KeyValueStorage | null = local()): string | null {
  return getAuth(storage)?.token ?? null;
}

/** Tài khoản thật đang đăng nhập (không tính tài khoản demo). */
export function realAccount(storage: KeyValueStorage | null = local()): AccountView | null {
  const a = getAuth(storage)?.account;
  return a && a.kind === "real" ? a : null;
}

/** Nơi vào app sau khi đăng nhập: tài khoản thật chưa kể về mình thì đi `/start`. */
export function homePath(account: AccountView, fresh = false): string {
  if (account.kind === "real") return account.has_profile ? "/home" : "/start";
  return fresh ? "/insights" : "/home";
}

/** `/start` sau khi hỏi lại máy chủ (`api.me()`): `momchi:auth` có thể cũ (VD đã trả lời câu hỏi ở
 *  trình duyệt khác). Đã có hồ sơ (hoặc là tài khoản demo) thì rời `/start`; null = ở lại. */
export function startRedirect(me: AccountView): string | null {
  if (me.kind === "real" && !me.has_profile) return null;
  return homePath(me);
}

/** Nơi cần chuyển tới trước khi vào app, hoặc null nếu được vào (docs/accounts-spec.md §3.2):
 *  chưa chọn hồ sơ / id `acct:` không có token → `/`; tài khoản thật chưa kể về mình → `/start`. */
export function guardRedirect(user: string | null, auth: AuthResult | null): string | null {
  if (!user) return "/";
  if (isRealUser(user)) {
    if (!auth || auth.account.user_id !== user) return "/";
    if (!auth.account.has_profile) return "/start";
  }
  return null;
}

// ---------- Kiểm tra form (đúng luật backend, §2.1) ----------

export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 40;

/** Backend chuẩn hóa `strip().lower()` trước khi kiểm tra. */
export function normalizeUsername(text: string): string {
  return text.trim().toLowerCase();
}

export function usernameError(text: string): string | null {
  const u = normalizeUsername(text);
  if (!u) return "Bạn chọn một tên đăng nhập nha.";
  if (u.length < 3 || u.length > 24) return "Tên đăng nhập dài từ 3 đến 24 ký tự nha.";
  if (!USERNAME_RE.test(u)) return "Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm và dấu gạch dưới.";
  if (u.startsWith("demo_")) return "Tên bắt đầu bằng demo_ dành cho tài khoản demo, bạn chọn tên khác nha.";
  return null;
}

export function passwordError(text: string): string | null {
  if (!text) return "Bạn đặt mật khẩu nha.";
  if (text.length < PASSWORD_MIN) return `Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự.`;
  if (text.length > PASSWORD_MAX) return `Mật khẩu dài tối đa ${PASSWORD_MAX} ký tự thôi.`;
  return null;
}

export interface SignupForm {
  display_name: string;
  username: string;
  password: string;
  confirm: string;
}

export type SignupErrors = Partial<Record<keyof SignupForm, string>>;

export function validateSignup(f: SignupForm): SignupErrors {
  const errors: SignupErrors = {};
  if (f.display_name.trim().length > DISPLAY_NAME_MAX)
    errors.display_name = `Tên gọi tối đa ${DISPLAY_NAME_MAX} ký tự thôi.`;
  const u = usernameError(f.username);
  if (u) errors.username = u;
  const p = passwordError(f.password);
  if (p) errors.password = p;
  if (!f.confirm) errors.confirm = "Bạn nhập lại mật khẩu một lần nữa nha.";
  else if (f.confirm !== f.password) errors.confirm = "Hai lần nhập mật khẩu chưa khớp nhau.";
  return errors;
}

/** Body POST /auth/signup: tên gọi để trống thì backend dùng tên đăng nhập. */
export function signupBody(f: SignupForm): { username: string; password: string; display_name?: string } {
  const name = f.display_name.trim().replace(/\s+/g, " ");
  return {
    username: normalizeUsername(f.username),
    password: f.password,
    ...(name ? { display_name: name } : {}),
  };
}

export interface LoginForm {
  username: string;
  password: string;
}

/** Đăng nhập chỉ kiểm tra có nhập hay chưa (tài khoản demo_ cũng đăng nhập được). */
export function validateLogin(f: LoginForm): Partial<Record<keyof LoginForm, string>> {
  const errors: Partial<Record<keyof LoginForm, string>> = {};
  if (!normalizeUsername(f.username)) errors.username = "Bạn nhập tên đăng nhập nha.";
  if (!f.password) errors.password = "Bạn nhập mật khẩu nha.";
  return errors;
}

// ---------- Đăng xuất ----------

const signOutListeners = new Set<() => void>();

/** Bộ nhớ đệm trong trang (persona của shell, state) đăng ký để được xóa khi đăng xuất. */
export function onSignOut(fn: () => void): () => void {
  signOutListeners.add(fn);
  return () => signOutListeners.delete(fn);
}

/** Các khóa của người dùng `ids` trong localStorage (Nhật ký, kế hoạch đã duyệt) và sessionStorage
 *  (nháp kế hoạch), cùng `momchi:auth` và `momchi:user`. */
export function clearUserKeys(
  ids: string[],
  localStore: ListableStorage | null,
  sessionStore: ListableStorage | null,
): void {
  const users = ids.filter(Boolean);
  try {
    if (localStore) {
      const drop: string[] = [AUTH_KEY, USER_KEY];
      for (let i = 0; i < localStore.length; i++) {
        const k = localStore.key(i);
        if (k && users.some((u) => k.startsWith(`momchi:activity:${u}:`) || k === `momchi:onboarding:${u}`))
          drop.push(k);
      }
      drop.forEach((k) => localStore.removeItem(k));
    }
  } catch {
    /* bỏ qua */
  }
  try {
    users.forEach((u) => sessionStore?.removeItem(`momchi:plan-draft:${u}`));
  } catch {
    /* bỏ qua */
  }
}

export interface SignOutDeps {
  logout?: () => Promise<unknown>;
  localStore?: ListableStorage | null;
  sessionStore?: ListableStorage | null;
  /** Mặc định tải lại trang ở `/`. */
  go?: (path: string) => void;
}

/** Đăng xuất: báo backend (bỏ qua lỗi), dọn dữ liệu trình duyệt của người dùng, về `/`. */
export async function signOut(deps: SignOutDeps = {}): Promise<void> {
  const localStore = deps.localStore === undefined ? local() : deps.localStore;
  const sessionStore = deps.sessionStore === undefined ? session() : deps.sessionStore;
  const auth = getAuth(localStore);
  let user: string | null = null;
  try {
    user = localStore?.getItem(USER_KEY) ?? null;
  } catch {
    user = null;
  }
  if (auth) {
    try {
      await (deps.logout ?? api.logout)();
    } catch {
      /* token đã hết hạn / mất mạng: vẫn đăng xuất ở trình duyệt */
    }
  }
  clearUserKeys([user ?? "", auth?.account.user_id ?? ""], localStore, sessionStore);
  signOutListeners.forEach((fn) => fn());
  const go =
    deps.go ??
    ((path: string) => {
      if (typeof window !== "undefined") window.location.assign(path);
    });
  go("/");
}
