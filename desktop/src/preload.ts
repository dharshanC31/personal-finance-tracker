// Runs in an isolated, sandboxed context. Exposes exactly four functions, no Node.js, no generic ipc.
import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS } from '../../frontend/src/data/desktopChannels';

contextBridge.exposeInMainWorld('financeDesktop', {
  fetchCategories: () => ipcRenderer.invoke(CHANNELS.categories),
  fetchTransactions: () => ipcRenderer.invoke(CHANNELS.transactionsList),
  createTransaction: (data: unknown) => ipcRenderer.invoke(CHANNELS.transactionsCreate, data),
  deleteTransaction: (id: unknown) => ipcRenderer.invoke(CHANNELS.transactionsDelete, id),
});
