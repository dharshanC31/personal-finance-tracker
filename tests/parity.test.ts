// Proves the on-device data layer behaves like the Express backend.
// 1) Same scenario is sent to the real Express server and to the local repository (SQLite via node:sqlite).
// 2) Answers (status, error text, data) must be identical.
// 3) A "phone restart" check: reopen the same database file and confirm nothing is lost or duplicated.
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createRepository, ApiError } from '../frontend/src/data/repository';
import { createBrowserRepository } from '../frontend/src/data/browserRepository';
import type { SqlDriver } from '../frontend/src/data/sqlDriver';

function nodeDriver(file: string): SqlDriver & { close(): void } {
  const db = new DatabaseSync(file);
  return {
    async exec(sql) { db.exec(sql); },
    async run(sql, params = []) {
      const r = db.prepare(sql).run(...(params as any[]));
      return { lastId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...(params as any[])) as T[];
    },
    close() { db.close(); },
  };
}

type Step = { name: string; method: 'GET' | 'POST' | 'DELETE'; path: string; body?: any };
const steps: Step[] = [
  { name: 'list categories', method: 'GET', path: '/categories' },
  { name: 'create category ok', method: 'POST', path: '/categories', body: { name: '  Pets ', type: 'expense' } },
  { name: 'create category duplicate', method: 'POST', path: '/categories', body: { name: 'Pets', type: 'expense' } },
  { name: 'create category empty name', method: 'POST', path: '/categories', body: { name: '   ', type: 'expense' } },
  { name: 'create category bad type', method: 'POST', path: '/categories', body: { name: 'X', type: 'other' } },
  { name: 'tx valid', method: 'POST', path: '/transactions', body: { amount: 40.1, categoryId: 4, date: '2026-10-07', description: '  milk ' } },
  { name: 'tx valid no description', method: 'POST', path: '/transactions', body: { amount: 1200, categoryId: 1, date: '2026-10-01' } },
  { name: 'tx older date', method: 'POST', path: '/transactions', body: { amount: 15, categoryId: 6, date: '2026-09-15', description: 'lunch' } },
  { name: 'tx same day second', method: 'POST', path: '/transactions', body: { amount: 9.99, categoryId: 4, date: '2026-10-07', description: 'bread' } },
  { name: 'tx amount zero', method: 'POST', path: '/transactions', body: { amount: 0, categoryId: 4, date: '2026-10-07' } },
  { name: 'tx amount negative', method: 'POST', path: '/transactions', body: { amount: -5, categoryId: 4, date: '2026-10-07' } },
  { name: 'tx amount string', method: 'POST', path: '/transactions', body: { amount: '50', categoryId: 4, date: '2026-10-07' } },
  { name: 'tx amount missing', method: 'POST', path: '/transactions', body: { categoryId: 4, date: '2026-10-07' } },
  { name: 'tx date missing', method: 'POST', path: '/transactions', body: { amount: 5, categoryId: 4 } },
  { name: 'tx date invalid', method: 'POST', path: '/transactions', body: { amount: 5, categoryId: 4, date: 'not-a-date' } },
  { name: 'tx category unknown', method: 'POST', path: '/transactions', body: { amount: 5, categoryId: 999, date: '2026-10-07' } },
  { name: 'tx category missing', method: 'POST', path: '/transactions', body: { amount: 5, date: '2026-10-07' } },
  { name: 'list all (order by date desc, id desc)', method: 'GET', path: '/transactions' },
  { name: 'filter startDate', method: 'GET', path: '/transactions?startDate=2026-10-01' },
  { name: 'filter endDate', method: 'GET', path: '/transactions?endDate=2026-09-30' },
  { name: 'filter category', method: 'GET', path: '/transactions?categoryId=4' },
  { name: 'filter combined', method: 'GET', path: '/transactions?startDate=2026-10-01&endDate=2026-10-31&categoryId=4' },
  { name: 'filter no match', method: 'GET', path: '/transactions?categoryId=8' },
  { name: 'delete ok', method: 'DELETE', path: '/transactions/1' },
  { name: 'delete again (404)', method: 'DELETE', path: '/transactions/1' },
  { name: 'delete unknown (404)', method: 'DELETE', path: '/transactions/999' },
  { name: 'list after delete', method: 'GET', path: '/transactions' },
];

const norm = (v: any): any => JSON.parse(JSON.stringify(v, (k, x) => (k === 'createdAt' ? '<ts>' : x)));

async function runLocal(repo: ReturnType<typeof createRepository>, s: Step) {
  try {
    const url = new URL('http://x' + s.path);
    const p = url.pathname;
    if (s.method === 'GET' && p === '/categories') return { status: 200, success: true, data: await repo.getCategories() };
    if (s.method === 'POST' && p === '/categories') return { status: 201, success: true, data: await repo.createCategory(s.body) };
    if (s.method === 'GET' && p === '/transactions') {
      const q = url.searchParams;
      return { status: 200, success: true, data: await repo.getTransactions({
        startDate: q.get('startDate') || undefined,
        endDate: q.get('endDate') || undefined,
        categoryId: q.get('categoryId') ? Number(q.get('categoryId')) : undefined,
      }) };
    }
    if (s.method === 'POST' && p === '/transactions') return { status: 201, success: true, data: await repo.createTransaction(s.body) };
    if (s.method === 'DELETE') return { status: 200, success: true, data: await repo.deleteTransaction(Number(p.split('/')[2])) };
    throw new Error('unmapped step ' + s.name);
  } catch (e) {
    if (e instanceof ApiError) return { status: e.status, success: false, error: e.message };
    throw e;
  }
}

async function runExpress(base: string, s: Step) {
  const res = await fetch(base + s.path, {
    method: s.method,
    headers: { 'Content-Type': 'application/json' },
    body: s.body ? JSON.stringify(s.body) : undefined,
  });
  const j: any = await res.json();
  return { status: res.status, ...j };
}

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'fin-'));
  const port = 3999;
  const server = spawn('node', ['src/server.js'], {
    cwd: 'backend',
    env: { ...process.env, PORT: String(port), DATABASE_PATH: join(dir, 'express.db') },
    stdio: 'ignore',
  });
  try {
    // wait for Express
    for (let i = 0; i < 50; i++) {
      try { await fetch(`http://localhost:${port}/api/health`); break; } catch { await new Promise(r => setTimeout(r, 200)); }
    }
    const base = `http://localhost:${port}/api`;

    const localFile = join(dir, 'local.db');
    const driver = nodeDriver(localFile);
    const repo = createRepository(driver);
    await repo.initialize();

    // Browser (localStorage) store used by the HTML preview
    const mem = new Map<string, string>();
    const memStore = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const browserRepo = createBrowserRepository(memStore);
    await browserRepo.initialize();

    let failed = 0;
    for (const s of steps) {
      const a = norm(await runExpress(base, s));
      const b = norm(await runLocal(repo, s));
      const c = norm(await runLocal(browserRepo, s));
      try {
        assert.deepEqual(b, a);
        assert.deepEqual(c, a);
        console.log(`  ok    ${s.name}`);
      } catch {
        failed++;
        console.log(`  FAIL  ${s.name}\n    express: ${JSON.stringify(a)}\n    sqlite:  ${JSON.stringify(b)}\n    browser: ${JSON.stringify(c)}`);
      }
    }

    // browser store "reload": new repository on the same storage must see the same data
    const browserBefore = await browserRepo.getTransactions();
    const browserAfter = createBrowserRepository(memStore);
    await browserAfter.initialize();
    try {
      assert.deepEqual(await browserAfter.getTransactions(), browserBefore);
      assert.equal((await browserAfter.getCategories()).length, 9);
      console.log('  ok    browser store survives reload (same data, no duplicate categories)');
    } catch { failed++; console.log('  FAIL  browser store changed after reload'); }

    // ---- phone restart: close, reopen same file, run initialize again ----
    const before = await repo.getTransactions();
    const catsBefore = await repo.getCategories();
    driver.close();
    const driver2 = nodeDriver(localFile);
    const repo2 = createRepository(driver2);
    await repo2.initialize(); // runs on every app start
    await repo2.initialize(); // and again, must stay harmless
    try {
      assert.deepEqual(await repo2.getTransactions(), before);
      assert.deepEqual(await repo2.getCategories(), catsBefore);
      console.log(`  ok    data survives restart (${before.length} transactions, ${catsBefore.length} categories, no duplicates)`);
    } catch {
      failed++;
      console.log('  FAIL  data changed after restart');
    }
    // new record after restart still works and gets a fresh id
    const created = await repo2.createTransaction({ amount: 3, categoryId: 4, date: '2026-10-08', description: 'after restart' });
    assert.ok(created.id > Math.max(...before.map(t => t.id)));
    console.log('  ok    can write after restart');
    driver2.close();

    console.log(failed ? `\n${failed} FAILED` : `\nAll ${steps.length} parity checks + restart checks passed.`);
    process.exitCode = failed ? 1 : 0;
  } finally {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}
main();
