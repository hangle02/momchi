import { useState } from "react";
import {
  CATEGORY_TEXT,
  PRIVACY_TEXT,
  REDO_NOTES,
  SCENARIO_TEXT,
  WEEKLY_NOTICE_CAP,
  activeGoal,
  addChore,
  approveChore,
  changeRent,
  choresWaiting,
  decideGoal,
  goalLeft,
  goalSaved,
  matchGoal,
  redoChore,
  rewardPaidThisWeek,
  rewardRoom,
  setChorePaused,
  closeStuckNotices,
  decideAsk,
  markNotice,
  parentSend,
  parentView,
  privacyNudge,
  pushedThisWeek,
  receive,
  shortVnd,
  updateChild,
} from "../../lib/family";
import type { Category, Child, ChoreRepeat, ChoreRun, Chore, FamilyState, Notice, Sticker } from "../../lib/family";
import { sourceFunds } from "../../lib/familyMoney";
import { getCurrentUser } from "../../lib/format";
import { useUserState } from "../../lib/userState";
import FundMark from "../funds/FundMark";
import { formatShortDate } from "../../lib/format";
import CopyMessage from "../ui/CopyMessage";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { BoughtShelf, goalIcon, rewardText } from "./KidSide";
import LixiPanel, { LixiBook } from "./LixiPanel";
import { Avatar, MoneyField, Section, Segmented, SendForm, SettingRow, Switch, walletNote } from "./parts";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import { useFamilyPay } from "./payContext";

type Apply = (fn: (s: FamilyState) => FamilyState) => void;

const TOGGLEABLE: Category[] = ["game", "betting", "fun"];

/** Góc nhìn của ba mẹ: trên cùng là con đang thế nào và việc cần ba mẹ (nếu có), phần còn lại gập gọn. */
export default function ParentSide({
  child,
  index = 0,
  state,
  apply,
  onAdd,
  linked = false,
}: {
  child: Child;
  index?: number;
  state: FamilyState;
  apply: Apply;
  /** Chỉ có một con: nút "Thêm con" nằm trong thẻ của con (không cần dải chọn con). */
  onAdd?: () => void;
  /** Con đã vào Nhà Mình bằng tài khoản của con. */
  linked?: boolean;
}) {
  if (!child.privacy) return <InviteCard child={child} index={index} linked={linked} />;
  const open = state.notices.filter((n) => n.childId === child.id && !n.done).reverse();
  // Việc nhà con báo xong được gom vào khung "Chờ ba mẹ xem", không hiện thành từng thẻ thông báo.
  const pushed = open.filter((n) => n.pushed && n.kind !== "chore");
  const digest = open.filter((n) => !n.pushed);

  return (
    <div className="flex flex-col gap-4">
      <ChildHeader child={child} index={index} notices={pushed} onAdd={onAdd} linked={linked} />

      {pushed.length > 0 && (
        <section aria-label="Cần ba mẹ" className="flex flex-col gap-3">
          {pushed.map((n) => (
            <NoticeCard key={n.id} n={n} child={child} apply={apply} />
          ))}
        </section>
      )}

      {child.scenario === "kid" && (
        <>
          <ChoreReview child={child} today={state.today} apply={apply} />
          {child.lixi && child.lixi.stage !== "done" && (
            <LixiPanel child={child} viewer="parent" today={state.today} apply={apply} />
          )}
          <GoalParent child={child} apply={apply} />
          <BoughtShelf child={child} />
          <LixiBook child={child} viewer="parent" apply={apply} />
        </>
      )}
      {child.scenario === "lixi" && <LixiPanel child={child} viewer="parent" today={state.today} apply={apply} />}
      {(child.scenario !== "lixi" || child.lixi?.stage === "done") && <Overview child={child} />}
      {child.scenario !== "lixi" && <GiveRow child={child} apply={apply} />}

      {digest.length > 0 && (
        <Section title="Bản tin tuần" aside={<span className="text-xs text-muted">Không đẩy thông báo</span>}>
          <div className="flex flex-col divide-y divide-rule">
            {digest.map((n) => (
              <NoticeCard key={n.id} n={n} child={child} apply={apply} flat />
            ))}
          </div>
        </Section>
      )}

      {child.scenario !== "lixi" && <Settings child={child} apply={apply} today={state.today} />}

      <p className="px-1 text-xs text-muted">
        Tuần này Momchi đã gửi ba mẹ {Math.min(pushedThisWeek(state), WEEKLY_NOTICE_CAP)}/{WEEKLY_NOTICE_CAP} thông báo
        thường. Tin con chủ động gửi thì luôn tới.
      </p>
    </div>
  );
}

function ChildHeader({
  child,
  index,
  notices,
  onAdd,
  linked,
}: {
  child: Child;
  index: number;
  linked: boolean;
  notices: Notice[];
  onAdd?: () => void;
}) {
  const stuck = notices.some((n) => n.kind === "stuck" || n.kind === "stuck_generic");
  const asks = notices.filter((n) => n.kind === "ask").length;
  const goal = child.goals?.find((g) => g.status === "proposed");
  const chores = choresWaiting(child).length;
  const status = stuck
    ? `${child.name} vừa nhắn cho ba mẹ.`
    : asks > 0
      ? `${child.name} đang chờ ba mẹ duyệt ${asks} khoản.`
      : goal
        ? `${child.name} muốn để dành mua ${goal.title}.`
        : chores > 0
          ? `${child.name} làm xong ${chores} việc, chờ ba mẹ xem.`
          : `${child.name} đang ổn. Không có gì cần ba mẹ lo.`;
  const attention = stuck || asks > 0 || !!goal || chores > 0;
  return (
    <section aria-label={child.name} className="card flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <Avatar name={child.name} index={index} size={52} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-ink">{child.name}</h2>
          <p className="text-xs text-muted">
            {child.age} tuổi · {SCENARIO_TEXT[child.scenario].title}
          </p>
        </div>
        {onAdd && (
          <button type="button" onClick={onAdd} className="btn-text inline-flex shrink-0 items-center gap-1 text-sm">
            <Icon name="plus" size={14} />
            Thêm con
          </button>
        )}
      </div>
      <p
        className={`flex items-center gap-2 rounded-tile px-3 py-2 text-sm ${
          attention ? "bg-coral-soft text-coral-text" : "bg-mint-soft text-mint-text"
        }`}
      >
        <Icon name={attention ? "heart" : "check"} size={16} />
        {status}
      </p>
      <p className="text-xs text-muted">
        {linked ? (
          `${child.name} đã vào Nhà Mình bằng tài khoản của con.`
        ) : (
          <>
            Mã của con: <span className="tabular font-semibold tracking-wide text-ink">{child.invite}</span>. Con vào
            Nhà Mình trên máy của con, chọn "Mình là con" rồi nhập mã.
          </>
        )}
      </p>
    </section>
  );
}

/** Link mời của con, điền sẵn mã (mở trên máy của con: đăng nhập rồi vào thẳng "Mình là con"). */
function inviteUrl(c: Child): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/con?code=${encodeURIComponent(c.invite)}`;
}

function InviteCard({ child, index, linked }: { child: Child; index: number; linked: boolean }) {
  if (linked) {
    return (
      <section aria-label={`Mời ${child.name}`} className="card flex flex-col items-center gap-3 text-center">
        <Avatar name={child.name} index={index} size={56} />
        <h2 className="text-xl font-semibold text-ink">{child.name} đã vào Nhà Mình</h2>
        <p className="max-w-md text-sm text-muted">Con đang chọn ba mẹ được thấy đến đâu. Xong là ba mẹ thấy ở đây.</p>
      </section>
    );
  }
  return (
    <section aria-label={`Mời ${child.name}`} className="card flex flex-col items-center gap-5 text-center">
      <div className="flex flex-col items-center gap-3">
        <Avatar name={child.name} index={index} size={56} />
        <div>
          <h2 className="text-xl font-semibold text-ink">Mời {child.name}</h2>
          <p className="mt-1 text-sm text-muted">
            Con đăng nhập Momchi trên máy của con, vào Nhà Mình, chọn "Mình là con" rồi nhập mã. Ba mẹ chưa thấy gì
            cho tới khi con nhận lời.
          </p>
        </div>
      </div>
      <div className="flex flex-col items-center gap-2 rounded-tile bg-raised px-8 py-5">
        <Icon name="qr" size={120} className="text-ink" />
        <span className="tabular text-sm font-semibold tracking-wide text-ink">{child.invite}</span>
      </div>
      <p className="max-w-md text-xs text-muted">{walletNote(child)} Khi nhận lời, con tự chọn ba mẹ được thấy đến đâu.</p>
      <div className="w-full text-left">
        <CopyMessage
          title="Lời mời gửi con"
          text={`Ba mẹ mời ${child.name} vào Nhà Mình trên Momchi nha. Con mở Momchi, vào Nhà Mình, chọn "Mình là con" rồi nhập mã ${child.invite}. Hoặc mở link: ${inviteUrl(child)}`}
        />
      </div>
      <p className="text-xs text-muted">
        Thử một mình: mở link mời ở cửa sổ ẩn danh, đăng nhập một tài khoản khác rồi vào bằng mã.
      </p>
    </section>
  );
}

function NoticeCard({ n, child, apply, flat = false }: { n: Notice; child: Child; apply: Apply; flat?: boolean }) {
  const [form, setForm] = useState(false);
  const [called, setCalled] = useState(false);
  const isStuck = n.kind === "stuck" || n.kind === "stuck_generic";
  const stuck = n.stuckId ? child.stuck.find((k) => k.id === n.stuckId) : undefined;
  const box = flat ? "flex flex-col gap-3 py-3" : "card flex flex-col gap-4";

  let body;
  if (n.kind === "stuck" && stuck?.message) {
    body = (
      <>
        <Head icon="heart" title={`${child.name} nhắn ba mẹ`} date={n.date} />
        <div className="flex flex-col gap-2">
          <p className="w-fit max-w-full rounded-2xl rounded-tl-md bg-raised px-4 py-3 text-base text-ink">{stuck.message}</p>
          {stuck.amount ? (
            <p className="text-sm text-muted">Con cần khoảng {shortVnd(stuck.amount)}.</p>
          ) : null}
          <p className="text-sm text-muted">Dạo này con có vẻ bận rộn, ba mẹ gọi hỏi thăm con nhé.</p>
        </div>
      </>
    );
  } else {
    const icon = n.kind === "ask" || n.kind === "goal" ? "inbox" : n.kind === "praise" ? "star" : "heart";
    body = (
      <>
        <Head icon={icon} title={n.text} date={n.date} />
      </>
    );
  }

  return (
    <article className={box}>
      {body}

      {n.kind === "ask" && n.askId && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => apply((s) => decideAsk(s, child.id, n.askId!, true))} className="btn btn-secondary">
            <Icon name="check" size={16} />
            Duyệt
          </button>
          <button type="button" onClick={() => apply((s) => decideAsk(s, child.id, n.askId!, false))} className="btn-text">
            Để sau nói chuyện
          </button>
        </div>
      )}

      {n.kind === "goal" && n.goalId && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => apply((s) => decideGoal(s, child.id, n.goalId!, true))} className="btn btn-secondary">
            <Icon name="check" size={16} />
            Đồng ý
          </button>
          <button type="button" onClick={() => apply((s) => decideGoal(s, child.id, n.goalId!, false))} className="btn-text">
            Mình bàn thêm nha
          </button>
        </div>
      )}

      {isStuck && !form && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => {
              setCalled(true);
              apply((s) => closeStuckNotices(s, child.id));
            }}
            className="btn btn-primary"
          >
            <Icon name="chat" size={16} />
            Gọi con
          </button>
          <button type="button" onClick={() => setForm(true)} className="btn btn-secondary">
            Gửi chút tiền
          </button>
          {called && <p className="text-sm text-muted">Đang gọi {child.name} (bản demo).</p>}
        </div>
      )}
      {isStuck && form && (
        <ParentSendForm
          child={child}
          apply={apply}
          defaultAmount={stuck?.amount || 500_000}
          defaultMessage="Ba mẹ gửi con, có gì cứ gọi ba mẹ nha"
          submitLabel="Gửi con"
          onCancel={() => setForm(false)}
        />
      )}

      {n.kind === "praise" && !form && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setForm(true)} className="btn btn-secondary">
            <Icon name="star" size={16} />
            Thưởng thêm
          </button>
          <button type="button" onClick={() => apply((s) => markNotice(s, n.id))} className="btn-text">
            Đã xem
          </button>
        </div>
      )}
      {n.kind === "praise" && form && (
        <ParentSendForm
          child={child}
          apply={apply}
          toSaving
          noticeId={n.id}
          title="Thưởng vào Quỹ Tiết kiệm của con"
          defaultAmount={200_000}
          defaultMessage="Con tiêu khéo quá, ba mẹ thưởng thêm nè"
          submitLabel="Thưởng"
          onCancel={() => setForm(false)}
        />
      )}

      {n.kind === "info" && (
        <div>
          <button type="button" onClick={() => apply((s) => markNotice(s, n.id))} className="btn-text">
            Đã xem
          </button>
        </div>
      )}
    </article>
  );
}

function Head({ icon, title, date }: { icon: "heart" | "inbox" | "star"; title: string; date: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text">
        <Icon name={icon} size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs text-muted">{formatShortDate(date)}</p>
      </div>
    </div>
  );
}

function Overview({ child }: { child: Child }) {
  const v = parentView(child);
  const nudge = privacyNudge(child);
  const max = Math.max(1, ...(v.byCategory ?? []).map((c) => c.amount));
  return (
    <Section title={`${child.name} tiêu thế nào`}>
      <div className="flex flex-col gap-0.5">
        <span className="text-xs text-muted">Đã tiêu từ lúc dùng Nhà Mình</span>
        {v.spent > 0 ? (
          <Money amount={v.spent} format="short" className="text-2xl font-semibold text-ink" />
        ) : (
          <span className="text-base font-medium text-ink">Chưa tiêu khoản nào</span>
        )}
      </div>
      {child.study && (
        <p className="flex items-center gap-2 text-sm text-ink">
          <Icon name="check" size={16} className="text-mint-text" />
          Trọ và điện nước để riêng, tự trả ngày {child.study.rentDay}.
        </p>
      )}
      {v.byCategory && v.byCategory.length > 0 && (
        <ul className="flex flex-col gap-2">
          {v.byCategory.map((c, i) => (
            <li key={c.category} className="flex flex-col gap-1">
              <div className="flex justify-between text-sm">
                <span className="text-ink">{CATEGORY_TEXT[c.category]}</span>
                <Money amount={c.amount} format="short" className="text-muted" />
              </div>
              <div className="h-1 rounded-full bg-rule">
                <div
                  className={`h-1 rounded-full ${i === 0 ? "bg-ink" : "bg-control"}`}
                  style={{ width: `${(c.amount / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {v.txns && v.txns.length > 0 && (
        <ul className="flex flex-col divide-y divide-rule">
          {v.txns.slice(0, 6).map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-ink">{t.merchant}</span>
              <span className="text-xs text-muted">{formatShortDate(t.date)}</span>
              <Money amount={t.amount} format="short" className="text-ink" />
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Icon name="lock" size={12} />
        {child.name} cho ba mẹ xem: {PRIVACY_TEXT[child.privacy!].title.toLowerCase()}.
      </p>
      {nudge && (
        <p className="flex items-start gap-2 rounded-tile bg-raised px-4 py-3 text-sm text-ink">
          <Icon name="sparkle" size={16} className="mt-0.5 shrink-0" />
          {child.name} {child.age} tuổi rồi. Momchi gợi ý ba mẹ cân nhắc chỉ xem "{PRIVACY_TEXT[nudge].title.toLowerCase()}",
          con sẽ thấy được tin tưởng hơn.
        </p>
      )}
    </Section>
  );
}

function GiveRow({ child, apply }: { child: Child; apply: Apply }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  if (open) {
    return (
      <section aria-label={`Gửi ${child.name}`} className="card flex flex-col gap-3">
        <h2 className="card-title">Gửi {child.name} chút tiền</h2>
        <ParentSendForm
          child={child}
          apply={apply}
          defaultAmount={100_000}
          defaultMessage="Ba mẹ thương con"
          submitLabel="Gửi"
          onCancel={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            setDone(true);
          }}
        />
      </section>
    );
  }
  return (
    <button type="button" onClick={() => setOpen(true)} className="card flex items-center gap-3 text-left hover:bg-raised">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text">
        <Icon name="heart" size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">Gửi {child.name} chút tiền</span>
        <span className="block text-xs text-muted">
          {done ? "Đã gửi. Con sẽ thấy lời nhắn của ba mẹ." : "Luôn kèm một lời nhắn và sticker."}
        </span>
      </span>
      <Icon name="chevron-right" size={16} className="text-muted" />
    </button>
  );
}

/** Ba mẹ gửi tiền cho con: trừ thật từ một Quỹ của ba mẹ (qua đường thanh toán của Momchi),
 *  chỉ khi trừ được mới cộng cho con. Chưa có kế hoạch Quỹ thì chỉ chạy bản thử. */
function ParentSendForm({
  child,
  apply,
  toSaving = false,
  creditTo,
  noticeId,
  onDone,
  ...form
}: {
  child: Child;
  apply: Apply;
  toSaving?: boolean;
  /** Ghi phía con theo cách riêng (VD góp vào mục tiêu); mặc định như "Gửi chút tiền". */
  creditTo?: (s: FamilyState, amount: number, message: string, sticker: Sticker) => FamilyState;
  noticeId?: string;
  onDone?: () => void;
  title?: string;
  defaultAmount: number;
  defaultMessage: string;
  submitLabel: string;
  onCancel?: () => void;
}) {
  const user = getCurrentUser();
  const { state: me } = useUserState(user);
  const funds = me ? sourceFunds(me.funds, me.today) : [];
  const [fundId, setFundId] = useState<string | null>(null);
  const chosen = funds.find((f) => f.id === fundId) ?? funds[0];

  const pay = useFamilyPay();

  const credit = (amount: number, message: string, sticker: Sticker) => (s: FamilyState) => {
    const next = creditTo
      ? creditTo(s, amount, message, sticker)
      : toSaving
        ? receive(s, child.id, "saving", { from: "Ba mẹ", amount, message, sticker })
        : parentSend(s, child.id, amount, message, sticker);
    return noticeId ? markNotice(next, noticeId) : next;
  };

  const onSend = async (amount: number, message: string, sticker: Sticker) => {
    const fn = credit(amount, message, sticker);
    if (user && chosen && pay) {
      // Trừ Quỹ của ba mẹ và cộng cho con trong một request: lỗi thì không bên nào đổi.
      const err = await pay(fn, { childId: child.id, fundId: chosen.id });
      if (err) return err;
    } else {
      // Ba mẹ chưa có Quỹ (chưa duyệt kế hoạch): bản thử, cộng thẳng cho con.
      apply(fn);
    }
    onDone?.();
    return null;
  };

  const source =
    funds.length > 0 ? (
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-ink">Lấy từ Quỹ của bạn</span>
        <div role="radiogroup" aria-label="Lấy từ Quỹ" className="flex flex-wrap gap-2">
          {funds.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={chosen?.id === f.id}
              onClick={() => setFundId(f.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm ${
                chosen?.id === f.id ? "border-ink bg-surface font-medium text-ink" : "border-control text-muted"
              }`}
            >
              <FundMark fund={f} size={24} />
              {f.name.replace(/^Quỹ /, "")}
              <Money amount={f.balance} format="short" className="text-xs text-muted" />
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">Khoản này hiện trong Lịch sử của bạn như một lần chuyển tiền.</span>
      </div>
    ) : (
      <p className="text-xs text-muted">Bạn chưa có kế hoạch Quỹ nên bản thử chưa trừ tiền thật.</p>
    );

  return <SendForm {...form} source={source} maxAmount={chosen?.balance} onSend={onSend} />;
}

function Settings({ child, apply, today }: { child: Child; apply: Apply; today: string }) {
  return (
    <section aria-label="Thiết lập" className="card flex flex-col py-2">
      <h2 className="card-title pt-3">Thiết lập</h2>
      <ul className="flex flex-col divide-y divide-rule">
        {child.study && <StudyRows child={child} apply={apply} />}
        {child.allowance && <AllowanceRows child={child} apply={apply} />}
        {child.kid && <KidRows child={child} apply={apply} today={today} />}
      </ul>
    </section>
  );
}

function StudyRows({ child, apply }: { child: Child; apply: Apply }) {
  const s = child.study!;
  const [rent, setRent] = useState(s.rent);
  return (
    <>
      <SettingRow icon="calendar" title="Tiền tháng" value={`${shortVnd(s.monthly)}, nạp ngày ${s.depositDay} hằng tháng`}>
        <p className="text-xs text-muted">
          Momchi chia sẵn vào Trọ, Điện nước, Ăn uống, Tự do. Cuối tháng tiền dư vào Tiết kiệm của con.
        </p>
      </SettingRow>
      <SettingRow icon="house" title="Tiền trọ" value={`${shortVnd(s.rent)}, đóng ngày ${s.rentDay}`}>
        <MoneyField label="Chủ trọ báo giá mới?" value={rent} onChange={setRent} />
        <div>
          <button
            type="button"
            disabled={rent === s.rent || rent <= 0}
            onClick={() => apply((st) => changeRent(st, child.id, rent))}
            className="btn btn-secondary"
          >
            Cập nhật giá trọ
          </button>
        </div>
      </SettingRow>
      <SettingRow
        icon="receipt"
        title="Biên nhận"
        value={child.receipts.length ? `${child.receipts.length} biên nhận, ba mẹ và con cùng nhận` : "Chưa có, trọ tự trả ngày " + s.rentDay}
      >
        {child.receipts.length === 0 ? (
          <p className="text-xs text-muted">Đến ngày đóng trọ, Momchi trả từ ngăn Trọ và gửi biên nhận cho cả hai.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-rule">
            {[...child.receipts].reverse().map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1 text-ink">{r.title}</span>
                <span className="text-xs text-muted">{formatShortDate(r.date)}</span>
                <Money amount={r.amount} format="short" className="text-ink" />
              </li>
            ))}
          </ul>
        )}
      </SettingRow>
    </>
  );
}

function AllowanceRows({ child, apply }: { child: Child; apply: Apply }) {
  const a = child.allowance!;
  const set = (next: typeof a) => apply((s) => updateChild(s, child.id, (c) => ({ ...c, allowance: next })));
  const blocked = a.blocked.map((c) => CATEGORY_TEXT[c]).join(", ") || "Không có";
  return (
    <>
      <SettingRow icon="calendar" title="Tiền mỗi tuần" value={`${shortVnd(a.weekly)}, vào ví mỗi thứ Hai`}>
        <MoneyField label="Tiền mỗi tuần" value={a.weekly} onChange={(weekly) => set({ ...a, weekly })} />
      </SettingRow>
      <SettingRow icon="inbox" title="Khoản cần ba mẹ duyệt" value={`Lớn hơn ${shortVnd(a.threshold)}`}>
        <MoneyField label="Cần duyệt khi lớn hơn" value={a.threshold} onChange={(threshold) => set({ ...a, threshold })} />
      </SettingRow>
      <SettingRow icon="lock" title="Danh mục tắt" value={blocked}>
        <div className="flex flex-wrap gap-2">
          {TOGGLEABLE.map((c) => {
            const on = a.blocked.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => set({ ...a, blocked: on ? a.blocked.filter((x) => x !== c) : [...a.blocked, c] })}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm ${
                  on ? "border-ink bg-raised font-medium text-ink" : "border-control text-muted"
                }`}
              >
                {on && <Icon name="lock" size={14} />}
                {CATEGORY_TEXT[c]}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">Con chi vào danh mục tắt sẽ thấy nút "Xin ba mẹ?" thay vì chỉ báo lỗi.</p>
      </SettingRow>
    </>
  );
}

/* ---------- Con nhỏ: phía ba mẹ ---------- */

/** Việc con báo xong, chờ ba mẹ xem. "Giỏi lắm": thưởng sao thì cộng ngay; thưởng tiền thì trừ Quỹ
 *  của ba mẹ trước (như "Gửi chút tiền"), trừ được mới cộng cho con. Không có nút từ chối. */
function ChoreReview({ child, today, apply }: { child: Child; today: string; apply: Apply }) {
  const waiting = choresWaiting(child);
  const user = getCurrentUser();
  const { state: me } = useUserState(user);
  const funds = me ? sourceFunds(me.funds, me.today) : [];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [redoFor, setRedoFor] = useState<string | null>(null);
  const pay = useFamilyPay();
  if (waiting.length === 0) return null;
  const room = rewardRoom(child, today);

  const praise = async (run: ChoreRun, chore: Chore) => {
    setError(null);
    if (chore.reward.kind === "money") {
      const amount = chore.reward.amount;
      if (amount > room) {
        setError(`Tuần này đã thưởng đủ mức bạn đặt (${shortVnd(child.kid?.weeklyCap ?? 0)}). Tăng mức trong Thiết lập nếu muốn.`);
        return;
      }
      const fund = funds.find((f) => f.balance >= amount);
      if (user && funds.length > 0) {
        if (!fund) {
          setError("Các Quỹ của bạn chưa đủ cho khoản thưởng này.");
          return;
        }
        if (pay) {
          // Thưởng tiền: trừ Quỹ ba mẹ, cộng cho con và đánh dấu "đã khen" trong cùng một request.
          setBusy(run.id);
          try {
            const err = await pay((s) => approveChore(s, child.id, run.id), { childId: child.id, fundId: fund.id });
            if (err) setError(err);
          } finally {
            setBusy(null);
          }
          return;
        }
      }
    }
    apply((s) => approveChore(s, child.id, run.id));
  };

  return (
    <Section
      title="Chờ ba mẹ xem"
      aside={
        <span className="text-xs text-muted">
          Thưởng tuần này {shortVnd(rewardPaidThisWeek(child, today))}/{shortVnd(child.kid?.weeklyCap ?? 0)}
        </span>
      }
    >
      <ul className="flex flex-col divide-y divide-rule">
        {waiting.map(({ run, chore }) => (
          <li key={run.id} className="flex flex-col gap-2 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-ink">
                <Icon name={chore.reward.kind === "star" ? "star" : "coins"} size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">
                  {child.name} làm xong: {chore.title}
                </span>
                <span className="block text-xs text-muted">
                  Thưởng {rewardText(chore.reward)}
                  {run.doneAt ? ` · ${formatShortDate(run.doneAt)}` : ""}
                </span>
              </span>
            </div>
            {redoFor === run.id ? (
              <div className="flex flex-wrap items-center gap-2 pl-12">
                {REDO_NOTES.map((note) => (
                  <button
                    key={note}
                    type="button"
                    onClick={() => {
                      apply((s) => redoChore(s, child.id, run.id, note));
                      setRedoFor(null);
                    }}
                    className="min-h-9 rounded-full border border-control px-3 text-sm text-ink hover:border-muted"
                  >
                    {note}
                  </button>
                ))}
                <button type="button" onClick={() => setRedoFor(null)} className="btn-text text-sm">
                  Thôi
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 pl-12">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => praise(run, chore)}
                  className="btn btn-secondary"
                >
                  <Icon name="star" size={16} />
                  {busy === run.id ? "Đang thưởng…" : "Giỏi lắm"}
                </button>
                <button type="button" onClick={() => setRedoFor(run.id)} className="btn-text">
                  Làm lại chút nha
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-coral-text">
          {error}
        </p>
      )}
      {funds.length > 0 && (
        <p className="text-xs text-muted">Thưởng bằng tiền được trừ từ Quỹ của bạn và hiện trong Lịch sử.</p>
      )}
    </Section>
  );
}

/** Mục tiêu con đang để dành: tiến độ và "Góp thêm" (trừ Quỹ ba mẹ, tối đa tới khi đủ giá). */
function GoalParent({ child, apply }: { child: Child; apply: Apply }) {
  const goal = activeGoal(child);
  const [open, setOpen] = useState(false);
  if (!goal) return null;
  const saved = goalSaved(child);
  const left = goalLeft(child);
  const pct = Math.min(100, Math.round((saved / goal.price) * 100));
  return (
    <Section title={`Mục tiêu của ${child.name}`}>
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-tile bg-amber-soft text-amber-text">
          <Icon name={goalIcon(goal)} size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-ink">{goal.title}</p>
          <p className="text-sm text-muted">
            <Money amount={saved} format="short" /> / <Money amount={goal.price} format="short" />
          </p>
        </div>
      </div>
      <div className="h-2 rounded-full bg-raised">
        <div className="h-2 rounded-full bg-ink" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm text-muted">
        {left > 0
          ? `Bạn đã đồng ý, nên đủ tiền là ${child.name} tự mua, không phải xin lại.`
          : `${child.name} đã để dành đủ và có thể tự mua.`}
      </p>
      {left > 0 &&
        (open ? (
          <ParentSendForm
            child={child}
            apply={apply}
            title={`Góp thêm vào ${goal.title}`}
            defaultAmount={Math.min(left, 20_000)}
            defaultMessage="Con để dành giỏi quá, ba mẹ góp thêm nè"
            submitLabel="Góp thêm"
            creditTo={(s, amount, message, sticker) => matchGoal(s, child.id, amount, message, sticker)}
            onCancel={() => setOpen(false)}
            onDone={() => setOpen(false)}
          />
        ) : (
          <div>
            <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary">
              <Icon name="heart" size={16} />
              Góp thêm
            </button>
          </div>
        ))}
    </Section>
  );
}

const REPEAT_TEXT: Record<ChoreRepeat, string> = { daily: "Mỗi ngày", weekly: "Mỗi tuần", once: "Một lần" };

function KidRows({ child, apply, today }: { child: Child; apply: Apply; today: string }) {
  const k = child.kid!;
  const [cap, setCap] = useState(k.weeklyCap);
  const chores = child.chores ?? [];
  return (
    <>
      <SettingRow icon="star" title="Nhiệm vụ" value={`${chores.filter((h) => !h.paused).length} việc đang giao`}>
        {chores.length > 0 && (
          <ul className="flex flex-col divide-y divide-rule">
            {chores.map((h) => (
              <li key={h.id} className="flex min-h-11 items-center gap-3 py-1 text-sm">
                <span className="min-w-0 flex-1">
                  <span className={`block ${h.paused ? "text-muted" : "text-ink"}`}>{h.title}</span>
                  <span className="block text-xs text-muted">
                    {REPEAT_TEXT[h.repeat]} · thưởng {rewardText(h.reward)}
                    {h.extra ? " · việc thêm" : ""}
                  </span>
                </span>
                <Switch
                  checked={!h.paused}
                  onChange={(on) => apply((s) => setChorePaused(s, child.id, h.id, !on))}
                  label={`Giao việc ${h.title}`}
                />
              </li>
            ))}
          </ul>
        )}
        <AddChoreForm child={child} apply={apply} />
      </SettingRow>
      <SettingRow
        icon="coins"
        title="Thưởng bằng tiền mỗi tuần"
        value={`Tối đa ${shortVnd(k.weeklyCap)}, tuần này đã thưởng ${shortVnd(rewardPaidThisWeek(child, today))}`}
      >
        <MoneyField label="Tối đa mỗi tuần" value={cap} onChange={setCap} quick={[20_000, 50_000, 100_000]} />
        <div>
          <button
            type="button"
            disabled={cap === k.weeklyCap}
            onClick={() => apply((s) => updateChild(s, child.id, (c) => ({ ...c, kid: { ...k, weeklyCap: cap } })))}
            className="btn btn-secondary"
          >
            Lưu mức thưởng
          </button>
        </div>
        <p className="text-xs text-muted">
          Việc thường ngày nên thưởng sao; tiền để dành cho việc thêm. Không bao giờ trừ tiền của con khi con chưa làm.
        </p>
      </SettingRow>
    </>
  );
}

function AddChoreForm({ child, apply }: { child: Child; apply: Apply }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"star" | "money">("star");
  const [stars, setStars] = useState(1);
  const [amount, setAmount] = useState(10_000);
  const [repeat, setRepeat] = useState<ChoreRepeat>("daily");
  const cap = child.kid?.weeklyCap ?? 0;
  const moneyError = kind === "money" && (amount <= 0 || amount % 1000 !== 0 || amount > cap);
  return (
    <div className="flex flex-col gap-3 rounded-tile bg-raised p-4">
      <p className="text-sm font-semibold text-ink">Thêm việc</p>
      <label className={FIELD_LABEL}>
        Việc gì
        <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 40))} placeholder="VD: Tưới cây" className={FIELD} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Thưởng bằng"
          value={kind}
          onChange={setKind}
          small
          options={[
            { value: "star", label: "Sao" },
            { value: "money", label: "Tiền (việc thêm)" },
          ]}
        />
        <Segmented
          label="Lặp lại"
          value={repeat}
          onChange={setRepeat}
          small
          options={(Object.keys(REPEAT_TEXT) as ChoreRepeat[]).map((r) => ({ value: r, label: REPEAT_TEXT[r] }))}
        />
      </div>
      {kind === "star" ? (
        <label className={FIELD_LABEL}>
          Số sao
          <select value={stars} onChange={(e) => setStars(Number(e.target.value))} className={`${FIELD} tabular`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} sao
              </option>
            ))}
          </select>
        </label>
      ) : (
        <MoneyField
          label="Tiền thưởng"
          value={amount}
          onChange={setAmount}
          quick={[5_000, 10_000, 20_000]}
          note={moneyError ? `Bội số 1.000đ, tối đa ${shortVnd(cap)} (mức mỗi tuần).` : undefined}
        />
      )}
      <div>
        <button
          type="button"
          disabled={!title.trim() || moneyError}
          onClick={() => {
            apply((s) =>
              addChore(s, child.id, {
                title,
                reward: kind === "star" ? { kind: "star", stars } : { kind: "money", amount },
                repeat,
              }),
            );
            setTitle("");
          }}
          className="btn btn-secondary"
        >
          <Icon name="plus" size={16} />
          Giao việc
        </button>
      </div>
    </div>
  );
}
