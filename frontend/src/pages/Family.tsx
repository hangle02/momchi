import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AddChild from "../components/family/AddChild";
import ParentSide from "../components/family/ParentSide";
import { Avatar } from "../components/family/parts";
import Icon from "../components/ui/icons";
import { addChild, advanceDay, catchUpTo } from "../lib/family";
import { useFamily } from "../lib/familyStore";
import { getCurrentUser } from "../lib/format";
import { useUserState } from "../lib/userState";

/** Nhà Mình, phía ba mẹ. Con đăng nhập riêng ở /con bằng mã mời (xem ChildApp).
 *  Bản thử: dữ liệu nằm trên trình duyệt này, nên con mở /con ở tab khác trên cùng máy. */
export default function Family() {
  const user = getCurrentUser();
  // Ngày của Nhà Mình đi theo ngày của app (đồng hồ demo hoặc ngày thật của tài khoản).
  const appToday = useUserState(user).state?.today;
  const { state, apply, reset } = useFamily(user, appToday);
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(params.get("child"));
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (appToday) apply((s) => catchUpTo(s, appToday));
  }, [appToday, apply]);

  const child = state.children.find((c) => c.id === selected) ?? state.children[0];
  const index = child ? state.children.indexOf(child) : 0;
  const showAdd = adding || state.children.length === 0;
  const [y, m, d] = state.today.split("-");

  return (
    <div className="flex max-w-[720px] flex-col gap-4">
      <DemoStrip
        date={`${Number(d)}/${Number(m)}/${y}`}
        onNextDay={() => apply(advanceDay)}
        onReset={() => {
          reset();
          setSelected(null);
          setAdding(false);
        }}
      />

      {state.children.length > 1 && (
        <nav aria-label="Các con" className="flex gap-4 overflow-x-auto px-1 pb-1">
          {state.children.map((c, i) => {
            const active = child?.id === c.id && !showAdd;
            return (
              <button
                key={c.id}
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => {
                  setSelected(c.id);
                  setAdding(false);
                }}
                className="flex w-16 shrink-0 flex-col items-center gap-1.5"
              >
                <span className={`rounded-full p-0.5 ${active ? "ring-2 ring-brand" : ""}`}>
                  <Avatar name={c.name} index={i} size={48} />
                </span>
                <span className={`max-w-full truncate text-xs ${active ? "font-semibold text-ink" : "text-muted"}`}>
                  {c.name}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-current={showAdd ? "true" : undefined}
            className="flex w-16 shrink-0 flex-col items-center gap-1.5"
          >
            <span className={`rounded-full p-0.5 ${showAdd ? "ring-2 ring-brand" : ""}`}>
              <span className="flex size-12 items-center justify-center rounded-full border border-dashed border-control text-muted">
                <Icon name="plus" size={20} />
              </span>
            </span>
            <span className="text-xs text-muted">Thêm con</span>
          </button>
        </nav>
      )}

      {showAdd || !child ? (
        <AddChild
          onCancel={state.children.length > 0 ? () => setAdding(false) : undefined}
          onCreate={(input) => {
            // addChild đặt id con mới là c<seq+1>.
            apply((s) => addChild(s, input).state);
            setSelected(`c${state.seq + 1}`);
            setAdding(false);
          }}
        />
      ) : (
        <ParentSide
          child={child}
          index={index}
          state={state}
          apply={apply}
          onAdd={state.children.length === 1 ? () => setAdding(true) : undefined}
        />
      )}
    </div>
  );
}

/** Dải điều khiển của bản thử: ngày hôm nay, tua sang ngày mai, làm lại. */
function DemoStrip({ date, onNextDay, onReset }: { date: string; onNextDay: () => void; onReset: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-tile border border-dashed border-control px-3 py-2">
      <span className="text-xs font-medium text-muted">Bản thử</span>
      <span className="flex items-center gap-1 text-xs text-muted">
        <Icon name="calendar" size={14} />
        <span className="tabular">{date}</span>
      </span>
      <span className="ml-auto" />
      <button
        type="button"
        onClick={onNextDay}
        title="Đến ngày thì tự nạp tiền, trả trọ, nạp tiền tiêu vặt thứ Hai, dự báo thiếu tiền"
        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-surface px-3 text-xs font-medium text-ink ring-1 ring-control hover:ring-muted"
      >
        Sang ngày mai
        <Icon name="arrow-right" size={12} />
      </button>
      <button type="button" onClick={onReset} className="text-xs font-medium text-brand-text hover:underline">
        Làm lại
      </button>
    </div>
  );
}
