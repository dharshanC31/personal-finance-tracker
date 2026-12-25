// ANDROID version: same functions as httpApi.ts, but they read and write the on-device SQLite database.
import type { Category, Transaction } from '../types';
import { openCapacitorDriver } from '../data/capacitorDriver';
import { createRepository } from '../data/repository';
import type { Repository } from '../data/repository';

let repoPromise: Promise<Repository> | null = null;

// Opens the database once, creates missing tables, then reuses it.
function getRepo(): Promise<Repository> {
  if (!repoPromise) {
    repoPromise = (async () => {
      const repo = createRepository(await openCapacitorDriver());
      await repo.initialize();
      return repo;
    })();
    // If startup failed, allow a retry on the next call instead of caching the failure.
    repoPromise.catch(() => { repoPromise = null; });
  }
  return repoPromise;
}

export async function fetchCategories(): Promise<Category[]> {
  return (await getRepo()).getCategories();
}

export async function fetchTransactions(): Promise<Transaction[]> {
  return (await getRepo()).getTransactions();
}

export async function createTransaction(data: {
  amount: number;
  categoryId: number;
  date: string;
  description: string;
}): Promise<Transaction> {
  return (await getRepo()).createTransaction(data);
}

export async function deleteTransaction(id: number): Promise<{ id: number }> {
  return (await getRepo()).deleteTransaction(id);
}
