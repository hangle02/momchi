// Dữ liệu cho màn Mô phỏng (design.md §7A bước 4). Thuần, dễ test.
// Quy tắc chỉ chuyển tiền giữa các Quỹ: tổng cuối kỳ = baseline (+ lãi Sinh lời), không có "dư thêm".
import type { IconName } from "../components/ui/icons";
import { fundTone, toneForId, toneLine } from "./fundStyle";
import type { FundTone } from "./fundStyle";
import type { Fund, SimEvent, SimEventKind, SimulationResult } from "./types";
import { WALLET_ID } from "./types";

/** Tối đa số đường cùng lúc trên biểu đồ (dataviz: ≤ 6 series). */
export const MAX_SERIES = 6;

/** Cũ: bảng màu theo thứ tự. Nay mỗi Quỹ vẽ bằng màu nhận diện của chính nó (fundStyle, spec §2);
 *  giữ hằng này để biết số màu phân biệt tối đa mong đợi. */
export const FUND_COLORS = ["bills", "food", "transport", "fun", "care", "buffer"];
/** Ví: nét đứt màu mực, đủ tương phản ở cả sáng và tối. */
export const WALLET_COLOR = "var(--color-ink)";

export interface Series {
  id: string;
  name: string;
  /** Màu nhận diện của Quỹ (ô FundMark, chip chú thích). */
  tone: FundTone;
  color: string;
  dashed: boolean;
}

/** Series theo thứ tự Quỹ trong kế hoạch, Quỹ lạ (nếu có) sau đó, ví cuối cùng. */
export function seriesList(sim: SimulationResult, funds: Fund[]): Series[] {
  const keys = Object.keys(sim.balances);
  const ordered = [
    ...funds.map((f) => f.id).filter((id) => keys.includes(id)),
    ...keys.filter((id) => id !== WALLET_ID && !funds.some((f) => f.id === id)),
  ];
  const out: Series[] = ordered.map((id) => {
    const f = funds.find((x) => x.id === id);
    const tone = f ? fundTone(f) : toneForId(id, funds);
    return { id, name: f?.name ?? id, tone, color: toneLine(tone), dashed: false };
  });
  if (keys.includes(WALLET_ID))
    out.push({
      id: WALLET_ID,
      name: "Ví MoMo",
      tone: toneForId(WALLET_ID),
      color: WALLET_COLOR,
      dashed: true,
    });
  return out;
}

/** Mặc định: ví + các Quỹ đầu tiên, tổng ≤ MAX_SERIES. */
export function defaultActive(series: Series[]): string[] {
  const funds = series.filter((s) => s.id !== WALLET_ID).map((s) => s.id);
  const hasWallet = series.some((s) => s.id === WALLET_ID);
  const room = MAX_SERIES - (hasWallet ? 1 : 0);
  return [...funds.slice(0, room), ...(hasWallet ? [WALLET_ID] : [])];
}

/** Bật/tắt một đường; đã đủ MAX_SERIES thì không bật thêm. */
export function toggleSeries(active: string[], id: string, max = MAX_SERIES): string[] {
  if (active.includes(id)) return active.filter((x) => x !== id);
  return active.length >= max ? active : [...active, id];
}

export type ChartRow = { day: string } & Record<string, number | string>;

export function chartRows(sim: SimulationResult): ChartRow[] {
  return sim.days.map((day, i) => {
    const row: ChartRow = { day };
    for (const [id, values] of Object.entries(sim.balances)) row[id] = values[i] ?? 0;
    return row;
  });
}

export interface SimSummary {
  setAside: number;
  /** Tên các Quỹ nhận tiền để riêng (Dự phòng / Sinh lời / Mục tiêu) có trong kế hoạch. */
  setAsideFunds: string[];
  billsAlwaysOk: boolean;
  hasBills: boolean;
  /** Số lần một Quỹ không đủ, ví phải trả phần còn lại. */
  lowCount: number;
  /** Số ngày ví bị âm (ngoài đời Momchi gợi ý "Cần tiền gấp"). */
  shortfallDays: number;
  /** Số ngày tiền căng: có Quỹ không đủ hoặc ví bị âm. */
  tightDays: number;
  planEnd: number;
  baselineEnd: number;
  /** plan_end - baseline_end: chỉ là lãi Sinh lời (≥ 0), không phải tiền "dư thêm". */
  interest: number;
}

export function summarize(sim: SimulationResult, funds: Fund[]): SimSummary {
  const bills = new Set(funds.filter((f) => f.type === "bills").map((f) => f.id));
  const billIssue = sim.events.some(
    (e) => (e.kind === "low_balance" || e.kind === "shortfall") && bills.has(e.fund_id),
  );
  const shortDays = new Set(sim.events.filter((e) => e.kind === "shortfall").map((e) => e.date));
  return {
    setAside: sim.set_aside,
    setAsideFunds: funds
      .filter((f) => f.type === "buffer" || f.type === "saving" || f.type === "goal")
      .map((f) => f.name.replace(/^Quỹ\s+/, "")),
    billsAlwaysOk: bills.size > 0 && !billIssue,
    hasBills: bills.size > 0,
    lowCount: sim.events.filter((e) => e.kind === "low_balance").length,
    shortfallDays: shortDays.size,
    tightDays: new Set(
      sim.events.filter((e) => e.kind === "low_balance" || e.kind === "shortfall").map((e) => e.date),
    ).size,
    planEnd: sim.plan_end_balance,
    baselineEnd: sim.baseline_end_balance,
    interest: Math.max(0, sim.plan_end_balance - sim.baseline_end_balance),
  };
}

export type DayTone = "ok" | "low" | "short";

/** Mỗi ngày mô phỏng một tông: ví âm ("short") nặng hơn Quỹ thiếu ("low"). Cùng định nghĩa ngày căng
 *  với summarize(): số ngày khác "ok" = tightDays. */
export function dayTones(sim: SimulationResult): DayTone[] {
  const low = new Set(sim.events.filter((e) => e.kind === "low_balance").map((e) => e.date));
  const short = new Set(sim.events.filter((e) => e.kind === "shortfall").map((e) => e.date));
  return sim.days.map((d) => (short.has(d) ? "short" : low.has(d) ? "low" : "ok"));
}

/** "Dự phòng, Sinh lời và Đà Lạt" */
export function joinVi(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} và ${names[names.length - 1]}`;
}

export const EVENT_META: Record<SimEventKind, { glyph: IconName; label: string }> = {
  income: { glyph: "coins", label: "Tiền về" },
  income_split: { glyph: "split", label: "Chia tiền vào các Quỹ" },
  payment: { glyph: "receipt", label: "Khoản chi" },
  daily_allowance: { glyph: "wallet", label: "Nạp tiền tiêu hôm nay" },
  sweep_leftover: { glyph: "sprout", label: "Cất tiền thừa" },
  bill_reserve: { glyph: "house", label: "Giữ tiền hóa đơn" },
  goal_contribution: { glyph: "flag", label: "Góp mục tiêu" },
  restock_reserve: { glyph: "bottle", label: "Để dành đồ dùng" },
  wallet_float: { glyph: "wallet", label: "Nạp lại tiền sẵn trong ví" },
  repay_advance: { glyph: "undo", label: "Trả lại Quỹ đã mượn" },
  low_balance: { glyph: "alert", label: "Quỹ không đủ" },
  shortfall: { glyph: "alert", label: "Ví bị âm" },
};

export function isRoutineEvent(e: SimEvent): boolean {
  return e.kind === "payment";
}

/** Một dòng trong danh sách "Chuyện gì đã xảy ra": khoản tiền về gộp với lần chia của nó. */
export interface EventRow {
  key: string;
  date: string;
  kind: SimEventKind;
  fundId: string;
  amount: number;
  note: string;
  /** Khoản tiền về đã gộp với lần chia: phần vào từng Quỹ (theo % kế hoạch). */
  split?: { fundId: string; amount: number }[];
  /** Hiện mặc định (không phải khoản chi thường). */
  notable: boolean;
  /** Càng nhỏ càng quan trọng: tin xấu không bao giờ bị cắt trước. */
  priority: number;
  /** Dòng gộp: số lần lặp lại (ví âm nhiều ngày, một Quỹ thiếu nhiều lần) và ngày cuối. */
  count?: number;
  until?: string;
}

const PRIORITY: Partial<Record<SimEventKind, number>> = {
  shortfall: 0,
  low_balance: 1,
  sweep_leftover: 3,
  restock_reserve: 3,
  income: 4,
};

/** Gộp từng khoản tiền về với lần chia cùng ngày; đánh dấu sự kiện đáng chú ý
 *  (ví âm, Quỹ không đủ, trả hóa đơn, quét phần dư, để dành đồ dùng, tiền về). */
export function eventRows(
  sim: SimulationResult,
  funds: Fund[],
  allocations?: Record<string, number>,
): EventRow[] {
  const bills = new Set(funds.filter((f) => f.type === "bills").map((f) => f.id));
  const sorted = sim.events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || a.i - b.i);
  const used = new Set<number>();
  const order = funds.map((f) => f.id);
  const rows: EventRow[] = [];
  for (const { e, i } of sorted) {
    if (used.has(i)) continue;
    if (e.kind === "income") {
      // Two shapes: one ví-level split of the whole amount (split by the plan's %), or one split
      // event per Quỹ right after the income on the same day.
      let split: EventRow["split"];
      const whole = sorted.find(
        (x) =>
          !used.has(x.i) &&
          x.e.kind === "income_split" &&
          x.e.date === e.date &&
          x.e.fund_id === WALLET_ID &&
          x.e.amount === e.amount,
      );
      if (whole) {
        used.add(whole.i);
        split = Object.entries(allocations ?? {})
          .filter(([, share]) => share > 0)
          .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
          .map(([fundId, share]) => ({ fundId, amount: Math.round((e.amount * share) / 1000) * 1000 }));
      } else {
        const at = sorted.findIndex((x) => x.i === i);
        const parts: { fundId: string; amount: number }[] = [];
        for (const x of sorted.slice(at + 1)) {
          if (x.e.date !== e.date || x.e.kind === "income") break;
          if (x.e.kind !== "income_split" || used.has(x.i) || x.e.fund_id === WALLET_ID) continue;
          used.add(x.i);
          parts.push({ fundId: x.e.fund_id, amount: x.e.amount });
        }
        if (parts.length) split = parts;
      }
      rows.push({
        key: `${e.date}-${i}`,
        date: e.date,
        kind: e.kind,
        fundId: e.fund_id,
        amount: e.amount,
        note: e.note,
        split,
        notable: true,
        priority: PRIORITY.income!,
      });
      continue;
    }
    const billPaid = e.kind === "payment" && bills.has(e.fund_id);
    const p = billPaid ? 2 : PRIORITY[e.kind];
    rows.push({
      key: `${e.date}-${i}`,
      date: e.date,
      kind: e.kind,
      fundId: e.fund_id,
      amount: e.amount,
      note: e.note,
      notable: p !== undefined,
      priority: p ?? 9,
    });
  }
  // The month's main income (the largest) ranks with the bills: the split is the plan at work.
  const main = rows.reduce<EventRow | null>(
    (best, r) => (r.kind === "income" && (!best || r.amount > best.amount) ? r : best),
    null,
  );
  if (main) main.priority = 2;
  return rows;
}

/** Các dòng hiện mặc định: chỉ dòng đáng chú ý; cảnh báo lặp lại (ví âm nhiều ngày, cùng một Quỹ
 *  thiếu nhiều lần, quét phần dư nhiều lần) gộp thành một dòng ở lần đầu; `amount` là lần thiếu
 *  nhiều nhất (cảnh báo) hoặc tổng (quét phần dư). Tối đa `cap`
 *  dòng; khi phải cắt thì giữ tin xấu trước, rồi xếp lại theo ngày. */
export function notableRows(rows: EventRow[], cap = 8): EventRow[] {
  const merged: EventRow[] = [];
  const runs = new Map<string, EventRow>();
  for (const r of rows) {
    if (!r.notable) continue;
    if (r.kind === "shortfall" || r.kind === "low_balance" || r.kind === "sweep_leftover") {
      const k = `${r.kind}:${r.kind === "shortfall" ? "" : r.fundId}`;
      const run = runs.get(k);
      if (run) {
        run.count = (run.count ?? 1) + 1;
        run.until = r.date;
        // warnings keep the deepest gap; sweeps add up
        run.amount = r.kind === "sweep_leftover" ? run.amount + r.amount : Math.max(run.amount, r.amount);
        continue;
      }
      const first = { ...r };
      runs.set(k, first);
      merged.push(first);
      continue;
    }
    merged.push(r);
  }
  if (merged.length <= cap) return merged;
  const keep = new Set(
    merged
      .map((r, i) => ({ r, i }))
      .sort((a, b) => a.r.priority - b.r.priority || a.i - b.i)
      .slice(0, cap)
      .map((x) => x.r.key),
  );
  return merged.filter((r) => keep.has(r.key));
}

/** Nhóm sự kiện theo ngày, giữ thứ tự ngày tăng dần. */
export function groupByDate<T extends { date: string }>(events: T[]): { date: string; events: T[] }[] {
  const map = new Map<string, T[]>();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const list = map.get(e.date) ?? [];
    list.push(e);
    map.set(e.date, list);
  }
  return [...map.entries()].map(([date, evs]) => ({ date, events: evs }));
}

/** Đầu kỳ / thấp nhất / cuối kỳ của một series (bảng thay thế cho screen reader). */
export function seriesStats(values: number[]): { start: number; min: number; end: number } {
  if (values.length === 0) return { start: 0, min: 0, end: 0 };
  return { start: values[0], min: Math.min(...values), end: values[values.length - 1] };
}
