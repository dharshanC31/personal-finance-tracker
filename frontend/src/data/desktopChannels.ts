// The ONLY messages the desktop renderer may send to the main process.
// Shared by main.ts, preload.ts and desktopApi.ts so they cannot drift apart.
export const CHANNELS = {
  categories: 'finance:categories:list',
  transactionsList: 'finance:transactions:list',
  transactionsCreate: 'finance:transactions:create',
  transactionsDelete: 'finance:transactions:delete',
} as const;

export type Envelope<T> = { ok: true; data: T } | { ok: false; status: number; error: string };
