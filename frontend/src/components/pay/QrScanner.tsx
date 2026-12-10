import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";

/* Màn quét QR toàn màn hình, như ví thật (đầu màn "Quét mã", băng hồng, khung góc, nút tròn "Chọn ảnh QR"
 * bên phải, thanh tab trắng ở đáy): camera sau, đọc mã bằng BarcodeDetector nếu
 * trình duyệt có, không thì jsQR (tải lười, không nằm trong gói chính). Luôn tắt camera khi đóng. */

export const SCAN_FPS = 8;
export const SCAN_MAX_SIDE = 640;
export const IMAGE_MAX_SIDE = 1280;

export const CAMERA_DENIED =
  "Bạn chưa cho Momchi dùng camera. Mở quyền camera trong trình duyệt, hoặc chọn ảnh có mã QR.";
export const CAMERA_INSECURE =
  "Camera chỉ mở được qua https hoặc localhost. Bạn chọn ảnh có mã QR, hoặc dùng mã mẫu bên dưới.";
export const CAMERA_NOT_FOUND =
  "Momchi không thấy camera trên thiết bị này. Bạn chọn ảnh có mã QR, hoặc dùng mã mẫu bên dưới.";
export const CAMERA_BUSY =
  "Camera đang được ứng dụng khác dùng. Bạn đóng ứng dụng đó, hoặc chọn ảnh có mã QR.";
export const CAMERA_FAILED =
  "Momchi chưa mở được camera. Bạn thử lại, hoặc chọn ảnh có mã QR.";
export const IMAGE_NO_QR = "Momchi không thấy mã QR trong ảnh này. Bạn thử ảnh rõ hơn nha.";
export const IMAGE_FAILED = "Momchi chưa đọc được ảnh này. Bạn thử ảnh khác nha.";

/** Câu báo lỗi camera. `err` rỗng nghĩa là trình duyệt không có API camera. */
export function cameraErrorText(err: unknown, secure: boolean): string {
  if (!secure || err == null) return CAMERA_INSECURE;
  const name = (err as { name?: string }).name ?? "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return CAMERA_DENIED;
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
    return CAMERA_NOT_FOUND;
  }
  if (name === "NotReadableError" || name === "TrackStartError") return CAMERA_BUSY;
  return CAMERA_FAILED;
}

export interface CropBox {
  /** Góc trên trái của ô vuông cắt ở giữa (px của nguồn). */
  sx: number;
  sy: number;
  /** Cạnh ô vuông cắt (px của nguồn). */
  side: number;
  /** Cạnh canvas đầu ra (đã giới hạn `max`). */
  out: number;
}

/** Ô vuông ở giữa khung hình, thu nhỏ để cạnh canvas không quá `max`. */
export function centerCrop(w: number, h: number, max: number = SCAN_MAX_SIDE): CropBox {
  const side = Math.max(1, Math.floor(Math.min(w, h)));
  return {
    sx: Math.floor((w - side) / 2),
    sy: Math.floor((h - side) / 2),
    side,
    out: Math.min(side, max),
  };
}

/** Cả ảnh, thu nhỏ vừa khung `max` (giữ tỉ lệ, không phóng to). */
export function fitSize(w: number, h: number, max: number = IMAGE_MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

interface DetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (opts: { formats: string[] }) => DetectorLike;

function makeDetector(): DetectorLike | null {
  const Ctor = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    return new Ctor({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

/** Đọc mã QR từ canvas: BarcodeDetector trước (nếu có), `useJsQr` thì thử thêm jsQR. */
export async function decodeCanvas(
  canvas: HTMLCanvasElement,
  detector: DetectorLike | null,
  fallbackToJsQr: boolean,
): Promise<string | null> {
  if (detector) {
    try {
      const found = await detector.detect(canvas);
      const hit = found.find((b) => b.rawValue);
      if (hit) return hit.rawValue;
    } catch {
      /* detector hỏng thì rơi sang jsQR */
    }
    if (!fallbackToJsQr) return null;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || canvas.width < 1 || canvas.height < 1) return null;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { default: jsQR } = await import("jsqr");
  return jsQR(img.data, img.width, img.height)?.data || null;
}

async function loadImage(file: File): Promise<{ source: CanvasImageSource; w: number; h: number; done: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch {
      /* rơi sang thẻ img */
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  return { source: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/** Đọc mã QR trong một ảnh (ảnh chụp màn hình, ảnh in). */
export async function decodeImageFile(file: File): Promise<string | null> {
  const { source, w, h, done } = await loadImage(file);
  try {
    const size = fitSize(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = size.w;
    canvas.height = size.h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.drawImage(source, 0, 0, size.w, size.h);
    return await decodeCanvas(canvas, makeDetector(), true);
  } finally {
    done();
  }
}

type TorchTrack = MediaStreamTrack;
type TorchCaps = MediaTrackCapabilities & { torch?: boolean };

export interface QrScannerProps {
  /** Gọi một lần khi đọc được mã (chuỗi thô). Camera đã tắt trước khi gọi. */
  onResult: (text: string) => void;
  onClose: () => void;
  /** Tab "Mã mẫu" ở đáy: đóng camera, mở danh sách mã mẫu. */
  onSamples?: () => void;
  /** Tab "QR nhận tiền" ở đáy: đóng camera, mở mã nhận tiền của bạn. */
  onReceive?: () => void;
}

const CORNERS = [
  "left-0 top-0 border-l-4 border-t-4 rounded-tl-2xl",
  "right-0 top-0 border-r-4 border-t-4 rounded-tr-2xl",
  "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-2xl",
  "bottom-0 right-0 border-b-4 border-r-4 rounded-br-2xl",
];

export default function QrScanner({ onResult, onClose, onSamples, onReceive }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<TorchTrack | null>(null);
  const doneRef = useRef(false);
  const onResultRef = useRef(onResult);
  const onCloseRef = useRef(onClose);
  onResultRef.current = onResult;
  onCloseRef.current = onClose;

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [torchOk, setTorchOk] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [starting, setStarting] = useState(true);

  const finish = useCallback((text: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(50);
    onResultRef.current(text);
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      trackRef.current = null;
      cancelAnimationFrame(raf);
    };

    const secure = typeof window === "undefined" || window.isSecureContext !== false;
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!secure || !md?.getUserMedia) {
      setError(cameraErrorText(null, secure));
      setStarting(false);
      return;
    }

    const detector = makeDetector();
    const canvas = document.createElement("canvas");

    const start = async () => {
      try {
        stream = await md.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      } catch (e) {
        if (!cancelled) {
          setError(cameraErrorText(e, secure));
          setStarting(false);
        }
        return;
      }
      if (cancelled) {
        stop();
        return;
      }
      const track = stream.getVideoTracks()[0] as TorchTrack | undefined;
      trackRef.current = track ?? null;
      try {
        setTorchOk(Boolean(track && typeof track.getCapabilities === "function" && (track.getCapabilities() as TorchCaps).torch));
      } catch {
        setTorchOk(false);
      }
      const video = videoRef.current;
      if (!video) {
        stop();
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      setStarting(false);

      let last = 0;
      let busy = false;
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        if (busy || doneRef.current || now - last < 1000 / SCAN_FPS) return;
        last = now;
        const v = videoRef.current;
        if (!v || v.readyState < 2 || !v.videoWidth) return;
        const box = centerCrop(v.videoWidth, v.videoHeight);
        canvas.width = box.out;
        canvas.height = box.out;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(v, box.sx, box.sy, box.side, box.side, 0, 0, box.out, box.out);
        busy = true;
        decodeCanvas(canvas, detector, false)
          .then((text) => {
            if (text && !cancelled && !doneRef.current) {
              stop();
              finish(text);
            }
          })
          .catch(() => undefined)
          .finally(() => {
            busy = false;
          });
      };
      raf = requestAnimationFrame(tick);
    };
    void start();

    return () => {
      cancelled = true;
      stop();
    };
  }, [finish]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchOk(false);
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setNotice(null);
    try {
      const text = await decodeImageFile(file);
      if (text) {
        trackRef.current?.stop();
        finish(text);
      } else {
        setNotice(IMAGE_NO_QR);
      }
    } catch {
      setNotice(IMAGE_FAILED);
    }
  };

  const message = notice ?? error;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quét mã QR"
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#3a3537] text-white"
    >
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-hidden
        className="absolute inset-0 size-full object-cover"
      />

      {/* Đầu màn: nút lùi + "Quét mã", đèn nếu máy có */}
      <div className="relative z-10 flex items-center gap-3 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="inline-flex size-11 items-center justify-center rounded-full bg-black/45 hover:bg-black/60"
        >
          <Icon name="chevron-right" size={22} className="rotate-180" />
        </button>
        <span className="flex-1 text-xl font-semibold [text-shadow:0_1px_4px_rgba(0,0,0,0.35)]">Quét mã</span>
        {torchOk && (
          <button
            type="button"
            onClick={() => void toggleTorch()}
            aria-pressed={torchOn}
            aria-label="Đèn"
            className={`inline-flex size-11 items-center justify-center rounded-full ${torchOn ? "bg-white text-black" : "bg-black/45 hover:bg-black/60"}`}
          >
            <Icon name="bolt" size={20} />
          </button>
        )}
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center gap-6 px-6">
        <p className="relative z-10 inline-flex items-center gap-2 rounded-full border border-white/70 bg-brand px-4 py-2 text-sm font-semibold shadow-[0_4px_16px_rgba(216,45,139,0.35)]">
          <Icon name="qr" size={18} />
          Quét mã QR demo của Momchi
        </p>
        <div className="relative aspect-square w-[min(70vw,300px)] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
          {CORNERS.map((c) => (
            <span key={c} aria-hidden className={`absolute size-9 border-white ${c}`} />
          ))}
          {!starting && !error && (
            <span aria-hidden className="qr-scanline absolute inset-x-4 h-0.5 rounded-full bg-brand/90 shadow-[0_0_12px_rgba(216,45,139,0.9)]" />
          )}
          {starting && !error && (
            <span className="absolute inset-0 flex items-center justify-center text-sm text-white/80">
              Đang mở camera…
            </span>
          )}
        </div>
        <p aria-live="polite" role="status" className="relative z-10 min-h-6 max-w-sm text-center text-sm font-medium text-white">
          {message ? <span className="inline-block rounded-xl bg-black/60 px-3 py-1.5">{message}</span> : "Đưa mã QR vào khung"}
        </p>

        {/* Nút tròn nổi bên phải, như ví thật */}
        <div className="absolute right-4 bottom-4 z-10 flex flex-col items-center gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={(e) => void onFile(e)}
            className="sr-only"
            tabIndex={-1}
            aria-label="Ảnh có mã QR"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Chọn ảnh có mã QR"
            className="flex size-14 items-center justify-center rounded-full bg-white text-ink shadow-[0_4px_12px_rgba(0,0,0,0.25)] hover:bg-white/90"
          >
            <Icon name="image" size={24} />
          </button>
          <span aria-hidden className="text-sm font-semibold [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">Chọn ảnh QR</span>
        </div>
      </div>

      {(onSamples || onReceive) && (
        <nav
          aria-label="Cách thanh toán"
          className="relative z-10 grid grid-cols-3 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] text-xs"
        >
          <TabButton icon="list" label="Mã mẫu" onClick={onSamples} />
          <span aria-current="page" className="relative flex min-h-16 flex-col items-center justify-center gap-1 font-semibold text-brand-text">
            <span aria-hidden className="absolute top-0 h-1 w-14 rounded-b-full bg-brand" />
            <Icon name="qr" size={22} />
            Quét mã QR
          </span>
          <TabButton icon="money-bag" label="QR nhận tiền" onClick={onReceive} />
        </nav>
      )}
    </div>
  );
}

function TabButton({ icon, label, onClick }: { icon: IconName; label: string; onClick?: () => void }) {
  if (!onClick) return <span />;
  return (
    <button type="button" onClick={onClick} className="flex min-h-16 flex-col items-center justify-center gap-1 text-muted hover:text-ink">
      <Icon name={icon} size={22} />
      {label}
    </button>
  );
}
