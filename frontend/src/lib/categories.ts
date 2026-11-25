// Tên tiếng Việt cho danh mục chi tiêu (mirror `Category` trong models.py).
import type { Category } from "./types";

export const CATEGORY_META: Record<Category, { label: string }> = {
  thu_nhap: { label: "Thu nhập" },
  an_uong: { label: "Ăn uống" },
  di_chuyen: { label: "Di chuyển" },
  nha_o: { label: "Nhà ở" },
  hoa_don: { label: "Hóa đơn" },
  dang_ky: { label: "Gói đăng ký" },
  mua_sam: { label: "Mua sắm" },
  giai_tri: { label: "Giải trí" },
  hoc_tap: { label: "Học tập" },
  suc_khoe: { label: "Sức khỏe" },
  chuyen_tien: { label: "Chuyển tiền" },
  cham_soc_ca_nhan: { label: "Đồ dùng cá nhân" },
  sua_chua: { label: "Sửa chữa" },
  khac: { label: "Khác" },
};

export function categoryLabel(c: string | null | undefined): string {
  return (c && CATEGORY_META[c as Category]?.label) || "Khác";
}

/** @deprecated Emoji are no longer shown (spec §2); render `<FundMark category={c} />` instead. */
export function categoryEmoji(_c?: string | null): string {
  return "";
}
