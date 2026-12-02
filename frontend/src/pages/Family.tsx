import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AddChild from "../components/family/AddChild";
import ChildSide from "../components/family/ChildSide";
import ParentSide from "../components/family/ParentSide";
import { Avatar, Section, Segmented } from "../components/family/parts";
import Icon from "../components/ui/icons";
import { addChild, advanceDay, catchUpTo } from "../lib/family";
import { useFamily } from "../lib/familyStore";
import type { Viewer } from "../lib/familyStore";
import { getCurrentUser } from "../lib/format";
import { useUserState } from "../lib/userState";

/** Nhà Mình (bản thử): ba mẹ và con cùng dùng Quỹ. Con thấy trước, con tự quyết, ba mẹ đồng hành.
 *  Chưa có backend: dữ liệu nằm trên máy này; hai góc nhìn dùng chung một dữ liệu để thử cả hai phía. */
export default function Family() {
  const user = getCurrentUser();
  // Ngày của Nhà Mình đi theo ngày của app (đồng hồ demo hoặc ngày thật của tài khoản).
  const appToday = useUserState(user).state?.today;
  const { state, apply, viewer, setViewer, reset } = useFamily(user, appToday);
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(params.get("child"));
  useEffect(() => {
    if (appToday) apply((s) => catchUpTo(s, appToday));
  }, [appToday, apply]);
  const [adding, setAdding] = useState(false);
  const child = state.children.find((c) => c.id === selected) ?? state.children[0];
  const index = child ? state.children.indexOf(child) : 0;
  const showAdd = viewer === "parent" && (adding || state.children.length === 0);
  const [y, m, d] = state.today.split("-");

  return (
    <div className="flex max-w-[720px] flex-col gap-4">
      <DemoStrip
        viewer={viewer}
        onViewer={setViewer}
        date={`${Number(d)}/${Number(m)}/${y}`}
        onNextDay={() => apply(advanceDay)}
        onReset={() => {
          reset();
          setSelected(null);
          setAdding(false);
        }}
      />

      {viewer === "parent" && state.children.length > 1 && (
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
          {(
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
          )}
        </nav>
      )}

      {showAdd ? (
        <AddChild
          onCancel={state.children.length > 0 ? () => setAdding(false) : undefined}
          onCreate={(input) => {
            // addChild đặt id con mới là c<seq+1>.
            apply((s) => addChild(s, input).state);
            setSelected(`c${state.seq + 1}`);
            setAdding(false);
          }}
        />
      ) : !child ? (
        <Section title="Ba mẹ chưa mời con">
          <p className="text-sm text-muted">Chuyển sang xem như Ba mẹ để thêm con và gửi lời mời.</p>
        </Section>
      ) : viewer === "parent" ? (
        <ParentSide
          child={child}
          index={index}
          state={state}
          apply={apply}
          onSwitchToChild={() => setViewer("child")}
          onAdd={state.children.length === 1 ? () => setAdding(true) : undefined}
        />
      ) : (
        <ChildSide child={child} index={index} state={state} apply={apply} />
      )}
    </div>
  );
}

/** Dải điều khiển của bản thử: xem như ai, ngày hôm nay, tua sang ngày mai. Gọn một dòng, tách khỏi nội dung. */
function DemoStrip({
  viewer,
  onViewer,
  date,
  onNextDay,
  onReset,
}: {
  viewer: Viewer;
  onViewer: (v: Viewer) => void;
  date: string;
  onNextDay: () => void;
  onReset: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-tile border border-dashed border-control px-3 py-2">
      <span className="text-xs font-medium text-muted">Bản thử, xem như</span>
      <Segmented<Viewer>
        small
        label="Xem như"
        value={viewer}
        onChange={onViewer}
        options={[
          { value: "parent", label: "Ba mẹ" },
          { value: "child", label: "Con" },
        ]}
      />
      <span className="ml-auto flex items-center gap-1 text-xs text-muted">
        <Icon name="calendar" size={14} />
        <span className="tabular">{date}</span>
      </span>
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
