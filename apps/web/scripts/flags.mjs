// Puts the flag pictures of country-flag-icons where the browser can fetch one at a time. As components, all 260 of
// them came along with every page that shows a single flag.
import { cpSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = join(dirname(fileURLToPath(import.meta.resolve('country-flag-icons'))), '3x2');
const to = fileURLToPath(new URL('../public/flags', import.meta.url));
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true, filter: (f) => f === from || f.endsWith('.svg') });
console.log(`flags: ${readdirSync(to).length} pictures`);
