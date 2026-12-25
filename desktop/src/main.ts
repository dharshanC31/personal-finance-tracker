import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRepository, ApiError } from '../../frontend/src/data/repository';
import type { Repository } from '../../frontend/src/data/repository';
import type { SqlDriver } from '../../frontend/src/data/sqlDriver';
import { CHANNELS } from '../../frontend/src/data/desktopChannels';
import type { Envelope } from '../../frontend/src/data/desktopChannels';

app.setName('Finance Tracker');

const RENDERER_DIR = path.join(__dirname, 'renderer');
const RENDERER_URL = pathToFileURL(path.join(RENDERER_DIR, 'index.html')).href;

let mainWindow: BrowserWindow | null = null;
let db: DatabaseSync | null = null;
let repo: Repository | null = null;

// ---------- SQLite (real file in the per-user data folder, never a temp folder) ----------
// Windows: %APPDATA%\Finance Tracker\finance-tracker.db  (survives restarts, updates and re-installs)
function openDatabase(): Repository {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(path.join(dir, 'finance-tracker.db'));
  const conn = db;
  const driver: SqlDriver = {
    async exec(sql) { conn.exec(sql); },
    async run(sql, params = []) {
      const r = conn.prepare(sql).run(...(params as any[]));
      return { lastId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return conn.prepare(sql).all(...(params as any[])) as T[];
    },
  };
  return createRepository(driver);
}

// ---------- IPC: four fixed channels, nothing else ----------
function trusted(e: IpcMainInvokeEvent): boolean {
  // Only our own bundled page may talk to the database.
  return (e.senderFrame?.url ?? '').startsWith(RENDERER_URL);
}

async function answer<T>(e: IpcMainInvokeEvent, job: (r: Repository) => Promise<T>): Promise<Envelope<T>> {
  if (!trusted(e) || !repo) return { ok: false, status: 403, error: 'Not allowed.' };
  try {
    return { ok: true, data: await job(repo) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, status: err.status, error: err.message };
    console.error(err);
    return { ok: false, status: 500, error: 'Internal Server Error' };
  }
}

function registerIpc() {
  ipcMain.handle(CHANNELS.categories, (e) => answer(e, (r) => r.getCategories()));
  ipcMain.handle(CHANNELS.transactionsList, (e) => answer(e, (r) => r.getTransactions()));
  ipcMain.handle(CHANNELS.transactionsCreate, (e, p: any) =>
    // Copy only the four known fields so nothing unexpected reaches the database layer.
    answer(e, (r) => r.createTransaction({ amount: p?.amount, categoryId: p?.categoryId, date: p?.date, description: p?.description })));
  ipcMain.handle(CHANNELS.transactionsDelete, (e, id: unknown) =>
    answer(e, (r) => {
      if (typeof id !== 'number' || !Number.isInteger(id)) throw new ApiError(400, 'Valid id required.');
      return r.deleteTransaction(id);
    }));
}

// ---------- Window ----------
function createWindow() {
  mainWindow = new BrowserWindow({
    title: 'Finance Tracker',
    width: 1000,
    height: 820,
    minWidth: 360,
    minHeight: 560,
    show: false,
    backgroundColor: '#f8fafc',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // No pop-up windows, no navigating away from the bundled page, no remote content.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith(RENDERER_URL)) ev.preventDefault(); });
  mainWindow.loadURL(RENDERER_URL);
}

// ---------- App lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit(); // a second copy would open the same database file
} else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    try {
      repo = openDatabase();
      return repo.initialize().then(() => { registerIpc(); createWindow(); });
    } catch (err) {
      dialog.showErrorBox('Finance Tracker', `The database could not be opened.\n\n${err instanceof Error ? err.message : err}`);
      app.quit();
    }
  });

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { try { db?.close(); } catch { /* already closed */ } });
}
