import { useState } from "react";
import {
  GOAL_IMAGES,
  GOAL_PRICE_SLACK,
  buyGoal,
  choresToGo,
  daysBetween,
  dropGoal,
  goalLeft,
  goalSaved,
  markChoreDone,
  openGoal,
  pocket,
  proposeGoal,
  saveToGoal,
  todayChores,
  totalBalance,
} from "../../lib/family";
import type { BuyOutcome, Child, ChoreReward, FamilyState, KidGoal } from "../../lib/family";
import { FIELD, FIELD_LABEL } from "../ui/fields";
import Icon from "../ui/icons";
import type { IconName } from "../ui/icons";
import Money from "../ui/Money";
import { MoneyField, Section } from "./parts";

/* Con nhỏ (dưới 15): vòng tiết kiệm có mục tiêu. Con chọn món, ba mẹ đồng ý một lần, con làm việc nhà
 * nhận thưởng, thưởng tự vào ngăn Mục tiêu, đủ tiền thì con tự mua. Câu chữ ngắn cho trẻ đọc,
 * không phần trăm, không thuật ngữ. Sao và chuỗi chỉ gắn với việc nhà và để dành, không gắn với tiêu tiền. */

type Apply = (fn: (s: FamilyState) => FamilyState) => void;

export const goalIcon = (g: Pick<KidGoal, "image">): IconName =>
  ((GOAL_IMAGES as readonly string[]).includes(g.image) ? g.image : "box") as IconName;

export function rewardText(r: ChoreReward): string {
  return r.kind === "star" ? `${r.stars} sao` : `${Math.round(r.amount / 1000)}k`;
}

/** Trên cùng màn con: tổng tiền của con và số sao. */
export function KidHero({ child }: { child: Child }) {
  const rows: [string, number][] = [
    ["Tiêu dần", pocket(child, "spend")?.balance ?? 0],
    ["Mục tiêu", pocket(child, "goal")?.balance ?? 0],
    ["Để dành", pocket(child, "save")?.balance ?? 0],
  ];
  return (
    <section aria-labelledby="kid-title" className="flex flex-col gap-4 rounded-card bg-coral-soft p-5">
      <p className="text-sm font-medium text-ink">Chào {child.name}</p>
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="kid-title" className="text-sm text-muted">
            Tiền của con
          </h2>
          <Money amount={totalBalance(child)} format="short" className="text-[40px] leading-[48px] font-semibold text-ink" />
        </div>
        <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-ink">
          <Icon name="star" size={16} className="text-amber-text" />
          <span className="tabular">{child.stars ?? 0}</span> sao
        </span>
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {rows.map(([label, amount]) => (
          <div key={label} className="flex flex-col gap-0.5 rounded-tile bg-surface px-3 py-2">
            <dt className="text-xs text-muted">{label}</dt>
            <dd>
              <Money amount={amount} format="short" className="text-base font-semibold text-ink" />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Việc hôm nay: con bấm "Con làm xong rồi", ba mẹ xem rồi khen. Việc chưa làm hôm qua thì thôi, không ghi trễ. */
export function KidChores({ child, today, apply }: { child: Child; today: string; apply: Apply }) {
  const items = todayChores(child, today);
  return (
    <Section title="Việc hôm nay">
      {items.length === 0 ? (
        <p className="text-sm text-muted">Hôm nay chưa có việc nào. Ba mẹ giao việc thì con thấy ở đây.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule">
          {items.map(({ run, chore }) => (
            <li key={run.id} className="flex flex-col gap-1 py-2">
              <div className="flex min-h-11 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-ink">
                  <Icon name={chore.reward.kind === "star" ? "star" : "coins"} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{chore.title}</span>
                  <span className="block text-xs text-muted">
                    Thưởng {rewardText(chore.reward)}
                    {chore.repeat === "weekly" ? " · mỗi tuần" : chore.repeat === "once" ? " · một lần" : ""}
                  </span>
                </span>
                {run.status === "todo" && (
                  <button type="button" onClick={() => apply((s) => markChoreDone(s, child.id, run.id))} className="btn btn-secondary">
                    Con làm xong rồi
                  </button>
                )}
                {run.status === "done_by_child" && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted">
                    <Icon name="clock" size={14} />
                    Chờ ba mẹ xem
                  </span>
                )}
                {run.status === "approved" && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-mint-text">
                    <Icon name="check" size={14} />
                    Ba mẹ khen rồi
                  </span>
                )}
              </div>
              {run.status === "todo" && run.redoNote && (
                <p className="pl-12 text-xs text-muted">Ba mẹ nhắn: "{run.redoNote}"</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const BUY_TEXT: Record<Exclude<BuyOutcome, "ok">, string> = {
  not_enough: "Mục tiêu chưa đủ tiền cho giá này.",
  too_high: "Giá này cao hơn nhiều so với lúc con đặt. Con nhờ ba mẹ xem lại cùng con nha.",
  no_goal: "Con chưa có mục tiêu nào.",
};

/** Thẻ mục tiêu: đặt món → chờ ba mẹ → bỏ tiền vào, thấy còn bao nhiêu → đủ thì tự mua.
 *  `primary`: nút của thẻ là nút chính màu hồng của màn (tắt khi màn đang có nút chính khác). */
export function KidGoalCard({
  child,
  today,
  apply,
  primary = true,
}: {
  child: Child;
  today: string;
  apply: Apply;
  primary?: boolean;
}) {
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const btn = primary ? "btn btn-primary" : "btn btn-secondary";
  const goal = openGoal(child);

  if (celebrate && !goal) {
    return (
      <section aria-label="Con đã tự mua" className="card flex flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-mint-soft text-mint-text">
          <Icon name="check" size={28} />
        </span>
        <h2 className="text-xl font-semibold text-ink">{celebrate}</h2>
        <p className="text-sm text-muted">Món này nằm trong Tủ đồ con tự mua. Muốn để dành cho món tiếp theo không?</p>
        <button type="button" onClick={() => setCelebrate(null)} className={btn}>
          Chọn món tiếp theo
        </button>
      </section>
    );
  }
  if (!goal) return <GoalForm child={child} apply={apply} btn={btn} />;

  if (goal.status === "proposed") {
    return (
      <Section title="Mục tiêu của con">
        <GoalHead goal={goal} />
        <p className="flex items-center gap-2 rounded-tile bg-raised px-4 py-3 text-sm text-ink">
          <Icon name="clock" size={16} className="text-muted" />
          Đã gửi ba mẹ. Ba mẹ đồng ý là con bắt đầu để dành được.
        </p>
        <div>
          <button type="button" onClick={() => apply((s) => dropGoal(s, child.id))} className="btn-text">
            Con đổi ý
          </button>
        </div>
      </Section>
    );
  }

  return <ActiveGoal child={child} goal={goal} today={today} apply={apply} btn={btn} onBought={setCelebrate} />;
}

function GoalHead({ goal }: { goal: KidGoal }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-tile bg-amber-soft text-amber-text">
        <Icon name={goalIcon(goal)} size={24} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-ink">{goal.title}</p>
        <Money amount={goal.price} format="short" className="text-sm text-muted" />
      </div>
    </div>
  );
}

function GoalForm({ child, apply, btn }: { child: Child; apply: Apply; btn: string }) {
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState(0);
  const [image, setImage] = useState<string>(GOAL_IMAGES[0]);
  const declined = [...(child.goals ?? [])].reverse().find((g) => g.status !== "bought");
  return (
    <Section title="Con muốn để dành mua gì?">
      {declined?.status === "declined" && (
        <p className="rounded-tile bg-raised px-4 py-3 text-sm text-ink">
          Ba mẹ muốn nói chuyện thêm với con về {declined.title}. Con chọn món khác hoặc hỏi ba mẹ nha.
        </p>
      )}
      <label className={FIELD_LABEL}>
        Tên món
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 40))}
          placeholder="VD: Bộ lego, truyện tranh"
          className={FIELD}
        />
      </label>
      <MoneyField label="Giá khoảng" value={price} onChange={setPrice} quick={[50_000, 100_000, 200_000]} />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-ink">Chọn hình</span>
        <div role="radiogroup" aria-label="Hình mục tiêu" className="flex flex-wrap gap-2">
          {GOAL_IMAGES.map((img) => (
            <button
              key={img}
              type="button"
              role="radio"
              aria-checked={image === img}
              aria-label={img}
              onClick={() => setImage(img)}
              className={`flex size-11 items-center justify-center rounded-tile border ${
                image === img ? "border-ink bg-amber-soft text-amber-text" : "border-control text-muted"
              }`}
            >
              <Icon name={img as IconName} size={20} />
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted">Ba mẹ đồng ý một lần. Khi đủ tiền, con tự mua, không phải xin lại.</p>
      <div>
        <button
          type="button"
          disabled={!title.trim() || price <= 0}
          onClick={() => apply((s) => proposeGoal(s, child.id, { title, price, image }))}
          className={btn}
        >
          Gửi ba mẹ xem
        </button>
      </div>
    </Section>
  );
}

function ActiveGoal({
  child,
  goal,
  today,
  apply,
  btn,
  onBought,
}: {
  child: Child;
  goal: KidGoal;
  today: string;
  apply: Apply;
  btn: string;
  onBought: (text: string) => void;
}) {
  const saved = goalSaved(child);
  const left = goalLeft(child);
  const spendable = pocket(child, "spend")?.balance ?? 0;
  const [amount, setAmount] = useState(Math.min(spendable, left));
  const [paid, setPaid] = useState(goal.price);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const pct = Math.min(100, Math.round((saved / goal.price) * 100));
  const toGo = choresToGo(child, today);
  const reached = left === 0;

  const buy = () => {
    const r = buyGoal({ today, children: [child], notices: [], seq: 0 }, child.id, paid);
    if (r.outcome !== "ok") {
      setNote(BUY_TEXT[r.outcome]);
      return;
    }
    const days = daysBetween(goal.approvedAt ?? goal.date, today);
    apply((s) => buyGoal(s, child.id, paid).state);
    onBought(`Con đã tự mua được ${goal.title} sau ${days} ngày để dành.`);
  };

  return (
    <Section title="Mục tiêu của con">
      <GoalHead goal={goal} />
      <div className="flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label={`Đã để dành cho ${goal.title}`}
          aria-valuemin={0}
          aria-valuemax={goal.price}
          aria-valuenow={Math.min(saved, goal.price)}
          className="h-3 rounded-full bg-raised"
        >
          <div className="h-3 rounded-full bg-brand" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-sm text-ink">
          {reached ? (
            "Đủ rồi! Con mua luôn nhé?"
          ) : (
            <>
              Còn <Money amount={left} format="short" className="font-semibold" /> nữa
              {toGo ? `. Làm thêm ${toGo} việc là đủ.` : "."}
            </>
          )}
        </p>
      </div>

      {reached ? (
        <div className="flex flex-col gap-3">
          <MoneyField
            label="Giá lúc mua"
            value={paid}
            onChange={setPaid}
            note={`Giá thật cao hơn ${Math.round(GOAL_PRICE_SLACK * 100)}% so với lúc đặt thì con hỏi lại ba mẹ.`}
          />
          <div>
            <button type="button" disabled={paid <= 0} onClick={buy} className={btn}>
              <Icon name="bag" size={16} />
              Mua món này
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <MoneyField
            label="Bỏ từ Tiêu dần"
            value={amount}
            onChange={setAmount}
            note={spendable > 0 ? undefined : "Ngăn Tiêu dần đang hết. Làm việc nhà để nhận thưởng nha."}
          />
          <div>
            <button
              type="button"
              disabled={amount <= 0 || amount > spendable}
              onClick={() => {
                apply((s) => saveToGoal(s, child.id, amount));
                setAmount(0);
              }}
              className={btn}
            >
              Bỏ tiền vào mục tiêu
            </button>
          </div>
        </div>
      )}
      {note && (
        <p role="alert" className="text-sm text-coral-text">
          {note}
        </p>
      )}

      {leaving ? (
        <div className="flex flex-wrap items-center gap-3 rounded-tile bg-raised px-4 py-3 text-sm">
          <span className="flex-1 text-ink">Tiền trong Mục tiêu sẽ về ngăn Tiêu dần, không mất đồng nào.</span>
          <button type="button" onClick={() => apply((s) => dropGoal(s, child.id))} className="btn btn-secondary">
            Đổi ý
          </button>
          <button type="button" onClick={() => setLeaving(false)} className="btn-text">
            Thôi
          </button>
        </div>
      ) : (
        <div>
          <button type="button" onClick={() => setLeaving(true)} className="btn-text text-sm">
            Con đổi ý
          </button>
        </div>
      )}
    </Section>
  );
}

/** Tủ đồ con tự mua: những món con đã để dành và tự mua được. */
export function BoughtShelf({ child }: { child: Child }) {
  const bought = (child.goals ?? []).filter((g) => g.status === "bought").reverse();
  if (bought.length === 0) return null;
  return (
    <Section title="Tủ đồ con tự mua">
      <ul className="flex flex-col divide-y divide-rule">
        {bought.map((g) => (
          <li key={g.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-tile bg-amber-soft text-amber-text">
              <Icon name={goalIcon(g)} size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-ink">{g.title}</span>
              <span className="block text-xs text-muted">
                Để dành {daysBetween(g.approvedAt ?? g.date, g.boughtAt ?? g.date)} ngày
              </span>
            </span>
            <Money amount={g.paid ?? g.price} format="short" className="text-ink" />
          </li>
        ))}
      </ul>
    </Section>
  );
}

