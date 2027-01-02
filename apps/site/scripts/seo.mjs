// The SEO check on a running website: node scripts/seo.mjs [address]. Errors end with code 1. CI runs it on every change.
import { checkSite } from '@s360/contracts';

const at = (process.argv[2] ?? 'http://localhost:3100').replace(/\/$/, '');
const r = await checkSite(at, async (path) => {
  const x = await fetch(at + path, { redirect: 'manual' });
  return { status: x.status, body: /html|xml|text/.test(x.headers.get('content-type') ?? '') ? await x.text() : '' };
});
for (const f of r.findings) console.log(`${f.level === 'error' ? 'ERROR  ' : 'warning'} ${f.path}: ${f.text}`);
const bad = r.findings.filter((f) => f.level === 'error').length;
console.log(`${r.pages} pages, ${r.links} links: ${bad} errors, ${r.findings.length - bad} warnings`);
process.exit(bad ? 1 : 0);
