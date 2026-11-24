import type { Persona, Transaction } from "./types";

const BASE = import.meta.env.VITE_API_BASE ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; llm_provider: string }>("/health"),
  personas: () => request<Persona[]>("/personas"),
  transactions: (userId: string) => request<Transaction[]>(`/users/${userId}/transactions`),
  // TODO: analysis, plan, simulate, chat, proposals — thêm khi backend có endpoint.
};
