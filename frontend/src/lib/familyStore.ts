import { useCallback, useEffect, useState } from "react";
import { DEMO_TODAY, emptyFamily } from "./family";
import type { Child, FamilyState } from "./family";

/* Nhà Mình (bản thử) chưa có backend: state lưu ở localStorage theo tài khoản của ba mẹ.
 * Con đăng nhập riêng ở /con bằng mã mời và đọc chung state đó, nên hai tab (ba mẹ, con) trên
 * cùng trình duyệt thấy nhau ngay (sự kiện "storage"). Con dùng máy khác: cần backend (Kiro NM-5). */

const PREFIX = "momchi:family:";
const key = (owner: string | null) => `${PREFIX}${owner ?? "guest"}`;

export function loadFamily(owner: string | null, today = DEMO_TODAY): FamilyState {
  try {
    const raw = localStorage.getItem(key(owner));
    if (raw) {
      const s = JSON.parse(raw) as FamilyState;
      if (Array.isArray(s.children) && Array.isArray(s.notices)) return s;
    }
  } catch {
    /* dữ liệu hỏng thì bắt đầu lại */
  }
  return emptyFamily(today);
}

function save(owner: string | null, s: FamilyState) {
  try {
    const raw = JSON.stringify(s);
    if (localStorage.getItem(key(owner)) !== raw) localStorage.setItem(key(owner), raw);
  } catch {
    /* hết chỗ / chế độ riêng tư: vẫn chạy trong phiên này */
  }
}

/** State Nhà Mình của một gia đình (theo tài khoản ba mẹ `owner`), tự cập nhật khi tab khác ghi. */
export function useFamily(owner: string | null, today = DEMO_TODAY) {
  const [state, setState] = useState<FamilyState>(() => loadFamily(owner, today));

  useEffect(() => save(owner, state), [owner, state]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === key(owner) && e.newValue) {
        try {
          setState(JSON.parse(e.newValue) as FamilyState);
        } catch {
          /* bỏ qua */
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [owner]);

  const apply = useCallback((fn: (s: FamilyState) => FamilyState) => setState((s) => fn(s)), []);
  const reset = useCallback(() => setState(emptyFamily(today)), [today]);
  return { state, apply, reset };
}

/* ---------- Con đăng nhập bằng mã mời ---------- */

const CHILD_SESSION = "momchi:family-child";

export interface ChildSession {
  owner: string;
  childId: string;
}

/** Tìm con theo mã mời trong mọi gia đình lưu trên trình duyệt này (không phân biệt hoa thường, bỏ khoảng trắng). */
export function findByInvite(code: string): (ChildSession & { child: Child }) | null {
  const want = code.replace(/\s/g, "").toUpperCase();
  if (!want) return null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const s = JSON.parse(localStorage.getItem(k) ?? "{}") as FamilyState;
      const child = s.children?.find((c) => c.invite.toUpperCase() === want);
      if (child) return { owner: k.slice(PREFIX.length), childId: child.id, child };
    }
  } catch {
    /* bỏ qua */
  }
  return null;
}

export function getChildSession(): ChildSession | null {
  try {
    const raw = localStorage.getItem(CHILD_SESSION);
    return raw ? (JSON.parse(raw) as ChildSession) : null;
  } catch {
    return null;
  }
}

export function setChildSession(s: ChildSession | null): void {
  try {
    if (s) localStorage.setItem(CHILD_SESSION, JSON.stringify(s));
    else localStorage.removeItem(CHILD_SESSION);
  } catch {
    /* bỏ qua */
  }
}
