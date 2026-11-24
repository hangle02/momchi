// Mirror của backend/app/models.py — sửa model bên backend thì cập nhật ở đây.
// Tiền luôn là số nguyên VND.

export type Direction = "in" | "out";

export interface Transaction {
  id: string;
  date: string; // ISO yyyy-mm-dd
  amount: number;
  direction: Direction;
  merchant: string;
  raw_desc: string;
  category: string | null;
  is_recurring: boolean;
}

export type FundType = "spending" | "bills" | "goal" | "saving" | "buffer";

export interface Fund {
  id: string;
  name: string;
  emoji: string;
  type: FundType;
  balance: number;
  target?: number | null;
  deadline?: string | null;
  interest_on: boolean;
}

export interface Persona {
  id: string;
  name: string;
  bio: string;
}

export type ProposalStatus = "pending" | "approved" | "rejected";

export interface Proposal {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  reason: string;
  status: ProposalStatus;
}
