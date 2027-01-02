// Puts the Samp360 film where the browser can fetch it. It lives in packages/brand, because the website shows it too.
import { cpSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const to = fileURLToPath(new URL('../public/film/', import.meta.url));
mkdirSync(to, { recursive: true });
for (const f of ['.webm', '.mp4', '-small.mp4', '-poster.webp']) {
  const name = `samp360-film${f}`;
  cpSync(fileURLToPath(new URL(`../../../packages/brand/film/${name}`, import.meta.url)), to + name);
}
console.log('film: copied');
