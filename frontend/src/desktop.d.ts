import type { Category, Transaction } from './types';
import type { Envelope } from './data/desktopChannels';

declare global {
  interface Window {
    /** Exposed by desktop/src/preload.ts (Windows app only). */
    financeDesktop?: {
      fetchCategories(): Promise<Envelope<Category[]>>;
      fetchTransactions(): Promise<Envelope<Transaction[]>>;
      createTransaction(data: { amount: number; categoryId: number; date: string; description: string }): Promise<Envelope<Transaction>>;
      deleteTransaction(id: number): Promise<Envelope<{ id: number }>>;
    };
  }
}
export {};
