// WINDOWS DESKTOP (Electron): same functions as the other data sources.
// Data lives in a SQLite file owned by the main process. This file only talks to the preload bridge.
import type { Category, Transaction } from '../types';

function bridge() {
  if (!window.financeDesktop) throw new Error('Desktop database bridge is not available.');
  return window.financeDesktop;
}

async function unwrap<T>(job: Promise<{ ok: true; data: T } | { ok: false; error: string }>): Promise<T> {
  const res = await job;
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

export const fetchCategories = (): Promise<Category[]> => unwrap(bridge().fetchCategories());
export const fetchTransactions = (): Promise<Transaction[]> => unwrap(bridge().fetchTransactions());
export const createTransaction = (d: { amount: number; categoryId: number; date: string; description: string }): Promise<Transaction> =>
  unwrap(bridge().createTransaction(d));
export const deleteTransaction = (id: number): Promise<{ id: number }> => unwrap(bridge().deleteTransaction(id));
