import qrcode from "qrcode-generator";

/** Chuỗi "nhị phân" mỗi ký tự là một byte UTF-8: thư viện lấy mỗi ký tự 1 byte (charCode & 0xff),
 *  đưa thẳng chữ có dấu vào thì hỏng, đổi trước thì mã QR ghi đúng UTF-8. */
function utf8Binary(text: string): string {
  return Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join("");
}

/** Ma trận mô-đun của mã QR (true = ô đen). Mức sửa lỗi M, tự chọn kích thước. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(utf8Binary(text), "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** Đường vẽ SVG: mỗi ô đen là một hình vuông 1x1 trong hệ tọa độ mô-đun. */
export function qrPath(matrix: boolean[][], margin = 2): string {
  const parts: string[] = [];
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) parts.push(`M${c + margin} ${r + margin}h1v1h-1z`);
    }),
  );
  return parts.join("");
}

/** Mã QR dạng SVG nội tuyến (không dùng dangerouslySetInnerHTML). */
export default function QrCodeSvg({
  text,
  label,
  className = "",
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const margin = 2;
  const m = qrMatrix(text);
  const size = m.length + margin * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={qrPath(m, margin)} fill="#000" />
    </svg>
  );
}
