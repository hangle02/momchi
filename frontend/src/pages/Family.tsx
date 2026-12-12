import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AddChild from "../components/family/AddChild";
import ChildSide from "../components/family/ChildSide";
import FamilyMembers from "../components/family/FamilyMembers";
import JoinFamily from "../components/family/JoinFamily";
import ParentSide from "../components/family/ParentSide";
import { Avatar, Segmented } from "../components/family/parts";
import { FamilyPayContext } from "../components/family/payContext";
import { SkeletonCards } from "../components/ui/States";
import Icon from "../components/ui/icons";
import { addChild, advanceDay, catchUpTo } from "../lib/family";
import { familyError, peekJoinCode, stashJoinCode, useFamily } from "../lib/familyStore";
import { getAuth } from "../lib/auth";
import { getCurrentUser } from "../lib/format";
import { useUserState } from "../lib/userState";

/** Nhà Mình. Mỗi người dùng tài khoản Momchi của chính mình:
 *  - chủ nhà (ba/mẹ tạo đầu tiên) và ba/mẹ cùng quản lý thấy góc Ba mẹ;
 *  - con vào bằng "Mình là con" + mã ba mẹ gửi, thấy góc của con.
 *  Dữ liệu lưu trên backend nên mỗi người dùng máy riêng vẫn thấy chung một nhà. */
export default function Family() {
  const user = getCurrentUser();
  // Ngày của Nhà Mình đi theo ngày của app (đồng hồ demo hoặc ngày thật của tài khoản).
  const appToday = useUserState(user).state?.today;
  const { state, apply, pay, reset, meta, ready, syncError, join, leave, remove } = useFamily(user, appToday);
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(params.get("child"));
  const [adding, setAdding] = useState(false);
  const [inviteCode] = useState(() => params.get("join") ?? peekJoinCode());
  const [side, setSide] = useState<"parent" | "child" | "coparent">(inviteCode ? "child" : "parent");
  const role = meta?.role ?? "owner";

  // Chỉ chủ nhà lo ngày của nhà (tự nạp tiền, trả trọ…): con và ba/mẹ kia có thể ở ngày khác.
  useEffect(() => {
    if (ready && role === "owner" && appToday) apply((s) => catchUpTo(s, appToday));
  }, [ready, role, appToday, apply]);

  if (!ready && !meta) return <SkeletonCards count={2} />;

  const banner = syncError && (
    <p role="status" className="rounded-tile bg-coral-soft px-3 py-2 text-sm text-coral-text">
      Momchi chưa lưu được lên máy chủ, sẽ tự thử lại. Thay đổi vẫn nằm trên máy này.
    </p>
  );

  if (role === "child") {
    const index = state.children.findIndex((c) => c.id === meta?.child_id);
    const child = state.children[index];
    return (
      <div className="flex max-w-[720px] flex-col gap-4">
        {banner}
        <section className="flex items-center gap-3 px-1">
          <span className="flex size-10 items-center justify-center rounded-full bg-coral-soft text-coral-text">
            <Icon name="family" size={20} />
          </span>
          <p className="min-w-0 flex-1 text-sm text-muted">
            Bạn đang ở Nhà Mình của <span className="font-semibold text-ink">{meta?.owner_name}</span>
          </p>
          <LeaveButton onLeave={leave} />
        </section>
        {child ? (
          <ChildSide child={child} index={index} state={state} apply={apply} aiUser={user} />
        ) : (
          <p className="card text-sm text-muted">Ba mẹ đang sửa lại Nhà Mình. Bạn chờ chút nha.</p>
        )}
      </div>
    );
  }

  const child = state.children.find((c) => c.id === selected) ?? state.children[0];
  const index = child ? state.children.indexOf(child) : 0;
  const empty = state.children.length === 0;
  const showAdd = adding || empty;
  const [y, m, d] = state.today.split("-");

  return (
    <FamilyPayContext.Provider value={pay}>
      <div className="flex max-w-[720px] flex-col gap-4">
        {banner}
        {/* Tua ngày / làm lại chỉ cho tài khoản demo (demo_an, demo_binh, demo_chi). */}
        {role === "owner" && !empty && getAuth()?.account.kind === "demo" && (
          <DemoStrip
            date={`${Number(d)}/${Number(m)}/${y}`}
            onNextDay={() => apply(advanceDay)}
            onReset={() => {
              reset();
              setSelected(null);
              setAdding(false);
            }}
          />
        )}

        {role === "owner" && empty && (
          <div className="flex flex-col items-start gap-2 px-1">
            <Segmented
              label="Bạn là ai trong nhà"
              value={side === "coparent" ? "parent" : side}
              onChange={setSide}
              options={[
                { value: "parent", label: "Mình là ba mẹ" },
                { value: "child", label: "Mình là con" },
              ]}
            />
            {side === "parent" && (
              <button type="button" onClick={() => setSide("coparent")} className="btn-text text-sm">
                Ba/mẹ kia đã tạo Nhà Mình? Nhập mã cùng quản lý
              </button>
            )}
          </div>
        )}

        {role === "owner" && empty && side !== "parent" ? (
          <JoinFamily
            key={side}
            asParent={side === "coparent"}
            initialCode={side === "child" ? (inviteCode ?? "") : ""}
            onJoin={async (code: string) => {
              try {
                await join(code);
                stashJoinCode(null);
                return null;
              } catch (err) {
                return familyError(err, "Momchi chưa kết nối được, bạn thử lại giúp Momchi nha.");
              }
            }}
          />
        ) : (
          <>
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
                linked={meta?.members.some((mb) => mb.role === "child" && mb.child_id === child.id)}
                onAdd={state.children.length === 1 ? () => setAdding(true) : undefined}
              />
            )}
          </>
        )}

        {meta && (role !== "owner" || !empty) && (
          <FamilyMembers
            meta={meta}
            children={state.children}
            onLeave={role === "parent" ? leave : undefined}
            onRemove={async (id) => {
              try {
                await remove(id);
                return null;
              } catch (err) {
                return familyError(err, "Momchi chưa gỡ được, bạn thử lại giúp Momchi nha.");
              }
            }}
          />
        )}
      </div>
    </FamilyPayContext.Provider>
  );
}

function LeaveButton({ onLeave }: { onLeave: () => Promise<void> }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ask) {
    return (
      <button type="button" onClick={() => setAsk(true)} className="btn-text shrink-0 text-sm">
        Rời nhà
      </button>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-3 text-sm">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onLeave();
          } finally {
            setBusy(false);
            setAsk(false);
          }
        }}
        className="font-semibold text-coral-text hover:underline"
      >
        Rời luôn
      </button>
      <button type="button" onClick={() => setAsk(false)} className="text-muted hover:underline">
        Thôi
      </button>
    </span>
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
