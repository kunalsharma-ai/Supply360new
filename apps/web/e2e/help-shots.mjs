// Takes the pictures of the Help guides from a running demo workspace: node e2e/help-shots.mjs (see README).
import { chromium } from 'playwright';
import { Secret, TOTP } from 'otpauth';
import { mkdirSync, writeFileSync } from 'node:fs';

const B = process.env.BASE_URL ?? 'http://localhost:3000';
const out = new URL('../public/help/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const c = await b.newContext({ viewport: { width: 1200, height: 750 }, reducedMotion: 'reduce' });
const p = await c.newPage();
const blank = await b.newPage();
await p.goto(`${B}/login`);
await p.fill('#tenant', 'demo');
await p.fill('#email', process.env.E2E_EMAIL ?? 'super_admin@demo.example.invalid');
await p.fill('#password', process.env.S360_DEMO_PASSWORD);
await p.click('button[type=submit]');
await p.waitForSelector('#code');
const secret = process.env.E2E_TOTP ?? (await p.locator('code.font-mono').first().textContent()).trim();
await p.fill('#code', new TOTP({ secret: Secret.fromBase32(secret), period: 30, digits: 6 }).generate());
await p.click('button[type=submit]');
await p.waitForURL((u) => !u.pathname.includes('login'));
// The greeting shows once a day.
const greeting = p.getByRole('button', { name: 'Go to my work' });
await greeting.click({ timeout: 4000 }).catch(() => undefined);
const id = await p.evaluate(
  async (q) => (await (await fetch(`/api/v1/projects?q=${q}`)).json()).items[0].id,
  process.env.HELP_PROJECT ?? 'PRX10001',
);
const pages = {
  home: '/dashboard',
  project: `/projects/${id}`,
  finder: '/audience/finder',
  settings: '/settings',
  users: '/users',
};
for (const [name, path] of Object.entries(pages)) {
  await p.goto(B + path);
  await p.waitForTimeout(1500);
  const png = (await p.screenshot()).toString('base64');
  const webp = await blank.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.8).split(',')[1];
  }, png);
  writeFileSync(`${out}${name}.webp`, Buffer.from(webp, 'base64'));
}
await b.close();
