// Dữ liệu phụ cho /home, /funds, /funds/:id (spec home-funds): phân tích (độ phủ), Lời dặn,
// Nhật ký, giao dịch. Endpoint STUB trả 501 cho hồ sơ chưa có fixture → coi như rỗng.
import { api } from "./api";
import { apiStatus } from "./errors";
import type { ActionLog, Analysis, Proposal, Transaction } from "./types";

export interface HomeData {
  analysis: Analysis | null;
  proposals: Proposal[];
  actions: ActionLog[];
  transactions: Transaction[];
}

async function orEmpty<T>(p: Promise<T[]>): Promise<T[]> {
  try {
    return await p;
  } catch (e) {
    const s = apiStatus(e);
    if (s === 501 || s === 404) return [];
    throw e;
  }
}

async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null; // không có phân tích: thẻ Quỹ vẫn hiện, chỉ thiếu trạng thái màu
  }
}

export async function loadHomeData(
  user: string,
  parts: { proposals?: boolean; actions?: boolean } = { proposals: true, actions: true },
): Promise<HomeData> {
  const [analysis, proposals, actions, transactions] = await Promise.all([
    orNull(api.analysis(user)),
    parts.proposals ? orEmpty(api.proposals(user)) : Promise.resolve([]),
    parts.actions ? orEmpty(api.actionsLog(user)) : Promise.resolve([]),
    orEmpty(api.transactions(user)),
  ]);
  return { analysis, proposals, actions, transactions };
}
