// Màn "Cần tiền gấp" (design.md §7D, spec rescue-chat-permissions R1; bố cục: momchi-ui-spec §6).
// Mọi con số do backend tính (rules/rescue.py); màn này chỉ nhập yêu cầu, cho chỉnh thanh kéo và
// gửi "Gom & thanh toán". Nguồn lớp 2 chỉ là gợi ý + tin soạn sẵn: Momchi không gửi thay.
//
// Desktop (≥1024): hai cột, 5fr + 7fr, gap 16 (≈ 440 + 16 + 664 = 1120). Trái: yêu cầu (số tiền, lý do,
// Cần/Muốn, tình huống mẫu). Phải: Momchi sẽ làm gì (trước khi có phương án: câu giải thích + các Quỹ
// đang có; sau: kết luận, nguồn, lịch hoàn trả, D-3, rủi ro, lớp 2). Điện thoại: một cột.
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { RescueConfirmSheet, RescueReceipt } from "../components/pay/RescueConfirm";
import CopyMessage from "../components/ui/CopyMessage";
import { StartOnboarding } from "../components/funds/FundGrid";
import FundMark from "../components/funds/FundMark";
import RescueFundBars from "../components/rescue/RescueFundBars";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
import MomchiBubble from "../components/ui/MomchiBubble";
import Money from "../components/ui/Money";
import { ErrorState, SkeletonCards } from "../components/ui/States";
import { api } from "../lib/api";
import { isRealUser } from "../lib/auth";
import { daysBetween } from "../lib/coverage";
import { decisionFailure, friendlyError } from "../lib/errors";
import { fundTone, toneLine } from "../lib/fundStyle";
import { isGroupFund, sourceMessage, stripEmoji } from "../lib/proposalView";
import { formatFullDate, formatShortDate, formatShortVND, getCurrentUser } from "../lib/format";
import {
  DEMO_TODAY,
  adjustmentsOf,
  certaintyLabel,
  checkpointSentence,
  conclusion,
  confirmLabel,
  confirmMode,
  fundTakeRows,
  gathered,
  isPlanAlreadyDone,
  loadRescuePlan,
  layer1Sources,
  layer2Sources,
  parseAmount,
  payNowShortfall,
  repaySchedule,
  requestFromNav,
  rescueFromNav,
  rescueRequestBody,
  scenarioRequest,
  sliderMax,
  sourceWhy,
} from "../lib/rescue";
import type {
  Persona,
  Proposal,
  RescueConfirmResult,
  RescuePlan,
  RescueRequest,
  RescueSource,
  RescueSourceKind,
  UserState,
} from "../lib/types";
import { WALLET_ID } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { refreshState, setUserState, useUserState } from "../lib/userState";

const KIND_LABEL: Record<RescueSourceKind, string> = {
  fund: "Ứng từ Quỹ",
  reduce_need: "Giảm số tiền cần chi",
  frugal_mode: "Tằn tiện tạm thời",
  pause_subscription: "Tạm dừng gói đăng ký",
  collect_receivable: "Nhắc bạn bè trả nợ",
  group_fund: "Quỹ nhóm tạm nhờ gia đình",
  extra_income: "Khoản thu thêm",
  credit: "Vay / trả sau",
};

const FIELD =
  "h-11 w-full rounded-xl border border-control bg-surface px-3 text-base font-normal text-ink placeholder:text-faint lg:h-10 lg:text-sm";

/** Desktop: mở sẵn chi tiết phương án (đủ chỗ ở cột phải). */
function isWide(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(min-width: 1024px)").matches ?? false);
}

export default function Rescue() {
  const user = getCurrentUser()!;
  const { state, error, loading, reload } = useUserState(user);
  if (!state && loading) return <SkeletonCards count={2} label="Momchi đang mở các Quỹ…" />;
  if (!state) return <ErrorState {...friendlyError(error)} onRetry={reload} />;
  if (!state.plan_approved || state.funds.length === 0) return <StartOnboarding />;
  return <RescueFlow user={user} state={state} />;
}

type Step = "form" | "plan" | "done";

function RescueFlow({ user, state }: { user: string; state: UserState }) {
  const location = useLocation();
  // Từ Lời dặn chat ({ request }) hoặc từ thanh toán thiếu tiền ({ rescue }, kèm `payment`).
  const fromPay = useMemo(() => rescueFromNav(location.state), [location.state]);
  const fromChat = useMemo(() => requestFromNav(location.state) ?? fromPay, [location.state, fromPay]);
  // Tài khoản thật không có tình huống mẫu (đi theo ngày thật, không đổi đồng hồ demo).
  const personaState = useAsync(async (): Promise<Persona | undefined> => {
    if (isRealUser(user)) return undefined;
    const list = await api.personas();
    return list.find((p) => p.id === user);
  }, [user]);
  const persona: Persona | undefined = personaState.data ?? undefined;
  const scenario = persona ? scenarioRequest(persona) : null;

  const [step, setStep] = useState<Step>("form");
  const [amountText, setAmountText] = useState(fromChat ? String(fromChat.amount) : "");
  const [reason, setReason] = useState(fromChat?.reason ?? "");
  const [isNeed, setIsNeed] = useState(fromChat?.is_need ?? true);
  const [story, setStory] = useState("");
  const [plan, setPlan] = useState<RescuePlan | null>(null);
  const [values, setValues] = useState<Record<string, number>>({});
  const [result, setResult] = useState<RescueConfirmResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [stale, setStale] = useState(false);
  // Đã bấm "Dùng tình huống mẫu": backend nạp trạng thái ngay trước sự cố (kể cả khi phiên đã duyệt kế hoạch).
  // Cờ dùng 1 lần: tắt ngay khi backend đã nạp trạng thái mẫu, khi đặt lại, sửa yêu cầu, về ngày demo.
  const [usingSample, setUsingSample] = useState(false);
  // Phương án đã được thực hiện từ trước (409): hiện thẻ Xong thay vì báo lỗi.
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [wide] = useState(isWide);

  const reset = () => {
    setUsingSample(false);
    setAlreadyDone(false);
    setStep("form");
    setPlan(null);
    setResult(null);
    setMessage("");
    setStale(false);
  };

  const requestPlan = async (req: RescueRequest) => {
    setBusy(true);
    setMessage("");
    setStale(false);
    try {
      // Backend có thể vừa nạp trạng thái mẫu: tải lại state trước khi hiện thanh kéo.
      const loaded = await loadRescuePlan(req, {
        rescue: (r) => api.rescue(user, r),
        refresh: () => refreshState(user),
      });
      if (req.scenario) setUsingSample(false);
      setPlan(loaded.plan);
      setValues(loaded.values);
      setStep("plan");
    } catch (e) {
      setMessage(
        decisionFailure(e, "Momchi chưa lập được phương án, bạn thử lại giúp Momchi nha. Tiền chưa động tới.")
          .message,
      );
    } finally {
      setBusy(false);
    }
  };

  const useScenario = async () => {
    const rs = persona?.rescue_scenario;
    if (!rs || !scenario) return;
    setBusy(true);
    setMessage("");
    try {
      // Phương án luôn lập cho "hôm nay": đổi đồng hồ demo sang ngày xảy ra sự cố mẫu.
      setUserState(user, await api.setClock(user, rs.date));
      setAmountText(String(scenario.amount));
      setReason(scenario.reason);
      setIsNeed(scenario.is_need ?? true);
      setStory(rs.story);
      setUsingSample(true);
    } catch (e) {
      setMessage(
        decisionFailure(e, "Momchi chưa đổi sang ngày của tình huống mẫu được, bạn thử lại nha.").message,
      );
    } finally {
      setBusy(false);
    }
  };

  // Mở từ một thanh toán quét mã bị thiếu tiền: lập phương án ngay cho đúng hóa đơn đó (chỉ là
  // bản nháp, chưa đồng nào di chuyển cho tới khi bấm "Gom & trả …"). Một lần mỗi lần mở.
  const autoPlanned = useRef(false);
  useEffect(() => {
    if (autoPlanned.current || !fromPay?.payment) return;
    autoPlanned.current = true;
    void requestPlan(rescueRequestBody(fromPay, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromPay]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseAmount(amountText);
    if (amount == null) {
      setMessage("Bạn nhập giúp Momchi số tiền cần nha, VD 1,5tr hoặc 500k.");
      return;
    }
    if (!reason.trim()) {
      setMessage("Bạn cho Momchi biết lý do cần tiền nha, để Momchi chọn cách phù hợp.");
      return;
    }
    // Còn nguyên số tiền của hóa đơn gốc thì giữ `payment`: Momchi gom rồi trả đúng cửa hàng đó.
    const payment = fromPay?.payment && amount === fromPay.amount ? fromPay.payment : null;
    void requestPlan(
      rescueRequestBody({ amount, reason: reason.trim(), is_need: isNeed, payment }, usingSample),
    );
  };

  const confirm = async () => {
    if (!plan) return;
    setBusy(true);
    setMessage("");
    setStale(false);
    try {
      const res = await api.confirmRescuePlan(user, {
        plan,
        adjustments: adjustmentsOf(plan, values),
        mode: confirmMode(plan),
      });
      setUserState(user, res.state);
      setUsingSample(false);
      setAlreadyDone(false);
      setResult(res);
      setStep("done");
    } catch (e) {
      if (isPlanAlreadyDone(e)) {
        setUsingSample(false);
        const fresh = (await refreshState(user)) ?? state;
        setAlreadyDone(true);
        setResult({
          state: fresh,
          plan,
          action: null,
          proposals: [],
          transaction: null,
          message: "Phương án này đã được thực hiện rồi nha, Momchi đã cập nhật lại các Quỹ cho bạn.",
        });
        setStep("done");
        return;
      }
      const f = decisionFailure(e, "Momchi chưa gom được, bạn thử lại giúp Momchi nha. Tiền chưa chuyển.");
      setMessage(f.message);
      // 404 / 409: phương án đã cũ (khác ngày, đã xác nhận); 422: bạn chỉnh lại thanh kéo.
      setStale(f.status === 404 || f.status === 409);
    } finally {
      setBusy(false);
    }
  };

  const regenerate = () => {
    if (plan)
      void requestPlan(
        rescueRequestBody(
          { amount: plan.need, reason: plan.reason, is_need: plan.is_need, payment: plan.payment },
          usingSample,
        ),
      );
  };

  if (step === "done" && result) {
    return (
      <DoneCard
        result={result}
        state={state}
        user={user}
        onAgain={reset}
        alreadyDone={alreadyDone}
        onBackToDemo={() => setUsingSample(false)}
      />
    );
  }

  const planned = step === "plan" && plan != null;
  const parsed = parseAmount(amountText);

  return (
    <div className="flex flex-col gap-4">
      {/* 5fr + 7fr, gap 16. Cột trái ẩn trên điện thoại khi đã có phương án ("Sửa yêu cầu" quay lại). */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section
          aria-labelledby="rescue-form-title"
          className={`card flex-col gap-5 lg:sticky lg:top-8 ${planned ? "hidden lg:flex" : "flex"}`}
        >
          <h2 id="rescue-form-title" className="card-title">
            Bạn cần bao nhiêu
          </h2>

          {fromChat && (
            <p className="-mt-3 text-sm text-muted">
              Momchi điền sẵn theo lời bạn vừa nhắn, bạn xem lại nha.
            </p>
          )}

          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <label className="flex flex-col gap-2 text-sm font-medium text-ink">
              Số tiền cần
              <input
                inputMode="text"
                autoComplete="off"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setUsingSample(false);
                }}
                placeholder="VD 1,5tr hoặc 500k"
                className={`${FIELD} tabular`}
              />
              {parsed != null && (
                <span className="text-xs font-normal text-muted">
                  = <Money amount={parsed} />
                </span>
              )}
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-ink">
              Lý do
              <input
                value={reason}
                maxLength={120}
                onChange={(e) => {
                  setReason(e.target.value);
                  setUsingSample(false);
                }}
                placeholder="VD điện thoại vỡ màn hình"
                className={FIELD}
              />
            </label>
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-medium text-ink">Đây là khoản</legend>
              <div className="flex flex-col gap-2">
                <div className="grid w-full grid-cols-2 gap-1 rounded-full bg-active p-1 sm:w-fit">
                  <Segment active={isNeed} onClick={() => setIsNeed(true)}>
                    Cần
                  </Segment>
                  <Segment active={!isNeed} onClick={() => setIsNeed(false)}>
                    Muốn
                  </Segment>
                </div>
                <p className="text-xs text-muted">
                  {isNeed
                    ? "Hỏng máy, ốm đau…"
                    : "Đi chơi, mua sắm… Không ứng từ Quỹ Nhà hay Dự phòng."}
                </p>
              </div>
            </fieldset>

            {message && !planned && <Alert>{message}</Alert>}
            <button
              type="submit"
              disabled={busy}
              className={`btn ${planned ? "btn-secondary" : "btn-primary"} min-h-11 w-full sm:w-fit`}
            >
              {busy ? "Momchi đang tính…" : planned ? "Tìm lại với yêu cầu này" : "Momchi tìm cách giúp"}
            </button>
          </form>

          {scenario && persona?.rescue_scenario && (
            <div className="well flex flex-col items-start gap-3">
              <p className="text-sm text-ink">
                Xem nhanh tình huống mẫu (ngày{" "}
                <span className="tabular font-semibold">
                  {formatShortDate(persona.rescue_scenario.date)}
                </span>
                ).
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={useScenario}
                className="btn btn-secondary min-h-11 lg:min-h-9"
              >
                Dùng tình huống mẫu
              </button>
            </div>
          )}
          {story && (
            <p role="status" className="well flex items-start gap-2 text-sm text-ink">
              <Icon name="book" size={16} className="mt-0.5 text-muted" />
              {story}
            </p>
          )}
        </section>

        {planned ? (
          <PlanView
            defaultOpen={wide}
            plan={plan}
            state={state}
            values={values}
            onValues={setValues}
            busy={busy}
            message={message}
            stale={stale}
            onConfirm={confirm}
            onRegenerate={regenerate}
            onBack={reset}
          />
        ) : (
          <BeforePlan state={state} />
        )}
      </div>
    </div>
  );
}

function Segment({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-11 items-center justify-center gap-1.5 rounded-full px-8 text-sm lg:h-9 ${
        active
          ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
          : "text-muted hover:text-ink"
      }`}
    >
      {active && <Icon name="check" size={14} />}
      {children}
    </button>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm font-medium text-amber-text">
      <Icon name="alert" size={16} className="mt-0.5" />
      <span>{children}</span>
    </p>
  );
}

const PROMISES: { icon: IconName; text: string }[] = [
  {
    icon: "funds",
    text: "Ứng tạm từ các Quỹ, có lịch hoàn trả.",
  },
  {
    icon: "chat",
    text: "Chưa đủ thì gợi ý cách gom thêm.",
  },
  {
    icon: "lock",
    text: "Không chạm vào Quỹ bạn đã khóa.",
  },
];

/** Cột phải trước khi có phương án: Momchi sẽ làm gì + các Quỹ đang có (dữ liệu tham chiếu). */
function BeforePlan({ state }: { state: UserState }) {
  const funds = [...state.funds].sort((a, b) => b.balance - a.balance);
  const shown = funds.slice(0, 5);
  const total = state.funds.reduce((s, f) => s + f.balance, 0);
  return (
    <section aria-labelledby="rescue-plan-title" className="card flex flex-col gap-4">
      <h2 id="rescue-plan-title" className="card-title">
        Momchi sẽ làm gì
      </h2>
      <ul className="flex flex-col gap-3">
        {PROMISES.map((p) => (
          <li key={p.text} className="flex items-start gap-3 text-sm text-ink">
            <Icon name={p.icon} size={16} className="mt-0.5 text-muted" />
            {p.text}
          </li>
        ))}
      </ul>

      <div className="flex flex-col border-t border-rule pt-4">
        <div className="flex items-baseline justify-between gap-3 pb-1">
          <h3 className="text-sm font-semibold text-ink">Các Quỹ đang có</h3>
          <span className="text-sm text-muted">
            Tổng <Money amount={total} format="short" className="font-semibold text-ink" />
          </span>
        </div>
        <ul className="flex flex-col">
          {shown.map((f) => (
            <li key={f.id} className="flex min-h-12 items-center gap-3 border-b border-rule last:border-b-0">
              <FundMark fund={f} size={32} />
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{f.name}</span>
              {f.ai_locked && (
                <span className="flex flex-none items-center gap-1 text-xs text-muted">
                  <Icon name="lock" size={12} />
                  Đang khóa
                </span>
              )}
              <Money
                amount={f.balance}
                format="short"
                className="w-16 text-right text-sm font-semibold text-ink"
              />
            </li>
          ))}
        </ul>
        {funds.length > shown.length && (
          <Link to="/funds" className="btn-text flex min-h-11 items-center self-start text-sm">
            Xem tất cả ({funds.length})
          </Link>
        )}
      </div>
    </section>
  );
}

// ---------- Phương án ----------

export interface PlanViewProps {
  /** Mở sẵn phần chi tiết (desktop, test). */
  defaultOpen?: boolean;
  plan: RescuePlan;
  state: UserState;
  values: Record<string, number>;
  onValues: (v: Record<string, number>) => void;
  busy: boolean;
  message: string;
  stale: boolean;
  onConfirm: () => void;
  onRegenerate: () => void;
  onBack: () => void;
}

export function PlanView({
  defaultOpen = false,
  plan,
  state,
  values,
  onValues,
  busy,
  message,
  stale,
  onConfirm,
  onRegenerate,
  onBack,
}: PlanViewProps) {
  const [open, setOpen] = useState(defaultOpen);
  const g = gathered(plan, values);
  const takeRows = fundTakeRows(plan, values, state);
  const l2 = layer2Sources(plan);
  const nothing = g.total <= 0 && l2.length === 0;
  // Thanh kéo thấp hơn khoản cần chi thì Momchi không thể trả ngay, dù phương án ban đầu trả được.
  const payNow = g.total >= plan.need;
  const missingToPay = payNowShortfall(plan, values);
  const blocked = plan.pay_now === true && !payNow;
  // Bị chặn mà còn cách gom lớp 2: nút chỉ lưu thành Lời dặn. Không thì chặn hẳn.
  const draftOnly = blocked && l2.length > 0;
  // Tiền thật sự đi (gom đủ, không chỉ lưu Lời dặn): hỏi lại bằng sheet "Xác nhận" như ví thật.
  const [reviewing, setReviewing] = useState(false);
  const movesMoney = payNow && !draftOnly && g.total > 0;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {reviewing && (
        <RescueConfirmSheet
          plan={plan}
          values={values}
          funds={state.funds}
          today={state.today}
          busy={busy}
          error={message}
          onConfirm={onConfirm}
          onClose={() => setReviewing(false)}
        />
      )}
      {plan.question && (
        <MomchiBubble
          actions={
            <button
              type="button"
              onClick={onBack}
              className="btn btn-secondary min-h-11 self-start lg:min-h-9"
            >
              Sửa số tiền
            </button>
          }
        >
          <span className="font-semibold">Momchi hỏi nhỏ: </span>
          {stripEmoji(plan.question)}
        </MomchiBubble>
      )}

      <section aria-label="Kết luận của Momchi" className="card flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold leading-7 text-ink">
            Gom <Money amount={g.target} format="short" /> cho {stripEmoji(plan.reason)}
          </h2>
          <p className="text-xs font-medium text-muted">
            {plan.is_need ? "Khoản cần" : "Khoản muốn"} ·{" "}
            {plan.layer === 1 ? "Xoay từ các Quỹ" : "Cần gom thêm"}
          </p>
        </div>

        <RescueFundBars rows={takeRows} />

        {g.total > 0 && (
          <p
            className={`flex items-center gap-1.5 text-sm font-medium ${g.shortfall > 0 ? "text-amber-text" : "text-mint-text"}`}
          >
            <Icon name={g.shortfall > 0 ? "alert" : "check"} size={16} />
            {g.shortfall > 0 ? (
              <span>
                Gom được <Money amount={g.total} format="short" />, còn thiếu{" "}
                <Money amount={g.shortfall} format="short" />
              </span>
            ) : (
              <span>
                Đủ <Money amount={g.target} format="short" /> rồi
              </span>
            )}
          </p>
        )}

        {takeRows.length > 0 ? (
          // Thanh đã nói tiền đi từ đâu, còn bao nhiêu: lời Momchi gập lại, ai muốn đọc thì mở.
          <details className="group text-sm">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-brand-text">
              Momchi giải thích
              <Icon name="chevron-down" size={16} className="group-open:rotate-180" />
            </summary>
            <p className="pb-1 leading-6 text-muted">{stripEmoji(conclusion(plan))}</p>
          </details>
        ) : (
          <p className="text-sm leading-6 text-muted">{stripEmoji(conclusion(plan))}</p>
        )}
        <p className="text-sm text-muted">
          {payNow
            ? plan.payment
              ? `Gom từ các Quỹ rồi trả ${plan.payment.merchant} luôn, có lịch hoàn trả.`
              : "Gom về Ví MoMo, giữ riêng cho khoản này và tự có lịch hoàn trả."
            : blocked && !draftOnly
              ? "Kéo thêm nguồn bên dưới cho đủ. Momchi chưa rút tiền nào."
              : "Các Quỹ chưa đủ nên Momchi chưa rút tiền nào. Các cách gom thêm sẽ lưu ở mục Cần duyệt."}
        </p>
        {blocked && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-amber-soft px-3 py-2 text-sm font-medium text-amber-text"
          >
            <Icon name="alert" size={16} className="mt-0.5" />
            <span>
              Kéo thêm <Money amount={missingToPay} format="short" /> để đủ trả ngay
              {draftOnly ? " (hoặc lưu cách gom thêm ở Cần duyệt)." : "."}
            </span>
          </p>
        )}
        {message && (
          <div className="flex flex-col items-start gap-2">
            <Alert>{message}</Alert>
            {stale && (
              <button
                type="button"
                disabled={busy}
                onClick={onRegenerate}
                className="btn btn-secondary min-h-11 lg:min-h-9"
              >
                Lập lại phương án
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
          <button
            type="button"
            disabled={busy || nothing || (blocked && !draftOnly)}
            onClick={movesMoney ? () => setReviewing(true) : onConfirm}
            className="btn btn-primary min-h-11 w-full sm:w-fit"
          >
            {busy ? "Đang gom…" : confirmLabel(plan, draftOnly)}
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="rescue-details"
            onClick={() => setOpen((v) => !v)}
            className="btn-text flex min-h-11 items-center gap-1 text-sm"
          >
            {open ? "Ẩn chi tiết" : "Xem chi tiết"}
            <Icon name="chevron-down" size={16} className={open ? "rotate-180" : ""} />
          </button>
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-ink sm:ml-auto"
          >
            <Icon name="undo" size={16} />
            Sửa yêu cầu
          </button>
        </div>
      </section>

      {open && (
        <section id="rescue-details" aria-label="Chi tiết phương án" className="card flex flex-col gap-0">
          <SourcesSection plan={plan} state={state} values={values} onValues={onValues} />
          <ScheduleSection plan={plan} state={state} values={values} />
          <CheckpointSection plan={plan} state={state} />
          {plan.risks && plan.risks.length > 0 && (
            <Part title="Cần lưu ý">
              <ul className="flex flex-col gap-2 text-sm text-ink">
                {plan.risks.map((r) => (
                  <li key={r} className="flex items-start gap-2">
                    <Icon name="alert" size={16} className="mt-0.5 text-amber-text" />
                    {stripEmoji(r)}
                  </li>
                ))}
              </ul>
            </Part>
          )}
        </section>
      )}

      {l2.length > 0 && <Layer2Section sources={l2} shortfall={plan.shortfall} />}
    </div>
  );
}

/** Một phần trong thẻ chi tiết: tiêu đề 16/600, các phần cách nhau bằng một đường kẻ 1px. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-rule py-5 first:border-t-0 first:pt-0 last:pb-0">
      <h2 className="card-title">{title}</h2>
      {children}
    </div>
  );
}

function SourcesSection({
  plan,
  state,
  values,
  onValues,
}: {
  plan: RescuePlan;
  state: UserState;
  values: Record<string, number>;
  onValues: (v: Record<string, number>) => void;
}) {
  const l1 = layer1Sources(plan);
  const g = gathered(plan, values);
  return (
    <Part title="Lấy từ đâu">
      {l1.length === 0 && (
        <p className="text-sm text-muted">Các Quỹ chưa có khoản nào dùng được cho việc này.</p>
      )}
      <ul className="flex flex-col gap-4">
        {l1.map((s) => (
          <SourceSlider
            key={s.fund_id}
            source={s}
            plan={plan}
            state={state}
            values={values}
            onValues={onValues}
          />
        ))}
      </ul>
      <dl className="well grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-muted">Đã gom</dt>
        <dd className="text-right font-semibold text-ink">
          <Money amount={g.total} />
        </dd>
        <dt className="text-muted">Cần</dt>
        <dd className="text-right font-semibold text-ink">
          <Money amount={g.target} />
        </dd>
        <dt
          className={`flex items-center gap-1.5 ${g.shortfall > 0 ? "font-medium text-amber-text" : "text-mint-text"}`}
        >
          <Icon name={g.shortfall > 0 ? "alert" : "check"} size={14} />
          {g.shortfall > 0 ? "Còn thiếu" : "Đủ rồi"}
        </dt>
        <dd className="text-right font-semibold text-amber-text">
          {g.shortfall > 0 ? <Money amount={g.shortfall} /> : null}
        </dd>
      </dl>
      {plan.gap != null && plan.gap > plan.need && (
        <p className="text-xs text-muted">
          &quot;Cần&quot; gồm khoản <Money amount={plan.need} format="short" /> và{" "}
          <Money amount={Math.max(0, g.target - plan.need)} format="short" /> tiền ăn tối thiểu đến
          lần có tiền chắc chắn kế tiếp
          {plan.next_income ? (
            <>
              {" "}
              (<span className="tabular">{formatShortDate(plan.next_income)}</span>)
            </>
          ) : null}
          .
        </p>
      )}
    </Part>
  );
}

function SourceSlider({
  source: s,
  plan,
  state,
  values,
  onValues,
}: {
  source: RescueSource;
  plan: RescuePlan;
  state: UserState;
  values: Record<string, number>;
  onValues: (v: Record<string, number>) => void;
}) {
  const fid = s.fund_id!;
  const fund = state.funds.find((f) => f.id === fid);
  const name = stripEmoji(s.label) || (fid === WALLET_ID ? "Ví MoMo" : (fund?.name ?? fid));
  const max = sliderMax(fid, state, plan.is_need, s.max_amount);
  const value = Math.min(values[fid] ?? s.amount, max);
  const locked = fund?.ai_locked ?? false;
  const reserved = !plan.is_need && fund != null && (fund.type === "buffer" || fund.type === "bills");
  const id = `src-${fid}`;
  const why = sourceWhy(s, fund, plan);
  return (
    <li className="flex items-start gap-3">
      <FundMark fund={fund ?? null} size={32} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="min-w-0 truncate text-sm font-medium text-ink">
            {name}
          </label>
          <Money amount={value} className="text-sm font-semibold text-ink" />
        </div>
        <input
          id={id}
          type="range"
          min={0}
          max={max}
          step={1000}
          value={value}
          disabled={max <= 0}
          aria-valuetext={`${value} đồng`}
          onChange={(e) => onValues({ ...values, [fid]: Number(e.target.value) })}
          style={{ accentColor: toneLine(fundTone(fund ?? null)) }}
          className="h-11 w-full disabled:opacity-50 lg:h-8"
        />
        {why && !locked && !reserved && <p className="text-xs text-muted">{why}</p>}
        <p className="flex items-center gap-1 text-xs text-muted">
          {locked ? (
            <>
              <Icon name="lock" size={12} />
              Quỹ này đang khóa với Momchi.
            </>
          ) : reserved ? (
            "Khoản “muốn” không dùng Quỹ này."
          ) : (
            <span>
              Tối đa <Money amount={max} format="short" />
              {fund && max < fund.balance ? " (đã chừa tiền ăn & hóa đơn)" : ""}
            </span>
          )}
        </p>
      </div>
    </li>
  );
}

function ScheduleSection({
  plan,
  state,
  values,
}: {
  plan: RescuePlan;
  state: UserState;
  values: Record<string, number>;
}) {
  const rows = repaySchedule(plan, values, state.funds, state.today);
  return (
    <Part title="Lịch hoàn trả">
      {!plan.pay_now && rows.length > 0 && (
        <p className="text-xs text-muted">
          Lịch này áp dụng khi Momchi thật sự ứng tiền, tức là khi các Quỹ đủ để trả.
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Không ứng từ Quỹ nào nên chưa có gì để hoàn trả.</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li
              key={r.fundId}
              className="flex min-h-11 items-center justify-between gap-3 border-b border-rule text-sm last:border-b-0"
            >
              <span className="text-ink">
                Hoàn <Money amount={r.amount} format="short" className="font-semibold" /> cho {r.fundName}
              </span>
              <span className="tabular shrink-0 text-xs text-muted">
                hạn {formatShortDate(r.repayBy)}
                {r.daysLeft > 0 ? ` · còn ${r.daysLeft} ngày` : r.daysLeft === 0 ? " · hôm nay" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        Có tiền về, Momchi hoàn hạn gần nhất trước (hoàn tác được).
      </p>
    </Part>
  );
}

function CheckpointSection({ plan, state }: { plan: RescuePlan; state: UserState }) {
  if (!plan.checkpoint) return null;
  return (
    <Part title="Điểm kiểm tra D-3">
      <p className="flex items-start gap-2 text-sm text-ink">
        <Icon name="calendar" size={16} className="mt-0.5 text-muted" />
        <span className="tabular">{checkpointSentence(plan.checkpoint, state.today)}</span>
      </p>
      <p className="text-xs text-muted">
        Chưa đủ thì gợi ý gom thêm từ bên ngoài, bạn tự quyết.
      </p>
    </Part>
  );
}

function Layer2Section({ sources, shortfall }: { sources: RescueSource[]; shortfall: number }) {
  return (
    <section aria-labelledby="rescue-l2-title" className="card flex flex-col gap-3">
      <h2 id="rescue-l2-title" className="card-title">
        Cách gom thêm (bạn tự quyết)
      </h2>
      {shortfall > 0 && (
        <p className="text-sm text-muted">
          Còn thiếu ~<Money amount={shortfall} className="font-semibold text-ink" />. Chọn cách hợp với bạn:
        </p>
      )}
      <ul className="flex flex-col">
        {sources.map((s, i) => (
          <li
            key={`${s.kind}-${i}`}
            className="flex flex-col gap-2 border-t border-rule py-4 first:border-t-0 first:pt-1 last:pb-0"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-semibold text-ink">
                {KIND_LABEL[s.kind]}
                <span className="block text-xs font-normal text-muted">{stripEmoji(s.label)}</span>
              </p>
              {s.amount > 0 && (
                <Money amount={s.amount} format="short" className="shrink-0 text-sm font-semibold text-ink" />
              )}
            </div>
            <p className="tabular text-xs text-muted">
              Dự kiến {formatFullDate(s.available_on)} · {certaintyLabel(s.certainty)}
            </p>
            {s.kind === "credit" && (
              <p className="flex items-start gap-1.5 text-xs font-medium text-amber-text">
                <Icon name="alert" size={14} className="mt-0.5" />
                <span>Phương án cuối, có chi phí. Momchi không chủ động mời, bạn cân nhắc thật kỹ nhé.</span>
              </p>
            )}
            {s.message && (
              <CopyMessage
                text={stripEmoji(s.message)}
                title={
                  s.kind === "credit"
                    ? "Trước khi vay, thử hỏi mượn bạn thân hoặc người thân. Tin soạn sẵn, bạn tự gửi nha"
                    : undefined
                }
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Xong ----------

/** Gợi ý Quỹ nhóm tạm ngay trên màn kết quả: tạo luôn ở đây (trước chỉ nằm trong Cần duyệt nên
 *  người thử tưởng Quỹ không được tạo), kèm lời nhờ gia đình để sao chép. */
export function GroupFundAction({ user, proposal }: { user: string; proposal: Proposal }) {
  const [status, setStatus] = useState<"idle" | "busy" | "done">(
    proposal.status === "approved" ? "done" : "idle",
  );
  const [error, setError] = useState("");
  const src = proposal.payload.source as { amount?: number } | undefined;
  const message = sourceMessage(proposal);
  const create = async () => {
    setStatus("busy");
    setError("");
    try {
      await api.approveProposal(user, proposal.id);
      await refreshState(user).catch(() => undefined);
      setStatus("done");
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa tạo được Quỹ nhóm, bạn thử lại nha.").message);
      setStatus("idle");
    }
  };
  return (
    <section aria-label="Quỹ nhóm tạm nhờ gia đình" className="card flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand-text">
          <Icon name="family" size={20} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">
            {status === "done" ? "Đã tạo Quỹ nhóm tạm" : "Nhờ gia đình góp qua Quỹ nhóm tạm"}
          </p>
          <p className="text-xs text-muted">
            {status === "done"
              ? "Gửi lời nhờ bên dưới cho cả nhà, rồi ghi khoản góp ở trang Quỹ."
              : `Tạo Quỹ nhóm${src?.amount ? ` mục tiêu ${formatShortVND(src.amount)}` : ""} để cả nhà cùng góp.`}
          </p>
        </div>
      </div>
      {message && <CopyMessage text={stripEmoji(message)} title="Lời nhờ gia đình, bạn tự gửi nha" />}
      {status === "done" ? (
        <Link to="/funds" className="btn btn-secondary self-start">
          Xem Quỹ nhóm
          <Icon name="arrow-right" size={16} />
        </Link>
      ) : (
        <button type="button" className="btn btn-secondary self-start" disabled={status === "busy"} onClick={create}>
          {status === "busy" ? "Đang tạo…" : "Tạo Quỹ nhóm"}
        </button>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-amber-text">
          <Icon name="alert" size={14} className="mt-0.5" />
          {error}
        </p>
      )}
    </section>
  );
}

export function DoneCard({
  result,
  state,
  user,
  onAgain,
  alreadyDone = false,
  onBackToDemo,
}: {
  result: RescueConfirmResult;
  state: UserState;
  user: string;
  onAgain: () => void;
  /** Phương án đã được thực hiện từ trước (409): vẫn là thẻ "Xong rồi". */
  alreadyDone?: boolean;
  onBackToDemo?: () => void;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = result.plan;
  const offDemoDay = !isRealUser(user) && state.today !== DEMO_TODAY;
  const text = stripEmoji(result.message.trim() || conclusion(plan));
  // Lớp 1 chưa đủ trả ngay: backend không rút tiền, chỉ tạo Lời dặn. Đừng ăn mừng khi chưa làm gì.
  const moved = !!result.transaction || !!result.action || alreadyDone;
  // Số đã hoàn lấy từ state mới nhất; chỉ các khoản ứng đã thật sự được tạo.
  const repays = result.state.advances.filter(
    (a) => a.amount > 0 && plan.advances.some((x) => x.id === a.id),
  );
  const side = repays.length > 0 || result.proposals.length > 0;
  const others = result.proposals.filter((p) => !isGroupFund(p));
  // Tiền vừa thật sự đi trong lần này (không phải bấm lại phương án cũ): hiện biên nhận như ví.
  const receipt = !alreadyDone && (!!result.transaction || !!result.action);

  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, []);

  const backToDemo = async () => {
    setBusy(true);
    setError("");
    try {
      setUserState(user, await api.setClock(user, DEMO_TODAY));
      onBackToDemo?.();
    } catch (e) {
      setError(decisionFailure(e, "Momchi chưa đưa về ngày demo được, bạn thử lại nha.").message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`grid items-start gap-4 ${side ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "max-w-[760px]"}`}
    >
      <section aria-label="Xong rồi" className="card flex flex-col gap-4">
        {receipt ? (
          <RescueReceipt result={result} />
        ) : (
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
              moved ? "bg-mint-soft text-mint-text" : "bg-active text-ink"
            }`}
          >
            <Icon name={moved ? "check" : "heart"} size={20} />
          </span>
          <h2 className={`text-xl font-semibold ${moved ? "text-mint-text" : "text-ink"}`}>
            {moved ? "Xong rồi!" : "Các Quỹ vẫn giữ nguyên"}
          </h2>
        </div>
        )}
        <p className={receipt ? "well text-sm leading-6 text-ink" : "text-base leading-6 text-ink"}>{text}</p>
        {moved && !plan.payment && !alreadyDone && (
          <p className="text-xs text-muted">
            Lúc thanh toán, quét mã và chọn nguồn &quot;Tiền đã gom&quot;.
          </p>
        )}
        {result.transaction && !receipt && (
          <p className="text-sm text-muted">
            Đã thanh toán <Money amount={result.transaction.amount} className="font-semibold text-ink" /> cho{" "}
            {plan.reason}.
          </p>
        )}
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-4">
          <button type="button" onClick={() => navigate("/home")} className="btn btn-primary min-h-11">
            Về Tổng quan
          </button>
          {offDemoDay && (
            <button
              type="button"
              onClick={backToDemo}
              disabled={busy}
              className="btn btn-secondary tabular min-h-11 lg:min-h-9"
            >
              Về ngày demo {formatShortDate(DEMO_TODAY)}
            </button>
          )}
          <button type="button" onClick={onAgain} className="btn btn-text min-h-11">
            Lập tình huống khác
          </button>
        </div>
      </section>

      {side && (
        <div className="flex flex-col gap-4">
          {repays.length > 0 && (
            <section aria-labelledby="done-repay-title" className="card flex flex-col gap-2">
              <h2 id="done-repay-title" className="card-title">
                Lịch hoàn trả
              </h2>
              <ul className="flex flex-col">
                {repays.map((a) => {
                  const fund = state.funds.find((f) => f.id === a.from_fund);
                  const left = daysBetween(state.today, a.repay_by);
                  return (
                    <li
                      key={a.id}
                      className="flex min-h-14 items-center gap-3 border-b border-rule last:border-b-0"
                    >
                      <FundMark fund={fund ?? null} size={32} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium text-ink">
                          {fund?.name ?? a.from_fund}
                        </span>
                        <span className="tabular text-xs text-muted">
                          hạn {formatShortDate(a.repay_by)}
                          {left > 0 ? ` (còn ${left} ngày)` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-sm text-muted">
                        đã hoàn <Money amount={a.repaid} format="short" className="text-ink" />
                        /
                        <Money amount={a.amount} format="short" className="font-semibold text-ink" />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {result.proposals.filter(isGroupFund).map((p) => (
            <GroupFundAction key={p.id} user={user} proposal={p} />
          ))}

          {others.length > 0 && (
            <section className="card flex flex-col gap-2">
              <p className="text-sm text-ink">
                Còn {others.length} cách gom thêm Momchi để ở mục Cần duyệt, bạn xem khi nào tiện nha.
              </p>
              <Link to="/actions" className="btn-text flex min-h-11 items-center gap-1 self-start text-sm">
                Xem việc cần duyệt ({others.length})
                <Icon name="arrow-right" size={16} />
              </Link>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
