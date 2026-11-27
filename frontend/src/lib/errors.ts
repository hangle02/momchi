/** Câu lỗi thân thiện cho ErrorState (không đổ lỗi cho người dùng). */
export function friendlyError(err: unknown): { title?: string; message?: string } {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.startsWith("API 501")) {
    return {
      title: "Hồ sơ này chưa có dữ liệu mẫu",
      message:
        "Phần này của Momchi đang được chuẩn bị cho hồ sơ bạn chọn. Bạn thử hồ sơ Sinh viên hoặc Văn phòng nha.",
    };
  }
  return {};
}

/** Mã HTTP trong lỗi của `api.ts` ("API 409: ..."), `null` nếu không phải lỗi API. */
export function apiStatus(err: unknown): number | null {
  const m = (err instanceof Error ? err.message : String(err ?? "")).match(/^API (\d{3})/);
  return m ? Number(m[1]) : null;
}

/** Các dòng lỗi tiếng Việt trong `detail` của backend (chuỗi hoặc danh sách chuỗi). */
export function apiDetailLines(err: unknown): string[] {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const body = msg.replace(/^API \d{3}:\s*/, "");
  try {
    const detail = (JSON.parse(body) as { detail?: unknown }).detail;
    if (typeof detail === "string") return [detail];
    if (Array.isArray(detail)) return detail.filter((x): x is string => typeof x === "string");
  } catch {
    /* không phải JSON */
  }
  return [];
}

export type ApproveFailure =
  | { kind: "already_approved"; message: string }
  | { kind: "invalid"; message: string; details: string[] }
  | { kind: "other"; message: string };

/** Câu thân thiện khi "Duyệt kế hoạch" thất bại (POST /plan/approve: 409 đã duyệt, 422 sai). */
export function approveFailure(err: unknown, opts: { real?: boolean } = {}): ApproveFailure {
  const status = apiStatus(err);
  if (status === 409) {
    return {
      kind: "already_approved",
      message: opts.real
        ? "Bạn đã có kế hoạch rồi. Bạn xem các Quỹ ở Tổng quan, hoặc Bắt đầu lại để lập kế hoạch mới nha."
        : "Kế hoạch của hồ sơ này đã được duyệt rồi. Bạn xem các Quỹ ở Tổng quan, hoặc đặt lại demo để lập kế hoạch mới nha.",
    };
  }
  if (status === 422) {
    return {
      kind: "invalid",
      message: "Momchi chưa duyệt được vì kế hoạch còn chỗ chưa khớp. Bạn quay lại sửa giúp Momchi nha:",
      details: apiDetailLines(err),
    };
  }
  return {
    kind: "other",
    message: "Momchi chưa lưu được kế hoạch. Bạn bấm Duyệt kế hoạch lần nữa giúp Momchi nha.",
  };
}

export interface DecisionFailure {
  /** Câu hiển thị cho người dùng. */
  message: string;
  /** true = lỗi mạng / 5xx: bạn thử lại được. false = backend đã từ chối kèm lý do. */
  retryable: boolean;
  status: number | null;
}

/** Lỗi khi duyệt / bỏ qua Lời dặn hoặc hoàn tác: 409/422 (và 4xx khác có lý do) hiện đúng lý do
 *  tiếng Việt của backend; chỉ lỗi mạng / 5xx mới dùng câu "thử lại". */
export function decisionFailure(err: unknown, retryText: string): DecisionFailure {
  const status = apiStatus(err);
  if (status != null && status >= 400 && status < 500) {
    const lines = apiDetailLines(err);
    if (lines.length > 0) return { message: lines.join(" "), retryable: false, status };
  }
  return { message: retryText, retryable: true, status };
}

/** 409 "Việc này đã được hoàn tác rồi" → UI đánh dấu đã hoàn tác thay vì báo lỗi. */
export function isAlreadyUndone(err: unknown): boolean {
  return apiStatus(err) === 409 && apiDetailLines(err).some((l) => /đã được hoàn tác/i.test(l));
}

export type DecisionOutcome = { local: true } | { local: false; message: string };

/** Duyệt / bỏ qua Lời dặn thất bại. Endpoint chưa có (404/501): nhắc đồ dùng và Bỏ qua (không
 *  chuyển tiền) ghi nhận tại chỗ. Còn lại báo lý do của backend (409/422) hoặc câu thử lại. */
export function proposalDecisionOutcome(
  err: unknown,
  opts: { approve: boolean; kind: string },
): DecisionOutcome {
  const status = apiStatus(err);
  if ((status === 404 || status === 501) && (!opts.approve || opts.kind === "restock_reminder")) {
    return { local: true };
  }
  const retry = opts.approve
    ? "Momchi chưa duyệt được Lời dặn này, bạn thử lại giúp Momchi nha. Tiền chưa chuyển."
    : "Momchi chưa bỏ qua được Lời dặn này, bạn thử lại giúp Momchi nha.";
  return { local: false, message: decisionFailure(err, retry).message };
}
