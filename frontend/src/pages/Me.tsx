import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ProfileRow, ShellFoot, usePendingCount, usePersona, useWho } from "../components/layout/MobileShell";
import Icon from "../components/ui/icons";
import type { IconName } from "../components/ui/icons";
import Money from "../components/ui/Money";
import { getCurrentUser } from "../lib/format";
import type { AutonomyLevel, UserState } from "../lib/types";
import { useUserState } from "../lib/userState";

const LEVEL_TEXT: Record<AutonomyLevel, string> = {
  suggest_only: "Chỉ gợi ý",
  ask_first: "Hỏi bạn trước",
  auto_notify: "Tự làm rồi báo",
};

/** Trang "Tôi": hồ sơ người dùng, cài đặt AI (Momchi được làm gì), tài khoản / bản demo. */
export default function Me() {
  const user = getCurrentUser();
  const who = useWho();
  const persona = usePersona(who.real ? null : user);
  const { state } = useUserState(user);
  const pending = usePendingCount(user);
  const name = who.real ? who.real.display_name || who.real.username : (persona?.name ?? "…");
  const kind = who.real
    ? `@${who.real.username}`
    : who.demo
      ? `Tài khoản demo @${who.demo.username}`
      : "Đang dùng thử hồ sơ mẫu";

  return (
    <>
      <section aria-label="Hồ sơ" className="card flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className="flex size-16 shrink-0 items-center justify-center rounded-full bg-active text-2xl font-semibold text-ink"
          >
            {name.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-ink">{name}</h2>
            <p className="truncate text-sm text-muted">{kind}</p>
          </div>
        </div>
        {persona?.bio && !who.real && <p className="text-sm text-muted">{persona.bio}</p>}
        {state && <ProfileStats state={state} />}
      </section>

      <section aria-labelledby="ai-title" className="card flex flex-col gap-1">
        <h2 id="ai-title" className="card-title pb-1">
          Cài đặt AI
        </h2>
        {state && (
          <p className="pb-2 text-sm text-muted">
            {state.autonomy.paused
              ? "Momchi đang tạm dừng, chỉ gợi ý chứ không tự chuyển tiền."
              : `Mặc định: ${LEVEL_TEXT[state.autonomy.default_level].toLowerCase()}, tự làm tối đa `}
            {!state.autonomy.paused && <Money amount={state.autonomy.max_auto_amount} format="short" />}
            {!state.autonomy.paused && " mỗi lần."}
          </p>
        )}
        <ul className="flex flex-col divide-y divide-rule">
          <Row
            to="/permissions"
            icon="permissions"
            title="Quyền của Momchi"
            sub="Việc nào Momchi tự làm, việc nào hỏi bạn, Quỹ nào khóa lại"
          />
          <Row
            to="/actions"
            icon="inbox"
            title="Lời dặn của Momchi"
            sub={pending > 0 ? `${pending} việc đang chờ bạn duyệt` : "Không có việc nào đang chờ"}
          />
          <Row to="/insights" icon="sparkle" title="Momchi hiểu bạn" sub="Thói quen chi tiêu, tiền về, khoản cố định" />
          <Row to="/plan" icon="sliders" title="Kế hoạch Quỹ" sub="Xem lại cách chia tiền vào các Quỹ" />
          <Row to="/chat" icon="chat" title="Hỏi Momchi" sub="Hỏi về tiền của bạn, nhờ chuyển hay đổi quy tắc" />
        </ul>
      </section>

      <section aria-labelledby="more-title" className="card flex flex-col gap-1">
        <h2 id="more-title" className="card-title pb-1">
          Tiền của bạn
        </h2>
        <ul className="flex flex-col divide-y divide-rule">
          <Row to="/history" icon="list" title="Lịch sử giao dịch" sub="Biến động thu chi theo tháng" />
          <Row to="/cash" icon="cash" title="Tiền mặt" sub="Ghi khoản chi tiền mặt, đếm lại ví" />
        </ul>
      </section>

      <section aria-label={who.real ? "Tài khoản" : "Hồ sơ và bản demo"} className="card flex flex-col gap-4">
        <ProfileRow who={who} persona={persona} />
        <ShellFoot who={who} />
      </section>
    </>
  );
}

function ProfileStats({ state }: { state: UserState }) {
  const total = state.wallet_balance + state.funds.reduce((s, f) => s + f.balance, 0);
  const stats: { label: string; value: ReactNode }[] = [
    { label: "Tổng tiền", value: <Money amount={total} format="short" /> },
    { label: "Số Quỹ", value: <span className="tabular">{state.funds.length}</span> },
    {
      label: "Thu nhập/tháng",
      value: state.expected_monthly_income ? (
        <Money amount={state.expected_monthly_income} format="short" />
      ) : (
        "Chưa rõ"
      ),
    },
  ];
  return (
    <dl className="grid grid-cols-3 gap-2 rounded-tile bg-raised p-3">
      {stats.map((s) => (
        <div key={s.label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="truncate text-xs text-muted">{s.label}</dt>
          <dd className="truncate text-base font-semibold text-ink">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Row({ to, icon, title, sub }: { to: string; icon: IconName; title: string; sub: string }) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 items-center gap-3 py-2.5 hover:bg-raised">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-raised text-ink">
          <Icon name={icon} size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">{title}</span>
          <span className="block text-xs text-muted">{sub}</span>
        </span>
        <Icon name="chevron-right" size={16} className="shrink-0 text-muted" />
      </Link>
    </li>
  );
}
