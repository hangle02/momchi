// Chụp hóa đơn: thu nhỏ ảnh ở trình duyệt (cạnh dài ≤ 1280px, JPEG) trước khi gửi, để nhanh và rẻ.
// Backend không lưu ảnh; người dùng xem lại số đọc được rồi mới ghi.

import { useState } from "react";
import { api } from "./api";
import { decisionFailure } from "./errors";
import { formatMoneyInput } from "../components/onboarding/CreateProfile";
import type { RecordForm } from "./record";
import type { Fund, ReceiptRead } from "./types";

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


/** Số đọc được từ ảnh → giá trị điền sẵn cho form ghi khoản chi. Quỹ: Quỹ chi tiêu đầu tiên giữ
 *  danh mục của hóa đơn (không có thì để Momchi tự chọn). Không đọc được thì không điền gì. */
export function presetFromReceipt(read: ReceiptRead, funds: Pick<Fund, "id" | "categories">[]): Partial<RecordForm> {
  if (read.source === "none" || read.amount == null) return { direction: "out" };
  const fund = read.category ? funds.find((f) => f.categories.includes(read.category!)) : undefined;
  return {
    direction: "out",
    amount: formatMoneyInput(String(read.amount)),
    merchant: (read.merchant ?? "").slice(0, 60),
    fund_id: fund?.id ?? "",
  };
}

/** Màu khung báo kết quả đọc: AI đọc (xanh), AI giả lập (vàng), không đọc được (xám). */
export function receiptTone(read: ReceiptRead): string {
  if (read.source === "ai") return "bg-mint-soft text-mint-text";
  if (read.source === "demo") return "bg-amber-soft text-amber-text";
  return "bg-raised text-ink";
}

/** Đọc một ảnh hóa đơn (POST /receipt): chỉ đọc, không đổi tiền; người dùng xem lại rồi mới ghi. */
export function useReceiptReader(user: string) {
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState<ReceiptRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setError(null);
    setRead(null);
    try {
      const image_base64 = await imageToJpegBase64(file);
      setRead(await api.readReceipt(user, { image_base64, media_type: "image/jpeg" }));
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa đọc được ảnh này, bạn nhập tay giúp nha.").message);
    } finally {
      setReading(false);
    }
  };
  const clear = () => {
    setRead(null);
    setError(null);
  };
  return { reading, read, error, readFile, clear };
}
