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

/** Cách đọc số tiền cho screen reader (design.md §11): 280000 -> "280 nghìn đồng",
 *  2800000 -> "2 triệu 800 nghìn đồng", 1500000000 -> "1 tỷ 500 triệu đồng". */
export function spokenVND(amount: number): string {
  const n = Math.round(Math.abs(amount));
  const sign = amount < 0 ? "âm " : "";
  if (n === 0) return "0 đồng";
  const units: [number, string][] = [
    [1_000_000_000, "tỷ"],
    [1_000_000, "triệu"],
    [1_000, "nghìn"],
  ];
  let rest = n;
  const parts: string[] = [];
  for (const [size, word] of units) {
    const q = Math.floor(rest / size);
    if (q > 0) {
      parts.push(`${vnd.format(q)} ${word}`);
      rest -= q * size;
    }
  }
  if (rest > 0) parts.push(String(rest));
  return `${sign}${parts.join(" ")} đồng`;
}

/** "2026-11-07" -> "7/11" (ngày/tháng, không có số 0 đứng đầu). */
export function formatShortDate(iso: string): string {
  const [, m, d] = iso.split("-");
  if (!m || !d) return iso;
  return `${Number(d)}/${Number(m)}`;
}

const USER_KEY = "momchi:user";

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

/** "2026-11-02" -> "2/11/2026". */
export function formatFullDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${Number(d)}/${Number(m)}/${y}`;
}

/** Số tiền có dấu; ước lượng thì thêm "~" sau dấu và một khoảng trắng: signedApprox(600000, false, "in")
 *  -> "+ ~600k", signedApprox(600000, false, "out") -> "- ~600k". Chắc chắn thì dấu dính số: "+600k". */
export function signedApprox(amount: number, certain: boolean, direction: "in" | "out"): string {
  const sign = direction === "in" ? "+" : "-";
  const text = formatShortVND(Math.abs(amount));
  return certain ? `${sign}${text}` : `${sign} ~${text}`;
}
