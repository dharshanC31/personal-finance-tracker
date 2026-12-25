// HTML PREVIEW: same functions as httpApi.ts / localApi.ts, backed by browser localStorage.
import type { Category, Transaction } from '../types';
import { createBrowserRepository } from '../data/browserRepository';

const repo = createBrowserRepository();
const ready = repo.initialize();

export const fetchCategories = async (): Promise<Category[]> => { await ready; return repo.getCategories(); };
export const fetchTransactions = async (): Promise<Transaction[]> => { await ready; return repo.getTransactions(); };
export const createTransaction = async (d: { amount: number; categoryId: number; date: string; description: string }): Promise<Transaction> => { await ready; return repo.createTransaction(d); };
export const deleteTransaction = async (id: number): Promise<{ id: number }> => { await ready; return repo.deleteTransaction(id); };
