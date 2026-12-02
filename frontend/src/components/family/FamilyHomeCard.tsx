import { useState } from "react";
import { Link } from "react-router-dom";
import { SCENARIO_TEXT, childStatus } from "../../lib/family";
import type { FamilyState } from "../../lib/family";
import { loadFamily } from "../../lib/familyStore";
import Icon from "../ui/icons";
import { Avatar } from "./parts";

/** Thẻ Nhà Mình trên Tổng quan: các con đang thế nào, việc nào cần ba mẹ. Chưa có con thì là lối vào. */
export default function FamilyHomeCard({ user, family }: { user: string; family?: FamilyState }) {
  const [state] = useState(() => family ?? loadFamily(user));

  if (state.children.length === 0) {
    return (
      <Link to="/family" className="card flex items-center gap-3 hover:bg-raised">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-text">
          <Icon name="family" size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">Nhà Mình</span>
          <span className="block text-xs text-muted">Cùng con dùng Quỹ: lì xì, học xa nhà, tiền tiêu vặt.</span>
        </span>
        <Icon name="chevron-right" size={16} className="text-muted" />
      </Link>
    );
  }

  const attention = state.children.filter((c) => childStatus(state, c).tone === "attention").length;
  return (
    <section aria-labelledby="home-family" className="card flex flex-col gap-2">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h2 id="home-family" className="card-title">
          Nhà Mình
        </h2>
        {attention > 0 && (
          <span className="tabular rounded-full bg-coral-soft px-2 text-xs font-semibold leading-5 text-coral-text">
            {attention} cần ba mẹ
          </span>
        )}
      </div>
      <ul className="flex flex-col divide-y divide-rule">
        {state.children.map((c, i) => {
          const st = childStatus(state, c);
          return (
            <li key={c.id}>
              <Link to={`/family?child=${c.id}`} className="flex min-h-14 items-center gap-3 py-2 hover:bg-raised">
                <Avatar name={c.name} index={i} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">
                    {c.name} <span className="font-normal text-muted">· {SCENARIO_TEXT[c.scenario].title}</span>
                  </span>
                  <span
                    className={`block truncate text-xs ${
                      st.tone === "attention" ? "text-coral-text" : st.tone === "ok" ? "text-mint-text" : "text-muted"
                    }`}
                  >
                    {st.text}
                  </span>
                </span>
                <Icon name="chevron-right" size={16} className="text-muted" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
