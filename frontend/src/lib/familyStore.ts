import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { apiDetailLines, apiStatus } from "./errors";
import { DEMO_TODAY, emptyFamily } from "./family";
import type { FamilyState } from "./family";
import { newParentCredit } from "./familyMoney";
import type { FamilyView } from "./types";
import { setUserState } from "./userState";

/* Nhà Mình lưu trên backend (GET/PUT /users/{id}/family, app/family_group.py), nên ba mẹ, ba/mẹ
 * cùng quản lý và con dùng máy riêng vẫn thấy chung một nhà. localStorage chỉ là bản đệm: mở app là
 * có ngay bản gần nhất (thẻ ở Tổng quan, trang Quỹ đọc đồng bộ), mất mạng vẫn xem được.
 *
 * Ghi: `apply` đổi state tại chỗ rồi gom lại gửi sau 500ms, kèm version đã đọc. Bên kia vừa ghi
 * (409) thì tải bản mới rồi áp lại các thay đổi chưa lưu (hàm trong family.ts là hàm thuần nên áp
 * lại được). Tab đang mở hỏi bản mới mỗi 10 giây để thấy thay đổi của người kia. */

const PREFIX = "momchi:family:";
const META_PREFIX = "momchi:family-meta:";
const key = (user: string | null) => `${PREFIX}${user ?? "guest"}`;
const metaKey = (user: string | null) => `${META_PREFIX}${user ?? "guest"}`;
const SAVE_DELAY = 500;
const POLL_MS = 10_000;
const RETRY_MS = 5_000;

/** Phần của FamilyView ngoài dữ liệu: vai của mình, mã mời, thành viên. */
export type FamilyMeta = Omit<FamilyView, "data">;

type Fn = (s: FamilyState) => FamilyState;

/** Ba mẹ chuyển tiền cho con: `fn` cộng tiền cho con (hàm thuần trong family.ts), `fundId` là Quỹ
 *  của ba mẹ bị trừ. Trả câu lỗi, hoặc null khi đã xong. */
export type PayFn = (fn: Fn, p: { childId: string; fundId: string }) => Promise<string | null>;

const PAY_FAILED = "Momchi chưa chuyển được khoản này, bạn thử lại sau chút nha.";

function isFamily(x: unknown): x is FamilyState {
  const s = x as FamilyState | null;
  return !!s && Array.isArray(s.children) && Array.isArray(s.notices);
}

/** Bản đệm Nhà Mình của user (nhà của mình hoặc nhà đã tham gia). */
export function loadFamily(user: string | null, today = DEMO_TODAY): FamilyState {
  try {
    const raw = localStorage.getItem(key(user));
    if (raw) {
      const s = JSON.parse(raw) as unknown;
      if (isFamily(s)) return s;
    }
  } catch {
    /* dữ liệu hỏng thì bắt đầu lại */
  }
  return emptyFamily(today);
}

/** Vai của user trong Nhà Mình theo bản đệm (null: chưa tải lần nào). */
export function loadFamilyMeta(user: string | null): FamilyMeta | null {
  try {
    const raw = localStorage.getItem(metaKey(user));
    return raw ? (JSON.parse(raw) as FamilyMeta) : null;
  } catch {
    return null;
  }
}

function cache(user: string | null, s: FamilyState) {
  try {
    const raw = JSON.stringify(s);
    if (localStorage.getItem(key(user)) !== raw) localStorage.setItem(key(user), raw);
  } catch {
    /* hết chỗ / chế độ riêng tư: vẫn chạy trong phiên này */
  }
}

function cacheMeta(user: string | null, m: FamilyMeta) {
  try {
    localStorage.setItem(metaKey(user), JSON.stringify(m));
  } catch {
    /* bỏ qua */
  }
}

/** Câu lỗi của backend (tiếng Việt) hoặc câu dự phòng. */
export function familyError(err: unknown, fallback: string): string {
  return apiDetailLines(err)[0] ?? fallback;
}

/** Nhà Mình của user, đồng bộ với backend. `user` null: chỉ chạy tại chỗ (không gọi API). */
export function useFamily(user: string | null, today = DEMO_TODAY) {
  const [state, setState] = useState<FamilyState>(() => loadFamily(user, today));
  const [meta, setMeta] = useState<FamilyMeta | null>(() => loadFamilyMeta(user));
  const [ready, setReady] = useState(!user);
  const [syncError, setSyncError] = useState(false);

  const stateRef = useRef(state);
  const versionRef = useRef(meta?.version ?? 0);
  const pending = useRef<Fn[]>([]);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const todayRef = useRef(today);
  todayRef.current = today;

  const show = useCallback(
    (s: FamilyState) => {
      stateRef.current = s;
      setState(s);
      cache(user, s);
    },
    [user],
  );

  /** Nhận bản của backend; còn thay đổi chưa lưu thì áp lại lên bản đó. */
  const adopt = useCallback(
    (v: FamilyView) => {
      const { data, ...m } = v;
      versionRef.current = v.version;
      setMeta(m);
      cacheMeta(user, m);
      const base = isFamily(data) ? data : emptyFamily(todayRef.current);
      show(pending.current.reduce((s, fn) => fn(s), base));
    },
    [show, user],
  );

  const flushRef = useRef<() => void>(() => {});
  const schedule = useCallback((ms = SAVE_DELAY) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void flushRef.current();
    }, ms);
  }, []);

  flushRef.current = async () => {
    if (!user || saving.current || pending.current.length === 0) return;
    saving.current = true;
    const sent = pending.current.length;
    try {
      const v = await api.familyPut(user, stateRef.current, versionRef.current);
      pending.current = pending.current.slice(sent);
      setSyncError(false);
      adopt(v); // backend cấp mã cho con mới: lấy lại bản đã lưu (áp lại phần chưa gửi nếu có)
    } catch (err) {
      if (apiStatus(err) === 409) {
        try {
          adopt(await api.familyGet(user));
        } catch {
          /* mạng: thử lại sau */
        }
        schedule(0);
      } else if (apiStatus(err) === 403 || apiStatus(err) === 422) {
        // 403: vai con sửa ngoài phần của mình. 422: sổ tiền không khớp (backend/app/family_ledger.py).
        // Gửi lại cũng hỏng y vậy: bỏ thay đổi, lấy lại bản của nhà.
        pending.current = [];
        try {
          adopt(await api.familyGet(user));
        } catch {
          /* bỏ qua */
        }
      } else {
        setSyncError(true);
        schedule(RETRY_MS);
      }
    } finally {
      saving.current = false;
      if (pending.current.length > 0 && !timer.current) schedule();
    }
  };

  // Tải bản trên backend khi mở / đổi user.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    api
      .familyGet(user)
      .then((v) => {
        if (!alive) return;
        const local = loadFamily(user, todayRef.current);
        const known = loadFamilyMeta(user);
        adopt(v);
        // Nhà Mình bản thử (chỉ ở trình duyệt) chưa có trên backend: đưa lên một lần.
        if (v.role === "owner" && v.data == null && !known && local.children.length > 0) {
          pending.current.push(() => local);
          show(local);
          schedule(0);
        }
      })
      .catch(() => {
        /* mất mạng: dùng bản đệm */
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [user, adopt, show, schedule]);

  // Hỏi bản mới định kỳ khi tab đang mở và không có gì đang chờ lưu.
  useEffect(() => {
    if (!user) return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible" || saving.current || pending.current.length > 0) return;
      api
        .familyGet(user)
        .then((v) => {
          if (pending.current.length > 0 || saving.current) return;
          const m = loadFamilyMeta(user);
          if (v.version !== versionRef.current || v.role !== m?.role || v.members.length !== m?.members.length) {
            adopt(v);
          }
        })
        .catch(() => {});
    }, POLL_MS);
    return () => clearInterval(id);
  }, [user, adopt]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const apply = useCallback(
    (fn: Fn) => {
      show(fn(stateRef.current));
      if (!user) return;
      pending.current.push(fn);
      schedule();
    },
    [show, schedule, user],
  );

  const reset = useCallback(() => apply(() => emptyFamily(todayRef.current)), [apply]);

  /** Trừ Quỹ ba mẹ và cộng cho con trong một request (POST …/family/pay). Không cập nhật trước khi
   *  backend báo xong: lỗi thì Nhà Mình và Quỹ giữ nguyên. Nhà vừa đổi ở máy khác (409) thì tải bản
   *  mới, áp lại `fn` rồi thử thêm. Bản gửi đi gồm cả thay đổi đang chờ lưu. */
  const pay = useCallback<PayFn>(
    async (fn, p) => {
      if (!user) {
        apply(fn);
        return null;
      }
      for (let i = 0; i < 50 && saving.current; i++) await new Promise((r) => setTimeout(r, 100));
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const base = stateRef.current;
        const next = fn(base);
        const credit = newParentCredit(base, next, p.childId);
        if (!credit) return PAY_FAILED;
        const sent = pending.current.length;
        saving.current = true;
        try {
          const r = await api.familyPay(user, {
            data: next,
            version: versionRef.current,
            child_id: p.childId,
            incoming_id: credit.id,
            fund_id: p.fundId,
            amount: credit.amount,
          });
          pending.current = pending.current.slice(sent);
          setSyncError(false);
          setUserState(user, r.state);
          adopt(r.family);
          return null;
        } catch (err) {
          if (apiStatus(err) !== 409) return familyError(err, PAY_FAILED);
          try {
            adopt(await api.familyGet(user));
          } catch {
            return PAY_FAILED;
          }
        } finally {
          saving.current = false;
          if (pending.current.length > 0 && !timer.current) schedule();
        }
      }
      return "Nhà Mình vừa được cập nhật ở máy khác. Bạn thử lại nha.";
    },
    [adopt, apply, schedule, user],
  );

  /** "Mình là con": vào nhà của người khác bằng mã. Lỗi ném ra kèm câu của backend. */
  const join = useCallback(
    async (code: string) => {
      if (!user) throw new Error("no user");
      const v = await api.familyJoin(user, code);
      pending.current = [];
      adopt(v);
      return v;
    },
    [adopt, user],
  );

  const leave = useCallback(async () => {
    if (!user) return;
    const v = await api.familyLeave(user);
    pending.current = [];
    adopt(v);
  }, [adopt, user]);

  /** Ba mẹ gỡ một tài khoản khỏi nhà (dữ liệu của con giữ nguyên, con đó có mã mới). */
  const remove = useCallback(
    async (memberId: string) => {
      if (!user) return;
      const v = await api.familyRemove(user, memberId);
      adopt(v);
    },
    [adopt, user],
  );

  return { state, apply, pay, reset, meta, ready, syncError, join, leave, remove };
}

/* ---------- Mã mời mở từ link /con?code=… trước khi đăng nhập ---------- */

const JOIN_CODE = "momchi:family-join-code";

export function stashJoinCode(code: string | null): void {
  try {
    if (code) localStorage.setItem(JOIN_CODE, code);
    else localStorage.removeItem(JOIN_CODE);
  } catch {
    /* bỏ qua */
  }
}

/** Mã đang giữ (xóa bằng stashJoinCode(null) khi đã vào nhà). */
export function peekJoinCode(): string | null {
  try {
    return localStorage.getItem(JOIN_CODE);
  } catch {
    return null;
  }
}
