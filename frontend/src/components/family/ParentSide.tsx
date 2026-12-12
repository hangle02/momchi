import { useState } from "react";
import {
  CATEGORY_TEXT,
  PRIVACY_TEXT,
  SCENARIO_TEXT,
  WEEKLY_NOTICE_CAP,
  changeRent,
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
import type { Category, Child, FamilyState, Notice, Sticker } from "../../lib/family";
import { payChild, sourceFunds } from "../../lib/familyMoney";
import { getCurrentUser } from "../../lib/format";
import { useUserState } from "../../lib/userState";
import FundMark from "../funds/FundMark";
import { formatShortDate } from "../../lib/format";
import CopyMessage from "../ui/CopyMessage";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import LixiPanel from "./LixiPanel";
import { Avatar, MoneyField, Section, SendForm, SettingRow, walletNote } from "./parts";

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
  const pushed = open.filter((n) => n.pushed);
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

      {child.scenario !== "lixi" && <Settings child={child} apply={apply} />}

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
  const status = stuck
    ? `${child.name} vừa nhắn cho ba mẹ.`
    : asks > 0
      ? `${child.name} đang chờ ba mẹ duyệt ${asks} khoản.`
      : `${child.name} đang ổn. Không có gì cần ba mẹ lo.`;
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
          stuck || asks ? "bg-coral-soft text-coral-text" : "bg-mint-soft text-mint-text"
        }`}
      >
        <Icon name={stuck || asks ? "heart" : "check"} size={16} />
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
    const icon = n.kind === "ask" ? "inbox" : n.kind === "praise" ? "star" : "heart";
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
  noticeId,
  onDone,
  ...form
}: {
  child: Child;
  apply: Apply;
  toSaving?: boolean;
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

  const credit = (amount: number, message: string, sticker: Sticker) =>
    apply((s) => {
      const next = toSaving
        ? receive(s, child.id, "saving", { from: "Ba mẹ", amount, message, sticker })
        : parentSend(s, child.id, amount, message, sticker);
      return noticeId ? markNotice(next, noticeId) : next;
    });

  const onSend = async (amount: number, message: string, sticker: Sticker) => {
    if (user && chosen) {
      const r = await payChild(user, child.name, amount, chosen.id);
      if (!r.ok) return r.message || "Momchi chưa chuyển được khoản này, bạn thử Quỹ khác nha.";
    }
    credit(amount, message, sticker);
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

function Settings({ child, apply }: { child: Child; apply: Apply }) {
  return (
    <section aria-label="Thiết lập" className="card flex flex-col py-2">
      <h2 className="card-title pt-3">Thiết lập</h2>
      <ul className="flex flex-col divide-y divide-rule">
        {child.study && <StudyRows child={child} apply={apply} />}
        {child.allowance && <AllowanceRows child={child} apply={apply} />}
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
