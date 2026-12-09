import { describe, expect, it } from "vitest";
import {
  CAMERA_BUSY,
  CAMERA_DENIED,
  CAMERA_FAILED,
  CAMERA_INSECURE,
  CAMERA_NOT_FOUND,
  cameraErrorText,
  centerCrop,
  fitSize,
} from "../../src/components/pay/QrScanner";

const err = (name: string) => Object.assign(new Error(name), { name });

describe("QrScanner: câu báo lỗi camera", () => {
  it("chưa cấp quyền", () => {
    expect(cameraErrorText(err("NotAllowedError"), true)).toBe(CAMERA_DENIED);
    expect(CAMERA_DENIED).toBe(
      "Bạn chưa cho Momchi dùng camera. Mở quyền camera trong trình duyệt, hoặc chọn ảnh có mã QR.",
    );
  });
  it("không https/localhost hoặc không có API camera", () => {
    expect(cameraErrorText(err("NotAllowedError"), false)).toBe(CAMERA_INSECURE);
    expect(cameraErrorText(null, true)).toBe(CAMERA_INSECURE);
    expect(CAMERA_INSECURE).toBe(
      "Camera chỉ mở được qua https hoặc localhost. Bạn chọn ảnh có mã QR, hoặc dùng mã mẫu bên dưới.",
    );
  });
  it("không có camera, camera bận, lỗi khác", () => {
    expect(cameraErrorText(err("NotFoundError"), true)).toBe(CAMERA_NOT_FOUND);
    expect(cameraErrorText(err("NotReadableError"), true)).toBe(CAMERA_BUSY);
    expect(cameraErrorText(err("AbortError"), true)).toBe(CAMERA_FAILED);
  });
});

describe("QrScanner: cắt khung hình", () => {
  it("ô vuông ở giữa, ngang", () => {
    expect(centerCrop(1280, 720, 640)).toEqual({ sx: 280, sy: 0, side: 720, out: 640 });
  });
  it("ô vuông ở giữa, dọc (điện thoại)", () => {
    expect(centerCrop(720, 1280, 640)).toEqual({ sx: 0, sy: 280, side: 720, out: 640 });
  });
  it("khung nhỏ hơn giới hạn thì giữ nguyên", () => {
    expect(centerCrop(480, 320, 640)).toEqual({ sx: 80, sy: 0, side: 320, out: 320 });
  });
  it("kích thước 0 không chia lỗi", () => {
    expect(centerCrop(0, 0).side).toBe(1);
  });
  it("fitSize thu nhỏ giữ tỉ lệ, không phóng to", () => {
    expect(fitSize(2560, 1280, 1280)).toEqual({ w: 1280, h: 640 });
    expect(fitSize(800, 600, 1280)).toEqual({ w: 800, h: 600 });
  });
});
