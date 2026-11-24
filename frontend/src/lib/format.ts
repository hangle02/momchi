const vnd = new Intl.NumberFormat("vi-VN");

/** 280000 -> "280.000 đ" */
export function formatVND(amount: number): string {
  return `${vnd.format(Math.round(amount))} đ`;
}

/** 2800000 -> "2,8tr", 280000 -> "280k" — dùng cho biểu đồ/nhãn ngắn. */
export function formatShortVND(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")}tr`;
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${abs}`;
}

const USER_KEY = "quy-autopilot:user";

export function getCurrentUser(): string | null {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

export function setCurrentUser(id: string | null): void {
  try {
    if (id) localStorage.setItem(USER_KEY, id);
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* private mode — bỏ qua */
  }
}
