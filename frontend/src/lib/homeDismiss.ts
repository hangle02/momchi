// Những thẻ trên Tổng quan người dùng bấm × để ẩn: nhớ theo tài khoản (và theo ngày với dải
// "Hôm nay Momchi đã …"). localStorage lỗi / không có (SSR, chế độ riêng tư) thì coi như chưa ẩn.

export const bannerKey = (user: string, today: string) => `momchi:home-banner-dismissed:${user}:${today}`;

export function isDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function dismiss(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* bỏ qua: vẫn ẩn trong phiên này */
  }
}
