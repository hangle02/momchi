// Trạng thái "tạo lại kế hoạch" của màn Kế hoạch Quỹ (gửi mục tiêu / về kế hoạch gốc). Thuần, dễ test.

export interface RegenState {
  busy: boolean;
  error: unknown;
  note: string | null;
  /** Mục tiêu của lần thử gần nhất (null = "Về kế hoạch gốc"): "Thử lại" làm lại đúng thao tác này. */
  lastGoal: string | null;
}

export const REGEN_IDLE: RegenState = { busy: false, error: null, note: null, lastGoal: null };

export function regenStart(goal: string | null): RegenState {
  return { busy: true, error: null, note: null, lastGoal: goal };
}

export function regenDone(goal: string | null): RegenState {
  return {
    busy: false,
    error: null,
    lastGoal: goal,
    note: goal
      ? `Momchi đã tính lại kế hoạch với mục tiêu "${goal}". Bạn xem lại các Quỹ bên dưới nha.`
      : "Đã về kế hoạch gốc Momchi đề xuất.",
  };
}

export function regenFail(prev: RegenState, error: unknown): RegenState {
  return { busy: false, error, note: null, lastGoal: prev.lastGoal };
}

/** Mục tiêu dùng cho nút "Thử lại": đúng thao tác vừa thất bại, không phụ thuộc ô nhập hiện tại. */
export function retryGoal(state: RegenState): string | null {
  return state.lastGoal;
}

/** Nội dung ô mục tiêu sau khi tạo lại thành công: khớp `draft.goal`. */
export function goalInputFor(goal: string | null): string {
  return goal ?? "";
}
