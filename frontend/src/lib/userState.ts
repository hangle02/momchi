// Một bản UserState dùng chung cho header (ngày demo) và các màn (spec home-funds).
// Màn nào nhận state mới (thanh toán, đặt lại demo) thì gọi `setUserState` để mọi nơi cập nhật.
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { onSignOut } from "./auth";
import type { UserState } from "./types";

interface Entry {
  user: string;
  state: UserState;
}

let current: Entry | null = null;
const listeners = new Set<() => void>();

export function setUserState(user: string, state: UserState): void {
  current = { user, state };
  listeners.forEach((l) => l());
}

export function getCachedState(user: string): UserState | null {
  return current?.user === user ? current.state : null;
}

let inflight: { user: string; promise: Promise<UserState> } | null = null;

/** Bỏ state đã nhớ (đăng xuất, đổi hồ sơ, gửi lại hồ sơ): lần sau tải lại từ backend. */
export function resetUserStateCache(): void {
  current = null;
  inflight = null;
}

onSignOut(resetUserStateCache);

/** Gộp các lần gọi `GET /state` cùng lúc (header + màn hình) thành một request. */
function fetchState(user: string): Promise<UserState> {
  if (inflight?.user === user) return inflight.promise;
  const promise = api.state(user).finally(() => {
    if (inflight?.promise === promise) inflight = null;
  });
  inflight = { user, promise };
  return promise;
}

export interface UserStateHook {
  state: UserState | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Tải `GET /state` lần đầu (hoặc khi `reload`), sau đó nghe cập nhật từ `setUserState`. */
export function useUserState(user: string | null): UserStateHook {
  const [, bump] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(() => !!user && !getCachedState(user));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    if (!getCachedState(user)) setLoading(true);
    setError(null);
    fetchState(user).then(
      (s) => {
        if (!alive) return;
        setUserState(user, s);
        setLoading(false);
      },
      (e) => {
        if (!alive) return;
        setError(e);
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [user, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { state: user ? getCachedState(user) : null, error, loading, reload };
}

/** Tải lại `GET /state` sau thao tác đổi tiền / quy tắc / quyền (duyệt, hoàn tác, đổi quyền…) để header,
 *  Tổng quan, Quỹ cập nhật. Lỗi thì giữ số cũ (trả null), lần tải sau sẽ đồng bộ. */
export async function refreshState(user: string): Promise<UserState | null> {
  try {
    const s = await api.state(user);
    setUserState(user, s);
    return s;
  } catch {
    return null;
  }
}
