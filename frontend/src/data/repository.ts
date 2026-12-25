import type { Category, Transaction } from '../types';
import { DEFAULT_CATEGORIES, SCHEMA_STATEMENTS } from './schema';
import type { SqlDriver } from './sqlDriver';

/** Error with the same HTTP-like status and message the Express backend returned. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const TX_SELECT = `SELECT t.id, t.amount, t.description, t.date,
  t.category_id AS categoryId, c.name AS categoryName, c.type AS categoryType,
  t.created_at AS createdAt
  FROM transactions t JOIN categories c ON t.category_id = c.id`;

export interface TransactionFilters {
  startDate?: string;
  endDate?: string;
  categoryId?: number;
}

export function createRepository(db: SqlDriver) {
  async function getCategoryById(id: number): Promise<Category | undefined> {
    const rows = await db.all<Category>('SELECT id, name, type FROM categories WHERE id = ?', [id]);
    return rows[0];
  }

  async function getTransactionById(id: number): Promise<Transaction | undefined> {
    const rows = await db.all<Transaction>(`${TX_SELECT} WHERE t.id = ?`, [id]);
    return rows[0];
  }

  return {
    /** Safe to call on every launch: creates what is missing, never deletes or resets data. */
    async initialize(): Promise<void> {
      await db.exec('PRAGMA foreign_keys = ON');
      for (const sql of SCHEMA_STATEMENTS) await db.exec(sql);
      for (const c of DEFAULT_CATEGORIES) {
        await db.run('INSERT OR IGNORE INTO categories (name, type) VALUES (?, ?)', [c.name, c.type]);
      }
    },

    // GET /api/categories
    getCategories(): Promise<Category[]> {
      return db.all<Category>('SELECT id, name, type FROM categories ORDER BY name ASC');
    },

    // POST /api/categories
    async createCategory(input: { name?: unknown; type?: unknown }): Promise<Category> {
      const { name, type } = input;
      if (!name || typeof name !== 'string' || !name.trim()) throw new ApiError(400, 'Name required.');
      if (type !== 'income' && type !== 'expense') throw new ApiError(400, 'Type invalid.');
      const clean = name.trim();
      const existing = await db.all('SELECT id FROM categories WHERE name = ?', [clean]);
      if (existing.length) throw new ApiError(409, 'Category already exists.');
      try {
        const res = await db.run('INSERT INTO categories (name, type) VALUES (?, ?)', [clean, type]);
        return (await getCategoryById(res.lastId))!;
      } catch (e) {
        if (e instanceof Error && e.message.includes('UNIQUE')) throw new ApiError(409, 'Category already exists.');
        throw e;
      }
    },

    // GET /api/transactions  (optional filters)
    getTransactions(filters: TransactionFilters = {}): Promise<Transaction[]> {
      let query = `${TX_SELECT} WHERE 1=1`;
      const params: unknown[] = [];
      if (filters.startDate) { query += ' AND t.date >= ?'; params.push(filters.startDate); }
      if (filters.endDate) { query += ' AND t.date <= ?'; params.push(filters.endDate); }
      if (filters.categoryId) { query += ' AND t.category_id = ?'; params.push(filters.categoryId); }
      query += ' ORDER BY t.date DESC, t.id DESC';
      return db.all<Transaction>(query, params);
    },

    // POST /api/transactions
    async createTransaction(input: {
      amount?: unknown; description?: unknown; date?: unknown; categoryId?: unknown;
    }): Promise<Transaction> {
      const { amount, description, date, categoryId } = input;
      if (typeof amount !== 'number' || !(amount > 0)) throw new ApiError(400, 'Amount must be > 0.');
      if (!date || typeof date !== 'string' || isNaN(Date.parse(date))) throw new ApiError(400, 'Valid date required.');
      if (!categoryId || !(await getCategoryById(Number(categoryId)))) throw new ApiError(400, 'Valid categoryId required.');
      const desc = typeof description === 'string' ? description.trim() : '';
      const res = await db.run(
        'INSERT INTO transactions (amount, description, date, category_id) VALUES (?, ?, ?, ?)',
        [amount, desc, date, Number(categoryId)],
      );
      return (await getTransactionById(res.lastId))!;
    },

    // DELETE /api/transactions/:id
    async deleteTransaction(id: number): Promise<{ id: number }> {
      const res = await db.run('DELETE FROM transactions WHERE id = ?', [id]);
      if (res.changes < 1) throw new ApiError(404, 'Transaction not found.');
      return { id };
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
