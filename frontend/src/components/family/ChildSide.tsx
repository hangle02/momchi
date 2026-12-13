import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  CATEGORY_TEXT,
  PRIVACY_TEXT,
  SOFT_MESSAGES,
  acceptInvite,
  askParent,
  checkSpend,
  daysBetween,
  dismissStuck,
  nextRefill,
  openStuck,
  pocket,
  sendStuck,
  spend,
  spendableTotal,
  startStuck,
  suggestedPrivacy,
  todaySpendable,
  updateChild,
} from "../../lib/family";
import type { Child, FamilyState, Privacy, SpendInput, SpendOutcome, Stuck } from "../../lib/family";
import { api } from "../../lib/api";
import { formatShortDate } from "../../lib/format";
import Icon from "../ui/icons";
import Money from "../ui/Money";
import { BoughtShelf, KidChores, KidGoalCard, KidHero } from "./KidSide";
import LixiPanel, { LixiBook } from "./LixiPanel";
import { Avatar, ChoiceCard, MessageFeed, MoneyField, Section, SettingRow, Switch, walletNote } from "./parts";

type Apply = (fn: (s: FamilyState) => FamilyState) => void;

const TRY_SPEND: Record<Child["scenario"], SpendInput[]> = {
  kid: [
    { merchant: "Kem", category: "food", amount: 10_000 },
    { merchant: "Truyện tranh", category: "fun", amount: 25_000 },
    { merchant: "Bút màu", category: "study", amount: 60_000 },
    { merchant: "Nạp game", category: "game", amount: 20_000 },
  ],
  study: [
    { merchant: "Cơm tấm", category: "food", amount: 40_000 },
    { merchant: "Grab Bike", category: "transport", amount: 25_000 },
    { merchant: "Photo tài liệu", category: "study", amount: 15_000 },
    { merchant: "Vé xem phim", category: "fun", amount: 90_000 },
  ],
  allowance: [
    { merchant: "Trà sữa", category: "food", amount: 35_000 },
    { merchant: "Xe buýt", category: "transport", amount: 7_000 },
    { merchant: "Sách tham khảo", category: "study", amount: 150_000 },
    { merchant: "Nạp game", category: "game", amount: 50_000 },
  ],
  lixi: [
    { merchant: "Truyện tranh", category: "fun", amount: 30_000 },
    { merchant: "Bộ màu vẽ", category: "study", amount: 120_000 },
  ],
};

/** Góc nhìn của con: một con số dễ hiểu ở trên cùng, lời nhắn của ba mẹ, nút "Con hơi kẹt".
 *  Mọi thứ khác (các ngăn, cài đặt) lùi xuống, gập lại. */
export default function ChildSide({
  child,
  index = 0,
  state,
  apply,
  aiUser = null,
}: {
  child: Child;
  index?: number;
  state: FamilyState;
  apply: Apply;
  /** Tài khoản để gọi AI soạn câu nhắn (tài khoản ba mẹ); null = chỉ dùng câu soạn sẵn. */
  aiUser?: string | null;
}) {
  if (!child.privacy) return <AcceptInvite child={child} index={index} apply={apply} />;
  const stuck = openStuck(child);
  const waiting = child.asks.filter((a) => a.status === "pending");
  const sent = child.stuck.find((k) => k.status === "sent");

  return (
    <div className="flex flex-col gap-4">
      {stuck && <StuckPrompt child={child} stuck={stuck} apply={apply} today={state.today} aiUser={aiUser} />}
      {sent && !stuck && (
        <p role="status" className="flex items-start gap-2 rounded-tile bg-mint-soft px-4 py-3 text-sm text-ink">
          <Icon name="check" size={16} className="mt-0.5 text-mint-text" />
          Đã nhắn ba mẹ: "{sent.message}". Ba mẹ không thấy số dư hay khoản chi của con.
        </p>
      )}

      {child.scenario === "kid" ? (
        <>
          <KidHero child={child} />
          {child.lixi && child.lixi.stage !== "done" && (
            <LixiPanel child={child} viewer="child" today={state.today} apply={apply} />
          )}
          <KidGoalCard
            child={child}
            today={state.today}
            apply={apply}
            primary={!(child.lixi && child.lixi.stage === "splitting")}
          />
          <KidChores child={child} today={state.today} apply={apply} />
          <BoughtShelf child={child} />
          <LixiBook child={child} viewer="child" apply={apply} />
        </>
      ) : child.scenario === "lixi" ? (
        <LixiPanel child={child} viewer="child" today={state.today} apply={apply} />
      ) : (
        <Hero child={child} today={state.today} />
      )}

      {child.scenario !== "lixi" && child.scenario !== "kid" && !stuck && (
        <button
          type="button"
          onClick={() => apply((s) => startStuck(s, child.id, "child"))}
          className="card flex items-center gap-3 text-left hover:bg-raised"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text">
            <Icon name="heart" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">Con hơi kẹt</span>
            <span className="block text-xs text-muted">Nhắn ba mẹ một câu. Con chọn nói gì, có kèm số tiền hay không.</span>
          </span>
          <Icon name="chevron-right" size={16} className="text-muted" />
        </button>
      )}

      {waiting.length > 0 && (
        <Section title="Đang chờ ba mẹ">
          <ul className="flex flex-col divide-y divide-rule">
            {waiting.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                <Icon name="clock" size={16} className="text-muted" />
                <span className="flex-1 text-ink">
                  {a.kind === "withdraw" ? `Rút từ ${pocket(child, a.merchant ?? "")?.name ?? "Để dành"}` : a.merchant}
                </span>
                <Money amount={a.amount} format="short" className="text-muted" />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {child.scenario !== "lixi" && (
        <Section title="Lời nhắn từ ba mẹ">
          <MessageFeed items={child.incoming} empty="Chưa có lời nhắn nào." max={3} />
        </Section>
      )}

      {(child.scenario === "kid" ? spendableTotal(child) > 0 : child.scenario !== "lixi" || !!pocket(child, "lx-0")) && (
        <TrySpend child={child} apply={apply} today={state.today} />
      )}

      <ChildSettings child={child} apply={apply} />
    </div>
  );
}

function AcceptInvite({ child, index, apply }: { child: Child; index: number; apply: Apply }) {
  const [privacy, setPrivacy] = useState<Privacy>(suggestedPrivacy(child.age));
  return (
    <section aria-labelledby="invite-title" className="card flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3 text-center">
        <Avatar name={child.name} index={index} size={56} />
        <div>
          <h2 id="invite-title" className="text-xl font-semibold text-ink">
            Ba mẹ mời {child.name} vào Nhà Mình
          </h2>
          <p className="mt-1 text-sm text-muted">Trước khi nhận lời, con chọn ba mẹ được thấy đến đâu.</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {(Object.keys(PRIVACY_TEXT) as Privacy[]).map((p) => (
          <ChoiceCard
            key={p}
            name="privacy"
            checked={privacy === p}
            onSelect={() => setPrivacy(p)}
            title={PRIVACY_TEXT[p].title}
            sub={PRIVACY_TEXT[p].sub}
          />
        ))}
      </div>
      <p className="text-center text-xs text-muted">Con đổi lại được bất cứ lúc nào. {walletNote(child)}</p>
      <button type="button" onClick={() => apply((s) => acceptInvite(s, child.id, privacy))} className="btn btn-primary w-full">
        Nhận lời mời
      </button>
    </section>
  );
}

function Hero({ child, today }: { child: Child; today: string }) {
  const left = todaySpendable(child, today);
  const refill = nextRefill(child, today);
  const spentToday = child.txns.filter((t) => t.date === today).reduce((s, t) => s + t.amount, 0);
  const cheer =
    spentToday === 0
      ? "Hôm nay con chưa tiêu gì."
      : left > 0
        ? "Con đang tiêu đều tay, giữ vậy nha."
        : "Phần hôm nay đã dùng hết, mai lại có tiếp nha.";
  const saving = pocket(child, "saving")?.balance ?? 0;

  return (
    <section aria-labelledby="today-title" className="flex flex-col gap-5 rounded-card bg-coral-soft p-5">
      <p className="text-sm font-medium text-ink">Chào {child.name}</p>
      <div className="flex flex-col gap-1">
        <h2 id="today-title" className="text-sm text-muted">
          Hôm nay còn tiêu được
        </h2>
        <Money amount={left} format="short" className="text-[40px] leading-[48px] font-semibold text-ink" />
        <p className="text-sm text-ink">{cheer}</p>
      </div>
      <dl className="flex flex-col divide-y divide-rule rounded-tile bg-surface px-4 text-sm">
        {child.scenario === "study" ? (
          <>
            <Line label="Ăn uống và tự do còn" value={<Money amount={spendableTotal(child)} format="short" />} />
            <Line
              label="Trọ, điện nước"
              value={<span className="text-mint-text">Tự trả ngày {child.study?.rentDay}</span>}
            />
            {saving > 0 && <Line label="Tiết kiệm" value={<Money amount={saving} format="short" />} />}
          </>
        ) : (
          <Line label="Tuần này còn" value={<Money amount={spendableTotal(child)} format="short" />} />
        )}
        {refill && <Line label="Tiền mới về" value={formatShortDate(refill)} />}
      </dl>
    </section>
  );
}

function Line({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="tabular font-medium text-ink">{value}</dd>
    </div>
  );
}

/** "Con hơi kẹt": con thấy trước, chọn câu nhắn mềm, gửi kèm số tiền hoặc không, hoặc tự lo.
 *  Con xem trước đúng câu ba mẹ sẽ nhận. */
function StuckPrompt({
  child,
  stuck,
  apply,
  today,
  aiUser,
}: {
  child: Child;
  stuck: Stuck;
  apply: Apply;
  today: string;
  aiUser: string | null;
}) {
  const [options, setOptions] = useState<string[]>(SOFT_MESSAGES);
  const [fromAi, setFromAi] = useState(false);
  const [message, setMessage] = useState(SOFT_MESSAGES[0]);
  const [touched, setTouched] = useState(false);
  // AI soạn 3 câu theo hoàn cảnh (chỉ biết lý do và số ngày tới hạn, không thấy số dư).
  useEffect(() => {
    if (!aiUser) return;
    let alive = true;
    api
      .familyStuckMessages(aiUser, {
        reason: stuck.source === "forecast" ? "rent" : "self",
        due_in_days: stuck.dueDate ? Math.max(0, daysBetween(today, stuck.dueDate)) : null,
      })
      .then((d) => {
        if (!alive || d.messages.length === 0) return;
        setOptions(d.messages);
        setFromAi(d.source === "ai");
        setMessage((m) => (touched ? m : d.messages[0]));
      })
      .catch(() => {
        /* giữ câu soạn sẵn */
      });
    return () => {
      alive = false;
    };
    // Chỉ gọi lại khi đổi lần "hơi kẹt"; câu con đã chọn (touched) không bị ghi đè.
  }, [aiUser, stuck.id]);
  const [withAmount, setWithAmount] = useState(false);
  const [amount, setAmount] = useState(stuck.shortfall || 200_000);
  const forecast = stuck.source === "forecast";
  return (
    <section aria-labelledby="stuck-title" className="card flex flex-col gap-5 border-coral-text/40">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text">
          <Icon name={forecast ? "alert" : "heart"} size={20} />
        </span>
        <div>
          <h2 id="stuck-title" className="card-title">
            {forecast ? "Ví có thể thiếu cho tiền trọ" : "Muốn nhắn ba mẹ không?"}
          </h2>
          <p className="text-sm text-muted">
            {forecast && stuck.dueDate ? (
              <>
                Tiền trọ đến hạn {formatShortDate(stuck.dueDate)}, còn thiếu khoảng{" "}
                <Money amount={stuck.shortfall} format="short" className="font-semibold text-ink" />. Chỉ con thấy dòng này.
              </>
            ) : (
              "Chỉ con thấy bước này. Báo ba mẹ hay không là con quyết."
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-ink">
          Con muốn nhắn gì?
          {fromAi && (
            <span className="flex items-center gap-1 text-xs font-normal text-coral-text">
              <Icon name="sparkle" size={12} />
              Momchi soạn theo hoàn cảnh của con
            </span>
          )}
        </p>
        <div role="radiogroup" aria-label="Câu nhắn" className="flex flex-col gap-2">
          {options.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={message === m}
              onClick={() => {
                setMessage(m);
                setTouched(true);
              }}
              className={`flex min-h-11 items-center justify-between gap-2 rounded-2xl rounded-br-md border px-4 py-2 text-left text-sm ${
                message === m ? "border-brand bg-coral-soft font-medium text-ink" : "border-control text-ink"
              }`}
            >
              {m}
              {message === m && <Icon name="check" size={16} className="text-brand-text" />}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">Kèm số tiền</p>
          <p className="text-xs text-muted">Tắt thì ba mẹ chỉ nhận câu nhắn.</p>
        </div>
        <Switch checked={withAmount} onChange={setWithAmount} label="Kèm số tiền" />
      </div>
      {withAmount && <MoneyField label="Con cần khoảng" value={amount} onChange={setAmount} />}

      <p className="rounded-tile bg-raised px-4 py-3 text-xs text-muted">
        Ba mẹ sẽ nhận: <span className="text-ink">"{message}"</span>
        {withAmount && amount > 0 && (
          <>
            {" "}
            kèm <Money amount={amount} format="short" className="text-ink" />
          </>
        )}
        , cùng lời nhắc gọi hỏi thăm con.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => apply((s) => sendStuck(s, child.id, stuck.id, message, withAmount ? amount : null))}
          className="btn btn-primary"
        >
          <Icon name="send" size={16} />
          Nhắn ba mẹ
        </button>
        <button type="button" onClick={() => apply((s) => dismissStuck(s, child.id, stuck.id))} className="btn-text">
          Con tự lo được
        </button>
      </div>
      {forecast && child.autoAlert && (
        <p className="text-xs text-muted">
          Con đang bật cảnh báo tự động: nếu sát hạn mà con chưa trả lời, ba mẹ nhận một lời nhắc chung, không có con số.
        </p>
      )}
    </section>
  );
}

const OUTCOME_TEXT: Record<SpendOutcome, string> = {
  ok: "Đã trả.",
  needs_ok: "Khoản này lớn hơn mức ba mẹ đặt, Momchi đã gửi ba mẹ duyệt. Duyệt xong là trả luôn.",
  blocked: "Danh mục này đang tắt.",
  not_enough: "Ví chưa đủ cho khoản này.",
};

function TrySpend({ child, apply, today }: { child: Child; apply: Apply; today: string }) {
  const [result, setResult] = useState<{ input: SpendInput; outcome: SpendOutcome; asked?: boolean } | null>(null);
  const items = TRY_SPEND[child.scenario];
  const pay = (input: SpendInput) => {
    // Tính kết quả từ state đang hiển thị; apply chạy cùng logic nên khớp.
    setResult({ input, outcome: checkSpend(child, input) });
    apply((s) => spend(s, child.id, input).state);
  };
  return (
    <Section title="Thử trả tiền" aside={<span className="text-xs text-muted">Bản thử</span>}>
      <div className="flex flex-wrap gap-2">
        {items.map((it) => (
          <button
            key={it.merchant}
            type="button"
            onClick={() => pay(it)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-control px-4 text-sm text-ink hover:border-muted"
          >
            {it.merchant}
            <Money amount={it.amount} format="short" className="text-muted" />
          </button>
        ))}
      </div>
      {result && (
        <div role="status" className="flex flex-col gap-2 rounded-tile bg-raised px-4 py-3 text-sm text-ink">
          <p>
            <span className="font-medium">{result.input.merchant}</span> ({CATEGORY_TEXT[result.input.category]}):{" "}
            {result.asked ? "Đã gửi ba mẹ, chờ duyệt nha." : OUTCOME_TEXT[result.outcome]}
            {result.outcome === "ok" && (
              <>
                {" "}
                Hôm nay còn tiêu được <Money amount={todaySpendable(child, today)} format="short" className="font-semibold" />.
              </>
            )}
          </p>
          {result.outcome === "blocked" && !result.asked && (
            <div>
              <button
                type="button"
                onClick={() => {
                  apply((s) => askParent(s, child.id, result.input, "blocked"));
                  setResult({ ...result, asked: true });
                }}
                className="btn btn-secondary"
              >
                Xin ba mẹ?
              </button>
            </div>
          )}
          {result.outcome === "not_enough" && (
            <p className="text-muted">
              Ví còn <Money amount={spendableTotal(child)} format="short" />. Nếu cần, bấm "Con hơi kẹt" nha.
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

function ChildSettings({ child, apply }: { child: Child; apply: Apply }) {
  return (
    <section aria-label="Cài đặt của con" className="card py-2">
      <ul className="flex flex-col divide-y divide-rule">
        <SettingRow icon="user" title="Ba mẹ được thấy" value={PRIVACY_TEXT[child.privacy!].title}>
          {(Object.keys(PRIVACY_TEXT) as Privacy[]).map((p) => (
            <ChoiceCard
              key={p}
              name={`privacy-${child.id}`}
              checked={child.privacy === p}
              onSelect={() => apply((s) => acceptInvite(s, child.id, p))}
              title={PRIVACY_TEXT[p].title}
              sub={PRIVACY_TEXT[p].sub}
            />
          ))}
        </SettingRow>
        {child.scenario === "study" && (
          <SettingRow icon="alert" title="Cảnh báo tự động" value={child.autoAlert ? "Đang bật" : "Đang tắt"}>
            <div className="flex items-start gap-3">
              <p className="min-w-0 flex-1 text-xs leading-5 text-muted">
                Khi ví có thể thiếu tiền trọ mà con chưa trả lời, sát hạn ba mẹ nhận một lời nhắc chung, không có con số.
              </p>
              <Switch
                checked={child.autoAlert}
                onChange={(v) => apply((s) => updateChild(s, child.id, (c) => ({ ...c, autoAlert: v })))}
                label="Cảnh báo tự động"
              />
            </div>
          </SettingRow>
        )}
        <SettingRow icon="wallet" title="Ví của con" value={child.wallet === "sub" ? "Ví phụ" : "Ví phụ, chờ mở ví riêng"}>
          <p className="text-xs leading-5 text-muted">{walletNote(child)}</p>
        </SettingRow>
      </ul>
    </section>
  );
}
