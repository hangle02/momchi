// Token màu của video (demo-video/README.md §3), lấy đúng design.md §3: giao diện sáng của app, không nền đen.
// Chữ dùng `text`/`textSoft`/`brand`/`mintText`/`amberText`; `mint`/`amber` chỉ dành cho thanh, icon, chấm, khối màu.
export const COLOR = {
  /** Nền toàn video (blush-50). */
  bg: "#FFF5F8",
  /** Bề mặt: khung điện thoại, chip. */
  surface: "#FFFFFF",
  /** Bề mặt dịu (blush-100). */
  surfaceSoft: "#FCE7F0",
  /** Viền mảnh của bề mặt. */
  line: "#EFE6EA",
  /** Chữ chính (ink, than ấm). */
  text: "#2B2126",
  /** Chữ phụ (muted). */
  textSoft: "#7A6B72",
  /** Chữ được nhấn (≥ 32px), tường chữ, khối màu lớn, logo. */
  brand: "#D82D8B",
  /** Chữ nằm trên nền `brand` (ô logo, tường chữ lúc lóe). */
  onBrand: "#FFFFFF",
  /** An tâm (fill): chấm con trỏ, viền huy hiệu "đủ". */
  mint: "#1E9E6A",
  mintText: "#177A55",
  mintSoft: "#E8F7F0",
  /** Lưu ý (fill): khối tròn hồi 3, viền huy hiệu "thiếu". */
  amber: "#E69B3A",
  amberText: "#A8650F",
  amberSoft: "#FDF1E2",
  /** Hai sắc sáng/tối của khối tròn amber (SphereWipe). */
  amberLight: "#F2B45A",
  amberDark: "#C97F22",
} as const;

export type ColorToken = keyof typeof COLOR;

/** Bóng mềm riêng của khung điện thoại (vật nổi). Các khối khác không có bóng. */
export const PHONE_SHADOW = "0 24px 60px rgba(43,33,38,0.10)";

/** Màu hex + độ trong suốt (0..1). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Be Vietnam Pro 400/600/800 (nạp trong fonts.ts). */
export const FONT = {
  family: "'Be Vietnam Pro', system-ui, sans-serif",
  regular: 400,
  semibold: 600,
  extrabold: 800,
} as const;
