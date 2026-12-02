import { useCallback, useEffect, useState } from "react";
import { DEMO_TODAY, emptyFamily } from "./family";
import type { FamilyState } from "./family";

/* Nhà Mình (bản thử) chưa có backend: state lưu ở localStorage theo người dùng đang đăng nhập.
 * Cả hai góc nhìn (ba mẹ, con) đọc chung một state, như hai máy cùng nhìn một Quỹ. */

export type Viewer = "parent" | "child";

const key = (user: string | null) => `momchi:family:${user ?? "guest"}`;
const viewerKey = (user: string | null) => `momchi:family-viewer:${user ?? "guest"}`;

export function loadFamily(user: string | null, today = DEMO_TODAY): FamilyState {
  try {
    const raw = localStorage.getItem(key(user));
    if (raw) {
      const s = JSON.parse(raw) as FamilyState;
      if (Array.isArray(s.children) && Array.isArray(s.notices)) return s;
    }
  } catch {
    /* dữ liệu hỏng thì bắt đầu lại */
  }
  return emptyFamily(today);
}

function save(user: string | null, s: FamilyState) {
  try {
    localStorage.setItem(key(user), JSON.stringify(s));
  } catch {
    /* hết chỗ / chế độ riêng tư: vẫn chạy trong phiên này */
  }
}

export function useFamily(user: string | null, today = DEMO_TODAY) {
  const [state, setState] = useState<FamilyState>(() => loadFamily(user, today));
  const [viewer, setViewerState] = useState<Viewer>(() => {
    try {
      return localStorage.getItem(viewerKey(user)) === "child" ? "child" : "parent";
    } catch {
      return "parent";
    }
  });

  useEffect(() => save(user, state), [user, state]);

  const apply = useCallback((fn: (s: FamilyState) => FamilyState) => setState((s) => fn(s)), []);
  const setViewer = useCallback(
    (v: Viewer) => {
      setViewerState(v);
      try {
        localStorage.setItem(viewerKey(user), v);
      } catch {
        /* bỏ qua */
      }
    },
    [user],
  );
  const reset = useCallback(() => setState(emptyFamily(today)), [today]);

  return { state, apply, viewer, setViewer, reset };
}
