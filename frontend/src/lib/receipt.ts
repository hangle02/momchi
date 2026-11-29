// Chụp hóa đơn: thu nhỏ ảnh ở trình duyệt (cạnh dài ≤ 1280px, JPEG) trước khi gửi, để nhanh và rẻ.
// Backend không lưu ảnh; người dùng xem lại số đọc được rồi mới ghi.

export const MAX_SIDE = 1280;

/** Kích thước mới giữ tỉ lệ, cạnh dài không quá `max` (ảnh nhỏ hơn thì giữ nguyên). */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const long = Math.max(w, h);
  if (long <= max || long === 0) return { w, h };
  const k = max / long;
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** File ảnh → base64 JPEG đã thu nhỏ (không kèm tiền tố data:). */
export async function imageToJpegBase64(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const { w, h } = fitWithin(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return canvas.toDataURL("image/jpeg", 0.82).split(",")[1] ?? "";
}
