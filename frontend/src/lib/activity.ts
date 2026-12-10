// Dữ liệu của phiên demo mà backend chưa trả lại qua endpoint thật (spec home-funds):
// Lời dặn / Nhật ký sinh ra khi thử thanh toán hoặc chạy quy tắc buổi sáng, nhãn Quỹ đã đổi,
// quy tắc đã sửa, trạng thái Duyệt / Bỏ qua. `GET /proposals`, `/actions-log` còn STUB đọc fixture
// nên FE gộp hai nguồn, bỏ trùng theo `id`.
import type { ActionLog, Proposal, ProposalStatus, Rule } from "./types";
import type { KeyValueStorage } from "./session";
import type { IconName } from "../components/ui/icons";
import { getDemoSession } from "./session";

export interface Activity {
  actions: ActionLog[];
  proposals: Proposal[];
  /** tx_id -> fund_id do người dùng chọn ("Đổi Quỹ" / thẻ hỏi 1 chạm). */
  relabels: Record<string, string>;
  /** Vị trí quy tắc trong `state.rules` -> quy tắc đã sửa (cùng `type`). */
  ruleEdits: Record<string, Rule>;
  /** proposal id -> trạng thái người dùng đã chọn. */
  decided: Record<string, ProposalStatus>;
  /** id ActionLog đã hoàn tác thành công. */
  undone: string[];
  /** Ngày demo gần nhất đã chạy quy tắc buổi sáng. */
  tickedOn: string | null;
  /** fund_id -> cover theme id người dùng chọn qua nút "Đổi hình". */
  fundCovers?: Record<string, string>;
}

export function emptyActivity(): Activity {
  return {
    actions: [],
    proposals: [],
    relabels: {},
    ruleEdits: {},
    decided: {},
    undone: [],
    tickedOn: null,
    fundCovers: {},
  };
}

const KEY = (user: string, session: string) => `momchi:activity:${user}:${session}`;

function local(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadActivity(
  user: string,
  storage: KeyValueStorage | null = local(),
  session: string = getDemoSession(),
): Activity {
  try {
    const raw = storage?.getItem(KEY(user, session));
    if (!raw) return emptyActivity();
    return { ...emptyActivity(), ...(JSON.parse(raw) as Partial<Activity>) };
  } catch {
    return emptyActivity();
  }
}

export function saveActivity(
  user: string,
  act: Activity,
  storage: KeyValueStorage | null = local(),
  session: string = getDemoSession(),
): void {
  try {
    storage?.setItem(KEY(user, session), JSON.stringify(act));
  } catch {
    /* bỏ qua */
  }
}

/** "Đặt lại demo": xóa toàn bộ dữ liệu phiên của hồ sơ. */
export function clearActivity(
  user: string,
  storage: (KeyValueStorage & { removeItem?(k: string): void }) | null = local(),
  session: string = getDemoSession(),
): void {
  try {
    storage?.removeItem?.(KEY(user, session));
  } catch {
    /* bỏ qua */
  }
}

/** Thêm Nhật ký / Lời dặn mới (mới nhất trước, bỏ trùng theo id). */
export function addRecords(
  act: Activity,
  actions: (ActionLog | null | undefined)[],
  proposals: Proposal[],
): Activity {
  const newActions = actions.filter((a): a is ActionLog => !!a);
  const aIds = new Set(newActions.map((a) => a.id));
  const pIds = new Set(proposals.map((p) => p.id));
  return {
    ...act,
    actions: [...newActions, ...act.actions.filter((a) => !aIds.has(a.id))],
    proposals: [...proposals, ...act.proposals.filter((p) => !pIds.has(p.id))],
  };
}

// Emoji (kể cả biến thể, ZWJ, cờ) trong câu chữ backend gửi về: UI không hiện emoji (spec §2).
const EMOJI =
  /\s*(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D|\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu;

/** Bỏ emoji khỏi một câu hiển thị, gọn khoảng trắng thừa (VD dấu chấm dính sau tên Quỹ). */
export function stripEmoji(text: string): string {
  if (!text) return text;
  const out = text.replace(EMOJI, "").replace(/[ \t]{2,}/g, " ").replace(/\s+([.,!?:;)])/g, "$1");
  return out === text ? text : out.trim();
}

// Động từ mở đầu câu của việc quy tắc tự làm. Nhật ký cũ (lưu trước khi backend kể lại) còn câu mệnh
// lệnh "Cất 1k … sang Quỹ X" và lý do dạng câu hỏi "Cất 1k … sang Quỹ X? Ví vẫn giữ …".
const RULE_VERB = /^(Cất|Góp|Để dành|Nạp|Chia|Trả lại|Chuyển)\s/;

/** Việc ĐÃ làm đọc như lời kể: "Cất 1k tiền thừa …" -> "Đã cất 1k tiền thừa …." (idempotent). Chỉ
 *  Lời dặn còn chờ mới được kết thúc bằng dấu hỏi. */
export function executedSentence(text: string): string {
  const t = text.trim().replace(/[?.!]+$/, "").trim();
  if (!t || t.startsWith("Đã ") || !RULE_VERB.test(t)) return text;
  return `Đã ${t.charAt(0).toLowerCase()}${t.slice(1)}.`;
}

/** Lý do của việc đã làm: bỏ phần "…?" đầu câu do Lời dặn để lại ("Cất 1k …? Ví vẫn giữ …" -> "Ví vẫn giữ …"). */
function executedReason(reason: string): string {
  const m = /^([^?]*)\?\s+(.*)$/s.exec(reason);
  return m && RULE_VERB.test(m[1]) ? m[2] : reason;
}

function cleanAction(a: ActionLog): ActionLog {
  const description = executedSentence(stripEmoji(a.description));
  const reason = executedReason(stripEmoji(a.reason ?? ""));
  return description === a.description && reason === (a.reason ?? "")
    ? a
    : { ...a, description, reason };
}

function cleanProposal(p: Proposal): Proposal {
  const reason = stripEmoji(p.reason ?? "");
  const ifNot = stripEmoji(p.if_not ?? "");
  return reason === (p.reason ?? "") && ifNot === (p.if_not ?? "") ? p : { ...p, reason, if_not: ifNot };
}

/** Gộp Nhật ký của phiên với `GET /actions-log`, mới nhất trước, áp trạng thái đã hoàn tác. */
export function mergeActions(remote: ActionLog[], act: Activity): ActionLog[] {
  const seen = new Set<string>();
  const out: ActionLog[] = [];
  for (const a of [...act.actions, ...remote]) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const clean = cleanAction(a);
    out.push(act.undone.includes(a.id) ? { ...clean, undone: true } : clean);
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function restockKey(p: Proposal): string | null {
  if (p.kind !== "restock_reminder") return null;
  return `${String(p.payload.merchant ?? "")}|${String(p.payload.expected_date ?? "")}`;
}

/** Gộp Lời dặn của phiên (trước) với `GET /proposals`. Bỏ trùng theo id và theo (cửa hàng, ngày
 *  dự kiến) cho nhắc đồ dùng. `knownTxIds`: bỏ `routing_confirm` của backend (fixture) trỏ tới giao
 *  dịch không có thật; Lời dặn của phiên luôn giữ. */
export function mergeProposals(
  remote: Proposal[],
  act: Activity,
  knownTxIds?: Set<string>,
): Proposal[] {
  const ids = new Set<string>();
  const restock = new Set<string>();
  const out: Proposal[] = [];
  const local = new Set(act.proposals.map((p) => p.id));
  for (const p of [...act.proposals, ...remote]) {
    if (ids.has(p.id)) continue;
    const rk = restockKey(p);
    if (rk && restock.has(rk)) continue;
    if (
      !local.has(p.id) &&
      p.kind === "routing_confirm" &&
      knownTxIds &&
      !knownTxIds.has(String(p.payload.tx_id ?? ""))
    )
      continue;
    ids.add(p.id);
    if (rk) restock.add(rk);
    const status = act.decided[p.id];
    const clean = cleanProposal(p);
    out.push(status ? { ...clean, status } : clean);
  }
  return out;
}

export function pendingProposals(list: Proposal[], max = 3): Proposal[] {
  return list.filter((p) => p.status === "pending").slice(0, max);
}

/** "Bây giờ" của demo: ngày `today` + giờ hiện tại (giờ Việt Nam), như backend `_now`. */
export function demoNow(today: string, real: Date = new Date()): number {
  const vn = new Date(real.getTime() + 7 * 3_600_000);
  const hh = String(vn.getUTCHours()).padStart(2, "0");
  const mm = String(vn.getUTCMinutes()).padStart(2, "0");
  return Date.parse(`${today}T${hh}:${mm}:00+07:00`);
}

export function canUndo(a: ActionLog, now: number): boolean {
  return !a.undone && !!a.undo_until && Date.parse(a.undo_until) > now;
}

export type ActionGroup = "spending" | "saving" | "other";

const SAVING_ACTIONS = new Set([
  "sweep_leftover",
  "goal_contribution",
  "restock_reserve",
  "on_income_split",
  "bill_reserve",
  "repay_first",
  "repay_advance",
  "release_hold",
]);
const SPENDING_ACTIONS = new Set(["payment_routing", "wallet_float", "daily_allowance"]);

/** Bộ lọc Nhật ký vun vén (design.md §4): Chi tiêu / Tiết kiệm. */
export function actionGroup(a: ActionLog): ActionGroup {
  const key = a.rule_type ?? a.action;
  if (SPENDING_ACTIONS.has(key) || SPENDING_ACTIONS.has(a.action)) return "spending";
  if (SAVING_ACTIONS.has(key) || SAVING_ACTIONS.has(a.action)) return "saving";
  return "other";
}

/** Biểu tượng của một dòng Nhật ký theo loại việc; null = dùng dấu hiệu của Quỹ liên quan. */
export function actionGlyph(a: ActionLog): IconName | null {
  const key = a.rule_type ?? a.action;
  const kind = (k: string) => a.action === k || key === k;
  if (kind("income_split") || kind("on_income_split")) return "money-bag";
  if (kind("payment_routing")) return "bill";
  if (kind("sweep_leftover")) return "sweep";
  if (kind("rescue_advance") || kind("rescue")) return "siren";
  if (kind("repay_advance") || kind("repay_first") || kind("release_hold")) return "repay";
  if (kind("bill_reserve")) return "bill";
  if (kind("restock_reserve")) return "bag";
  if (kind("goal_contribution")) return "flag";
  if (kind("wallet_float") || kind("daily_allowance")) return "wallet";
  if (kind("create_fund")) return "funds";
  return null;
}

/** Quy tắc hiển thị: áp bản sửa của người dùng (chỉ khi cùng loại, tránh lệch khi state đổi). */
export function effectiveRules(rules: Rule[], act: Activity): Rule[] {
  return rules.map((r, i) => {
    const e = act.ruleEdits[String(i)];
    return e && e.type === r.type ? e : r;
  });
}

/** Lời dặn của một kết quả thanh toán đã hiện ngay trong thẻ kết quả (chỉ thẻ hỏi Quỹ 1 chạm).
 *  Lời dặn `transfer` (thanh toán chờ duyệt / thất bại) KHÔNG nằm ở đây: nó phải hiện trong danh
 *  sách Lời dặn. */
export function inlineProposalIds(proposals: Proposal[]): Set<string> {
  return new Set(proposals.filter((p) => p.kind === "routing_confirm").map((p) => p.id));
}
