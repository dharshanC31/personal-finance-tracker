// The UI imports only from this file.
// VITE_DATA_SOURCE=local    -> on-device SQLite (Android APK, see .env.android)
// VITE_DATA_SOURCE=desktop  -> SQLite file via Electron main process (Windows app, see .env.desktop)
// VITE_DATA_SOURCE=browser  -> localStorage (HTML preview, see .env.preview)
// anything else             -> Express backend over HTTP (web version)
// Vite replaces the env value at build time, so unused data sources are removed from the bundle.
import * as http from './httpApi';
import * as local from './localApi';
import * as browser from './browserApi';
import * as desktop from './desktopApi';

const source = import.meta.env.VITE_DATA_SOURCE;
const api =
  source === 'local' ? local : source === 'desktop' ? desktop : source === 'browser' ? browser : http;

export const fetchCategories = api.fetchCategories;
export const fetchTransactions = api.fetchTransactions;
export const createTransaction = api.createTransaction;
export const deleteTransaction = api.deleteTransaction;
