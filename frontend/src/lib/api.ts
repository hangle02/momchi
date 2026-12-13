import type {
  AccountView,
  ActionLog,
  Analysis,
  AuthResult,
  AutonomySettings,
  ChatMessage,
  ChatSessionCreated,
  ChatSessionInfo,
  ClockRequest,
  CohortPrior,
  CohortQuery,
  LoginRequest,
  ManualTransaction,
  Persona,
  Plan,
  PlanApproveRequest,
  PlanRequest,
  ProfileSpec,
  Proposal,
  ProposalDecision,
  ProposalStatus,
  HoldSettleResult,
  RescueConfirmPlanRequest,
  RescueConfirmRequest,
  RescueConfirmResult,
  RescuePlan,
  FamilySetupDraft,
  FamilyStuckDraft,
  FamilyView,
  RescueRequest,
  RouteResult,
  RoutingDecision,
  ReceiptRead,
  ReceiptItemsRead,
  ReceiptItemsRequest,
  ReceiptSplitPreview,
  ReceiptSplitPreviewRequest,
  ReceiptSplitRequest,
  ReceiptSplitResult,
  MonthReport,
  UnlockAsk,
  RoutingOverride,
  SimulatePaymentRequest,
  FundTransferRequest,
  FundTransferResult,
  TransferCheck,
  TransferCheckRequest,
  SimulateRequest,
  SimulationResult,
  SplitPreview,
  SignupRequest,
  TickRequest,
  TickResult,
  Transaction,
  UserState,
} from "./types";
import { clearAuth, getToken } from "./auth";
import { getDemoSession } from "./session";
import { anonId } from "./track";

const BASE = import.meta.env.VITE_API_BASE ?? "";

/** 401 trên dữ liệu tài khoản thật hoặc `/auth/me`: phiên đăng nhập đã hết. */
export function isExpiredSession(path: string, status: number): boolean {
  if (status !== 401) return false;
  const p = path.replace(/%3A/gi, ":");
  return p.startsWith("/users/acct:") || p.startsWith("/auth/me");
}

function onExpired(): void {
  clearAuth();
  try {
    const user = localStorage.getItem("momchi:user");
    if (user?.startsWith("acct:")) localStorage.removeItem("momchi:user");
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined" && window.location) window.location.replace("/?expired=1");
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Mỗi trình duyệt một phiên demo riêng: giám khảo dùng chung hồ sơ không đè dữ liệu nhau.
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Demo-Session": getDemoSession(),
    "X-Anon-Id": anonId(), // tracking: nối request với sự kiện của cùng trình duyệt
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  if (!res.ok) {
    if (isExpiredSession(path, res.status)) onExpired();
    const detail = await res.text();
    throw new Error(`API ${res.status}: ${detail}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function put<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: "PUT", body: JSON.stringify(body) });
}

const u = (userId: string) => `/users/${encodeURIComponent(userId)}`;

/** Giao dịch gửi lên /route: các field còn lại có default ở backend. */
export type TransactionInput = Pick<
  Transaction,
  "id" | "date" | "amount" | "direction" | "merchant"
> &
  Partial<Transaction>;

// userId là id persona ("sinhvien") hoặc tài khoản thật ("acct:<username>", cần Bearer token).
// Persona: backend ghép với header X-Demo-Session thành
// "<persona>:<session>". Endpoint đánh dấu STUB ở backend trả dữ liệu mẫu từ
// backend/data/fixtures/<persona>/, chỉ có cho "sinhvien" và "vanphong" (persona khác trả 501).
export const api = {
  /** Tạo tài khoản thật (201). 409 tên đã có người dùng, 422 sai định dạng. */
  signup: (body: SignupRequest) => post<AuthResult>("/auth/signup", body),
  /** demo_an / demo_binh / demo_chi + mật khẩu demo cũng đăng nhập được (kind "demo"). */
  login: (body: LoginRequest) => post<AuthResult>("/auth/login", body),
  logout: () => post<void>("/auth/logout"),
  me: () => request<AccountView>("/auth/me"),
  /** Tài khoản thật kể về mình: backend dựng 6 tháng lịch sử tới hôm qua, đặt lại dữ liệu. */
  setProfile: (spec: ProfileSpec) => put<AccountView>("/auth/me/profile", spec),
  /** Tự ghi một khoản chi / thu hôm nay. */
  recordTransaction: (userId: string, body: ManualTransaction) =>
    post<RouteResult>(`${u(userId)}/transactions`, body),

  health: () => request<{ status: string; llm_provider: string }>("/health"),
  personas: () => request<Persona[]>("/personas"),
  /** Một hồ sơ, kể cả hồ sơ tự tạo (404 nếu không có). */
  persona: (id: string) => request<Persona>(`/personas/${encodeURIComponent(id)}`),
  /** Tạo hồ sơ riêng: backend dựng 6 tháng giao dịch giả lập theo câu trả lời. */
  createProfile: (spec: ProfileSpec) => post<Persona>("/profiles", spec),
  /** Gợi ý mức chi mỗi ngày theo nhóm người giống mình (số liệu Cục Thống kê). */
  suggestDaily: (q: CohortQuery) => post<CohortPrior>("/benchmarks/suggest", q),
  transactions: (userId: string, opts?: { labeled?: boolean }) =>
    request<Transaction[]>(`${u(userId)}/transactions${opts?.labeled ? "?labeled=1" : ""}`),
  readReceipt: (userId: string, body: { image_base64: string; media_type: string }) =>
    post<ReceiptRead>(`${u(userId)}/receipt`, body),
  /** Đọc từng món trên hóa đơn (không đổi state). */
  readReceiptItems: (userId: string, body: ReceiptItemsRequest) =>
    post<ReceiptItemsRead>(`${u(userId)}/receipt/items`, body),
  /** Gợi ý chia các món vào Quỹ (không đổi state). */
  receiptSplitPreview: (userId: string, body: ReceiptSplitPreviewRequest) =>
    post<ReceiptSplitPreview>(`${u(userId)}/receipt/split-preview`, body),
  /** Chia theo hóa đơn: có tx_id thì các Quỹ trả lại Quỹ đã trả (hoàn tác được); không có thì ghi
   *  tiền mặt theo từng Quỹ. 409 đã chia rồi, 422 tổng không khớp / Quỹ không dùng được. */
  splitReceipt: (userId: string, body: ReceiptSplitRequest) =>
    post<ReceiptSplitResult>(`${u(userId)}/receipt/split`, body),

  state: (userId: string) => request<UserState>(`${u(userId)}/state`),
  /** "Đặt lại demo": về trạng thái ban đầu (tiền ở ví, chưa có Quỹ, hôm nay = 2/11/2026). */
  reset: (userId: string) => post<UserState>(`${u(userId)}/reset`),
  /** Đổi "hôm nay" (VD sang ngày rescue_scenario.date). */
  setClock: (userId: string, date: string) =>
    post<UserState>(`${u(userId)}/clock`, { date } satisfies ClockRequest),
  /** `observed`: tài khoản thật chỉ tính khoản đã tự ghi (màn Nhìn lại), bỏ nền ước tính từ câu trả lời. */
  analysis: (userId: string, opts?: { observed?: boolean }) =>
    request<Analysis>(`${u(userId)}/analysis${opts?.observed ? "?observed=1" : ""}`),
  plan: (userId: string, body: PlanRequest = {}) => post<Plan>(`${u(userId)}/plan`, body),
  /** Duyệt kế hoạch: tạo Quỹ + quy tắc, chia tiền trong ví. 409 nếu đã duyệt, 422 nếu sai
   *  (detail = danh sách lỗi tiếng Việt). */
  approvePlan: (userId: string, body: PlanApproveRequest) =>
    post<UserState>(`${u(userId)}/plan/approve`, body),
  /** Xem trước tiền trong ví sẽ chuyển vào Quỹ nào khi duyệt `plan` (không đổi gì, không gọi AI).
   *  409 nếu đã duyệt, 422 nếu kế hoạch sai, như /plan/approve. */
  splitPreview: (userId: string, plan: Plan) =>
    post<SplitPreview>(`${u(userId)}/plan/split-preview`, { plan }),
  simulate: (userId: string, body: SimulateRequest = {}) =>
    post<SimulationResult>(`${u(userId)}/simulate`, body),
  /** Chạy quy tắc Quỹ cho "hôm nay" (ví đệm, giữ tiền hóa đơn, góp, quét phần dư, nhắc đồ dùng).
   *  Chạy lại cùng ngày không làm hai lần. */
  tick: (userId: string, body: TickRequest = {}) =>
    post<TickResult>(`${u(userId)}/tick`, body),

  /** Trừ đúng Quỹ cho một khoản chi mới (theo số dư ví thật và Quyền của Momchi). */
  route: (userId: string, tx: TransactionInput) => post<RouteResult>(`${u(userId)}/route`, tx),
  /** Demo: giả lập thanh toán hôm nay, VD { merchant: "Grab", raw_desc: "GrabFood - đơn đồ ăn",
   *  amount: 85000, channel: "linked" }. */
  simulatePayment: (userId: string, body: SimulatePaymentRequest) =>
    post<RouteResult>(`${u(userId)}/simulate-payment`, body),
  /** Màn xác nhận thanh toán: Quỹ Momchi sẽ trừ (fund_id, null = chưa rõ). Không đổi state. */
  routePreview: (userId: string, body: SimulatePaymentRequest) =>
    post<RoutingDecision>(`${u(userId)}/route-preview`, body),
  /** Chốt chặn chuyển tiền: chỉ chấm dấu hiệu, không chuyển tiền. */
  transferCheck: (userId: string, body: TransferCheckRequest) =>
    post<TransferCheck>(`${u(userId)}/transfer-check`, body),
  /** Chuyển quỹ: người dùng tự chuyển giữa Quỹ / ví (422 sai luật, 409 chưa duyệt kế hoạch). */
  fundTransfer: (userId: string, body: FundTransferRequest) =>
    post<FundTransferResult>(`${u(userId)}/funds/transfer`, body),
  /** Tổng kết tháng (mặc định tháng trước). */
  monthReport: (userId: string, month?: string) =>
    request<MonthReport>(`${u(userId)}/month-report${month ? `?month=${encodeURIComponent(month)}` : ""}`),
  /** Biến đề xuất chỉnh tỉ lệ thành Lời dặn chờ duyệt (409 nếu Quỹ không có đề xuất). */
  applyMonthSuggestion: (userId: string, fundId: string, percent: number, month?: string) =>
    post<Proposal>(
      `${u(userId)}/month-report/suggestion${month ? `?month=${encodeURIComponent(month)}` : ""}`,
      { fund_id: fundId, percent },
    ),
  /** Khóa mức 1: Momchi không tự chuyển tiền vào / ra Quỹ (bạn vẫn dùng được). */
  setAiLock: (userId: string, fundId: string, locked: boolean) =>
    put<UserState>(`${u(userId)}/funds/${encodeURIComponent(fundId)}/ai-lock`, { locked }),
  /** Khóa để dành tới `until` (hoặc kéo dài). Bỏ khóa chỉ khi đã hết hạn. */
  setSavingLock: (userId: string, fundId: string, until: string) =>
    put<UserState>(`${u(userId)}/funds/${encodeURIComponent(fundId)}/saving-lock`, { until }),
  clearSavingLock: (userId: string, fundId: string) =>
    request<UserState>(`${u(userId)}/funds/${encodeURIComponent(fundId)}/saving-lock`, { method: "DELETE" }),
  /** Xin mở trước hạn: chờ 24 giờ, chưa chuyển tiền. 422 sai tên Quỹ / lý do ngắn / số tiền. */
  askUnlock: (userId: string, fundId: string, body: UnlockAsk) =>
    post<UserState>(`${u(userId)}/funds/${encodeURIComponent(fundId)}/saving-lock/unlock`, body),
  cancelUnlock: (userId: string, fundId: string) =>
    request<UserState>(`${u(userId)}/funds/${encodeURIComponent(fundId)}/saving-lock/unlock`, {
      method: "DELETE",
    }),
  /** Hết giờ chờ: rút số đã xin về ví (409 nếu chưa tới giờ). */
  completeUnlock: (userId: string, fundId: string) =>
    post<UserState>(`${u(userId)}/funds/${encodeURIComponent(fundId)}/saving-lock/unlock/complete`),
  addRoutingOverride: (userId: string, override: RoutingOverride) =>
    post<RoutingOverride[]>(`${u(userId)}/routing-overrides`, override),

  rescue: (userId: string, body: RescueRequest) => post<RescuePlan>(`${u(userId)}/rescue`, body),
  /** Nhà Mình: ba mẹ kể một câu → bản nháp thiết lập (không đổi state). */
  familyParseSetup: (userId: string, text: string) =>
    post<FamilySetupDraft>(`${u(userId)}/family/parse-setup`, { text }),
  /** Nhà Mình: 3 câu nhắn mềm cho "Con hơi kẹt" (AI không thấy số dư, câu không có số). */
  // Nhà Mình trên backend: nhà mình đang ở, ghi kèm version (409 khi bên kia vừa ghi), tham gia / rời bằng mã.
  familyGet: (userId: string) => request<FamilyView>(`${u(userId)}/family`),
  familyPut: (userId: string, data: unknown, version: number) =>
    put<FamilyView>(`${u(userId)}/family`, { data, version }),
  /** Ba mẹ chuyển tiền cho con: trừ Quỹ và lưu Nhà Mình (đã cộng cho con) trong một request. */
  familyPay: (
    userId: string,
    body: { data: unknown; version: number; child_id: string; incoming_id: string; fund_id: string; amount: number },
  ) => post<{ family: FamilyView; state: UserState }>(`${u(userId)}/family/pay`, body),
  familyJoin: (userId: string, code: string) => post<FamilyView>(`${u(userId)}/family/join`, { code }),
  familyLeave: (userId: string) => post<FamilyView>(`${u(userId)}/family/leave`),
  familyRemove: (userId: string, memberId: string) =>
    post<FamilyView>(`${u(userId)}/family/remove`, { member_id: memberId }),

  familyStuckMessages: (userId: string, body: { reason: "rent" | "self"; due_in_days?: number | null }) =>
    post<FamilyStuckDraft>(`${u(userId)}/family/stuck-messages`, body),
  confirmRescue: (userId: string, planId: string, body: RescueConfirmRequest = {}) =>
    post<UserState>(`${u(userId)}/rescue/${encodeURIComponent(planId)}/confirm`, body),
  /** "Gom & thanh toán": lớp 1 + Lời dặn lớp 2 + câu kết (đầy đủ hơn confirmRescue). */
  confirmRescuePlan: (userId: string, body: RescueConfirmPlanRequest) =>
    post<RescueConfirmResult>(`${u(userId)}/rescue/confirm`, body),

  /** Chốt khoản tiền đã gom: thực tế hết `spent` (null = không dùng nữa), phần thừa về lại đúng Quỹ. */
  settleHold: (userId: string, holdId: string, spent: number | null) =>
    post<HoldSettleResult>(`${u(userId)}/holds/${encodeURIComponent(holdId)}/settle`, { spent }),

  /** Xóa khoản dự định khỏi Lịch tiền (chỉ là lời nhắc, không có tiền nào di chuyển). */
  cancelPlanned: (userId: string, plannedId: string) =>
    request<UserState>(`${u(userId)}/planned/${encodeURIComponent(plannedId)}`, { method: "DELETE" }),

  /** Quỹ nhóm tạm: ghi một lần người thân góp (không đổi ví / Quỹ của mình). */
  contributeGroupFund: (userId: string, groupId: string, amount: number, who: string) =>
    post<UserState>(`${u(userId)}/group-funds/${encodeURIComponent(groupId)}/contribute`, { amount, who }),
  /** Rút tiền Quỹ nhóm về ví (`amount` bỏ trống = rút hết). */
  withdrawGroupFund: (userId: string, groupId: string, amount?: number) =>
    post<UserState>(
      `${u(userId)}/group-funds/${encodeURIComponent(groupId)}/withdraw`,
      amount ? { amount } : {},
    ),
  /** Đóng Quỹ nhóm (đã rút hết tiền về ví). */
  closeGroupFund: (userId: string, groupId: string) =>
    post<UserState>(`${u(userId)}/group-funds/${encodeURIComponent(groupId)}/close`, {}),

  /** Hỏi Momchi: câu trả lời + Lời dặn mới (chưa áp dụng; "Cơm trưa 55k" thì ghi luôn khoản
   *  tiền mặt vào đúng Quỹ, hoàn tác được trong Nhật ký). */
  chat: (userId: string, text: string) => post<ChatMessage>(`${u(userId)}/chat`, { text }),
  /** Tin nhắn của một cuộc trò chuyện (cũ trước); không truyền `session` = cuộc hiện tại. */
  chatHistory: (userId: string, session?: string) =>
    request<ChatMessage[]>(
      `${u(userId)}/chat${session ? `?session=${encodeURIComponent(session)}` : ""}`,
    ),
  /** Các cuộc trò chuyện có tin nhắn, mới nhất trước. */
  chatSessions: (userId: string) => request<ChatSessionInfo[]>(`${u(userId)}/chat/sessions`),
  /** "Cuộc trò chuyện mới": tạo và đặt làm hiện tại (Momchi không mang ngữ cảnh cũ sang). */
  newChatSession: (userId: string) => post<ChatSessionCreated>(`${u(userId)}/chat/sessions`),
  /** "Tiếp tục trò chuyện này": đặt một cuộc cũ (id từ chatSessions) làm hiện tại. */
  switchChatSession: (userId: string, session: string) =>
    put<ChatSessionCreated>(`${u(userId)}/chat/sessions/current`, { session }),
  /** Lời dặn, mới nhất trước; truyền status để lọc (VD "pending"). */
  proposals: (userId: string, status?: ProposalStatus) =>
    request<Proposal[]>(
      `${u(userId)}/proposals${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    ),
  /** Duyệt: lúc này mới áp dụng. 409 nếu không còn chờ / không đủ tiền, 422 nếu thiếu lựa chọn
   *  (routing_confirm: fund_id; transfer thiếu Quỹ nguồn: fund_id). */
  approveProposal: (userId: string, pid: string, body?: ProposalDecision) =>
    post<Proposal>(`${u(userId)}/proposals/${encodeURIComponent(pid)}/approve`, body),
  rejectProposal: (userId: string, pid: string) =>
    post<Proposal>(`${u(userId)}/proposals/${encodeURIComponent(pid)}/reject`),

  autonomy: (userId: string) => request<AutonomySettings>(`${u(userId)}/autonomy`),
  updateAutonomy: (userId: string, settings: AutonomySettings) =>
    put<AutonomySettings>(`${u(userId)}/autonomy`, settings),
  actionsLog: (userId: string) => request<ActionLog[]>(`${u(userId)}/actions-log`),
  undoAction: (userId: string, aid: string) =>
    post<ActionLog>(`${u(userId)}/actions-log/${encodeURIComponent(aid)}/undo`),
};
