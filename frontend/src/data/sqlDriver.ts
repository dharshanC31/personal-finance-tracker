// Tiny interface so the data logic does not care where SQLite comes from:
// Android native plugin in the app, node:sqlite in tests.
export interface SqlDriver {
  /** Run one statement that returns no rows (CREATE, PRAGMA...). */
  exec(sql: string): Promise<void>;
  /** Run INSERT / UPDATE / DELETE. */
  run(sql: string, params?: unknown[]): Promise<{ lastId: number; changes: number }>;
  /** Run SELECT. */
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
}
