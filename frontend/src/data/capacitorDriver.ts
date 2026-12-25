import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { SqlDriver } from './sqlDriver';

// The database file lives in the app's private storage on Android
// (/data/data/<package id>/databases/). Other apps cannot read it.
const DB_NAME = 'finance_tracker';
const DB_VERSION = 1;

/**
 * Opens (or creates) the persistent SQLite database.
 * On Android: native SQLite through the Capacitor plugin.
 * In a browser: the plugin's sql.js web implementation, stored in IndexedDB (dev and testing only).
 */
export async function openCapacitorDriver(): Promise<SqlDriver> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const isWeb = Capacitor.getPlatform() === 'web';
  // Browser support is for development only. The Android build (--mode android) strips this code.
  const webSupport = import.meta.env.MODE !== 'android';

  if (isWeb && webSupport) {
    const { defineCustomElements } = await import('jeep-sqlite/loader');
    defineCustomElements(window);
    if (!document.querySelector('jeep-sqlite')) {
      document.body.appendChild(document.createElement('jeep-sqlite'));
    }
    await customElements.whenDefined('jeep-sqlite');
    await sqlite.initWebStore();
  }

  // Reuse an existing connection (happens after a hot reload or an activity restart).
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  let conn: SQLiteDBConnection;
  if (consistent && exists) {
    conn = await sqlite.retrieveConnection(DB_NAME, false);
  } else {
    conn = await sqlite.createConnection(DB_NAME, false, 'no-encryption', DB_VERSION, false);
  }
  await conn.open();

  // One call at a time: keeps writes ordered and avoids "database is locked" surprises.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  };
  const persistWeb = async () => {
    if (isWeb && webSupport) await sqlite.saveToStore(DB_NAME);
  };

  return {
    exec: (sql) =>
      serial(async () => {
        // PRAGMA cannot run inside a transaction, everything else is fine either way.
        await conn.execute(sql, !/^\s*PRAGMA/i.test(sql));
        await persistWeb();
      }),
    run: (sql, params = []) =>
      serial(async () => {
        const res = await conn.run(sql, params as any[], true);
        await persistWeb();
        return { lastId: res.changes?.lastId ?? 0, changes: res.changes?.changes ?? 0 };
      }),
    all: <T,>(sql: string, params: unknown[] = []) =>
      serial(async () => {
        const res = await conn.query(sql, params as any[]);
        return (res.values ?? []) as T[];
      }),
  };
}
