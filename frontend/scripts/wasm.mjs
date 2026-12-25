// The browser (dev/test) version of the SQLite plugin needs sql-wasm.wasm served at /assets/.
// `copy` puts it there. `clean` removes it so the Android build does not ship it.
import { copyFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const target = 'public/assets/sql-wasm.wasm';
if (process.argv[2] === 'copy') {
  mkdirSync('public/assets', { recursive: true });
  copyFileSync('node_modules/sql.js/dist/sql-wasm.wasm', target);
} else if (process.argv[2] === 'clean') {
  if (existsSync(target)) rmSync(target);
}
