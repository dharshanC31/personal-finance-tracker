// Launches the REAL Electron app (main + preload + bundled page + SQLite file) and drives it like a user.
// Run: npm run test:e2e   (on Linux CI it runs under xvfb-run)
import { _electron as electron } from 'playwright-core';
import { mkdtempSync, existsSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const userData = mkdtempSync(join(tmpdir(), 'ft-userdata-'));
const results = [];
const ok = (name) => { results.push(name); console.log('  ok   ', name); };

async function launch() {
  // APP_EXE = path to a packaged Finance Tracker.exe (Windows CI). APP_PATH = a packaged app.asar. Default = this folder.
  const common = [`--user-data-dir=${userData}`, '--no-sandbox', '--disable-gpu'];
  const app = process.env.APP_EXE
    ? await electron.launch({ executablePath: process.env.APP_EXE, args: common })
    : await electron.launch({ args: [process.env.APP_PATH || '.', ...common], cwd: process.cwd() });
  const page = await app.firstWindow();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  return { app, page, problems, requests };
}
const overflow = (page) => page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');

try {
  // ---------- first launch ----------
  let { app, page, problems, requests } = await launch();
  await page.waitForSelector('text=No transactions yet', { timeout: 20000 });
  ok('app launches, dashboard loads, empty state shown');
  assert.equal(await page.title(), 'Finance Tracker'); ok('window title is "Finance Tracker"');
  assert.equal(await page.locator('select option').count() - 1, 8); ok('8 default categories loaded from SQLite');

  const add = async (amount, cat, desc, date) => {
    await page.fill('input[type=number]', amount);
    await page.selectOption('select', { label: cat });
    await page.fill('input[type=text]', desc);
    await page.fill('input[type=date]', date);
    await page.click('text=Add Transaction');
    await page.waitForSelector(`td:has-text("${desc}")`);
  };
  await add('1200', 'Salary', 'pay', '2026-11-01');
  await add('40.10', 'Groceries', 'milk', '2026-11-05');
  await add('9.99', 'Dining Out', 'coffee', '2026-11-05');
  const hdr = (await page.locator('header').innerText()).replace(/\s+/g, ' ');
  assert.ok(hdr.includes('$1200.00') && hdr.includes('$50.09') && hdr.includes('$1149.91'), hdr);
  ok('income, expenses and net balance calculate correctly ($1200.00 / $50.09 / $1149.91)');
  const order = await page.locator('tbody tr td:nth-child(3)').allInnerTexts();
  assert.deepEqual(order, ['coffee', 'milk', 'pay']); ok('history sorted by date then newest first');

  // validation message from the shared data layer comes through the IPC bridge
  const direct = await page.evaluate(() => window.financeDesktop.createTransaction({ amount: 0, categoryId: 4, date: '2026-11-05', description: '' }));
  assert.deepEqual(direct, { ok: false, status: 400, error: 'Amount must be > 0.' }); ok('existing validation messages preserved ("Amount must be > 0.")');

  // delete
  page.on('dialog', (d) => d.accept());
  await page.click('tr:has-text("coffee") >> text=Delete');
  await page.waitForFunction(() => !document.body.innerText.includes('coffee'));
  assert.ok((await page.locator('header').innerText()).includes('$40.10')); ok('delete works and totals update');

  // security
  const sec = await page.evaluate(() => ({ req: typeof require, proc: typeof process, bridge: Object.keys(window.financeDesktop).sort() }));
  assert.deepEqual(sec, { req: 'undefined', proc: 'undefined', bridge: ['createTransaction', 'deleteTransaction', 'fetchCategories', 'fetchTransactions'] });
  ok('renderer has no Node.js (require/process undefined), bridge has exactly 4 functions');
  const wp = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(); return { c: w.contextIsolation, n: w.nodeIntegration, s: w.sandbox }; });
  assert.deepEqual(wp, { c: true, n: false, s: true }); ok('contextIsolation true, nodeIntegration false, sandbox true');
  const popup = await page.evaluate(() => window.open('https://example.com') === null);
  assert.ok(popup); ok('pop-up / remote windows are blocked');

  // window behaviour
  const flags = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return { min: w.isMinimizable(), max: w.isMaximizable(), close: w.isClosable(), resize: w.isResizable(), menu: w.isMenuBarVisible() }; });
  assert.deepEqual(flags, { min: true, max: true, close: true, resize: true, menu: false }); ok('minimize / maximize / close / resize enabled, no menu bar or address bar');

  // responsive: no sideways scroll
  for (const [w, h] of [[360, 640], [420, 800], [820, 1000], [1280, 900]]) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => { const win = BrowserWindow.getAllWindows()[0]; win.setMinimumSize(300, 400); win.setContentSize(w, h); }, [w, h]);
    await page.waitForTimeout(250);
    assert.equal(await overflow(page), 0, `overflow at ${w}`);
  }
  ok('no horizontal page scrolling at 360, 420, 820 and 1280 px');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1000, 820));
  await page.waitForTimeout(200);
  await page.screenshot({ path: process.env.SHOT || '/tmp/desktop-shot.png' });

  // offline + clean console
  assert.ok(requests.every((u) => u.startsWith('file://')), 'non-file requests: ' + requests.filter((u) => !u.startsWith('file://')));
  ok(`works offline: all ${requests.length} page requests are local files, nothing from the network`);
  assert.deepEqual(problems, []); ok('no console errors, no blank screen');

  // database file is in the user-data folder
  const dbFile = join(userData, 'finance-tracker.db');
  assert.ok(existsSync(dbFile) && statSync(dbFile).size > 0); ok('database file is in userData (not a temp path): finance-tracker.db');

  // ---------- close + relaunch ----------
  const closed = new Promise((res) => app.process().once('exit', res));
  await page.evaluate(() => window.close());
  await Promise.race([closed, new Promise((_, rej) => setTimeout(() => rej(new Error('app did not quit')), 8000))]);
  ok('closing the window quits the app cleanly');

  ({ app, page, problems } = await launch());
  await page.waitForSelector('td:has-text("milk")', { timeout: 20000 });
  assert.equal(await page.locator('tbody tr').count(), 2);
  assert.equal(await page.locator('td:has-text("coffee")').count(), 0);
  assert.ok((await page.locator('header').innerText()).includes('$1149.91') === false); // coffee deleted -> net 1159.90
  assert.ok((await page.locator('header').innerText()).includes('$1159.90'));
  assert.equal(await page.locator('select option').count() - 1, 8);
  ok('after restart: same 2 transactions, same totals, still 8 categories (no duplicates)');
  assert.deepEqual(problems, []);
  await app.close();

  console.log(`\nAll ${results.length} desktop checks passed.`);
} catch (e) {
  console.error('\nFAILED:', e.message);
  process.exitCode = 1;
} finally {
  rmSync(userData, { recursive: true, force: true });
}
