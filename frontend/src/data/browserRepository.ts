// PREVIEW data layer: same rules, messages and ordering as repository.ts, saved in localStorage.
// Used only when VITE_DATA_SOURCE=browser (HTML preview). Android keeps using SQLite.
import type { Category, Transaction } from '../types';
import { DEFAULT_CATEGORIES } from './schema';
import { ApiError } from './repository';
import type { Repository, TransactionFilters } from './repository';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface StoredTx { id: number; amount: number; description: string; date: string; categoryId: number; createdAt: string }
interface State { categories: Category[]; transactions: StoredTx[]; nextCategoryId: number; nextTransactionId: number }

const KEY = 'finance-tracker-preview-v1';

function pickStore(): KeyValueStore {
  try {
    const s = window.localStorage;
    s.setItem('__probe', '1'); s.removeItem('__probe');
    return s;
  } catch {
    // Storage blocked: keep working in memory (data is lost on reload).
    const mem = new Map<string, string>();
    return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
  }
}

export function createBrowserRepository(store: KeyValueStore = pickStore()): Repository {
  const seed = (): State => ({
    categories: DEFAULT_CATEGORIES.map((c, i) => ({ id: i + 1, ...c })),
    transactions: [],
    nextCategoryId: DEFAULT_CATEGORIES.length + 1,
    nextTransactionId: 1,
  });
  const load = (): State => {
    try {
      const raw = store.getItem(KEY);
      if (raw) return JSON.parse(raw) as State;
    } catch { /* corrupt or missing: start fresh below */ }
    return seed();
  };
  const save = (s: State) => store.setItem(KEY, JSON.stringify(s));
  const byName = (a: Category, b: Category) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const join = (s: State, t: StoredTx): Transaction => {
    const c = s.categories.find((x) => x.id === t.categoryId)!;
    return { id: t.id, amount: t.amount, description: t.description, date: t.date,
      categoryId: t.categoryId, categoryName: c.name, categoryType: c.type, createdAt: t.createdAt };
  };
  const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

  return {
    async initialize() { if (!store.getItem(KEY)) save(seed()); },

    async getCategories() { return [...load().categories].sort(byName); },

    async createCategory({ name, type }) {
      if (!name || typeof name !== 'string' || !name.trim()) throw new ApiError(400, 'Name required.');
      if (type !== 'income' && type !== 'expense') throw new ApiError(400, 'Type invalid.');
      const s = load(); const clean = name.trim();
      if (s.categories.some((c) => c.name === clean)) throw new ApiError(409, 'Category already exists.');
      const cat: Category = { id: s.nextCategoryId++, name: clean, type };
      s.categories.push(cat); save(s);
      return cat;
    },

    async getTransactions(f: TransactionFilters = {}) {
      const s = load();
      return s.transactions
        .filter((t) => (!f.startDate || t.date >= f.startDate) && (!f.endDate || t.date <= f.endDate) &&
          (!f.categoryId || t.categoryId === f.categoryId))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
        .map((t) => join(s, t));
    },

    async createTransaction({ amount, description, date, categoryId }) {
      const s = load();
      if (typeof amount !== 'number' || !(amount > 0)) throw new ApiError(400, 'Amount must be > 0.');
      if (!date || typeof date !== 'string' || isNaN(Date.parse(date))) throw new ApiError(400, 'Valid date required.');
      if (!categoryId || !s.categories.some((c) => c.id === Number(categoryId))) throw new ApiError(400, 'Valid categoryId required.');
      const t: StoredTx = { id: s.nextTransactionId++, amount, date, categoryId: Number(categoryId),
        description: typeof description === 'string' ? description.trim() : '', createdAt: now() };
      s.transactions.push(t); save(s);
      return join(s, t);
    },

    async deleteTransaction(id: number) {
      const s = load(); const before = s.transactions.length;
      s.transactions = s.transactions.filter((t) => t.id !== id);
      if (s.transactions.length === before) throw new ApiError(404, 'Transaction not found.');
      save(s);
      return { id };
    },
  };
}
