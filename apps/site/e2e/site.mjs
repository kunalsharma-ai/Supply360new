// The website in a real browser: every page on a phone, a tablet and a computer. SITE=http://localhost:3100 pnpm e2e
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { SITE_PAGES } from '@s360/contracts';
import { chromium } from 'playwright';

const at = process.env.SITE ?? 'http://localhost:3100';
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
let bad = 0;
const check = (ok, text, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}${ok || !more ? '' : `\n      ${more}`}`);
};

/** Nothing sticks out sideways, and no text lies on other text, a button or a picture that is not its own. */
const fits = () => {
  const out = [];
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) out.push(`page is ${document.documentElement.scrollWidth} wide`);
  const shown = (e) =>
    e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !e.closest('.sr, .skip, .trap, [inert], .top, [aria-hidden=true]');
  const boxes = [];
  for (const e of document.querySelectorAll(
    'main h1, main h2, main h3, main p, main dt, main dd, main li, main label, main a.btn, main button, main figure, main canvas, main small, main summary, main th, main td',
  )) {
    if (!shown(e)) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (!e.closest('.tabs, .table, .stack') && (r.left < -1 || r.right > W + 1))
      out.push(`sticks out: ${e.tagName} ${e.textContent.trim().slice(0, 40)}`);
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline' && !e.closest('.table'))
      out.push(`cut off: ${e.tagName} ${e.textContent.trim().slice(0, 40)}`);
    boxes.push([e, r]);
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [[a, p], [b, q]] = [boxes[i], boxes[j]];
      if (a.contains(b) || b.contains(a) || (a.closest('.tabs') && b.closest('.tabs'))) continue;
      if (
        Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 &&
        Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3
      )
        out.push(
          `overlap: ${a.tagName} "${a.textContent.trim().slice(0, 30)}" and ${b.tagName} "${b.textContent.trim().slice(0, 30)}"`,
        );
    }
  return out.slice(0, 6);
};

const sizes = [
  [360, 740],
  [820, 1100],
  [1024, 768],
  [1260, 800],
  [1440, 900],
];
await Promise.all(
  sizes.map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    const wrong = [];
    for (const { path } of SITE_PAGES) {
      await page.goto(at + path);
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      await page.waitForTimeout(250);
      for (const t of await page.evaluate(fits)) wrong.push(`${path}: ${t}`);
      if (width === 360 || width === 1440) {
        await page.evaluate(axe);
        const r = await page.evaluate(() =>
          window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }),
        );
        for (const v of r.violations)
          wrong.push(
            `${path}: ${v.id}: ${v.nodes
              .slice(0, 2)
              .map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? ''))
              .join(' | ')}`,
          );
      }
    }
    check(
      !wrong.length,
      `${SITE_PAGES.length} pages at ${width}: nothing overlaps or sticks out, accessible`,
      wrong.slice(0, 20).join('\n      '),
    );
    check(!errors.length, `no errors in the browser at ${width}`, [...new Set(errors)].slice(0, 8).join('\n      '));
    await page.close();
  }),
);

const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
await page.goto(at);
await page.waitForSelector('.stack > .on');
await page.getByRole('tab', { name: 'Who can answer' }).click();
check(
  await page.locator('#hp-find-people').evaluate((e) => e.classList.contains('on') && !e.inert),
  'hero screens change',
);
await page.waitForTimeout(800);
await page.locator('#hp-find-people a').click();
check(await page.locator('dialog.over-zoom img').isVisible(), 'a screen opens large');
await page.keyboard.press('Escape');
await page
  .locator('dialog')
  .waitFor({ state: 'detached', timeout: 3000 })
  .then(
    () => check(true, 'and closes with Escape'),
    () => check(false, 'and closes with Escape'),
  );
await page.locator('[data-play]').click();
await page
  .waitForFunction(() => document.querySelector('dialog video')?.currentTime > 0.3, null, { timeout: 15000 })
  .then(
    () => check(true, 'the film plays'),
    () => check(false, 'the film plays'),
  );
await page.getByRole('button', { name: 'Close' }).click();
await page.locator('#c-ir').fill('10');
check(
  (await page.locator('[data-out=invite]').textContent()) === '22,648',
  'the calculator counts',
  await page.locator('[data-out=invite]').textContent(),
);
await page.goto(at + '/demo');
await page.getByRole('button', { name: 'Next' }).click();
check(await page.getByRole('heading', { name: 'One line says it all' }).isVisible(), 'the demo goes on');
await page.goto(at + '/faq');
await page.getByLabel('Find a question').fill('password');
check(
  (await page.locator('[data-list] details:visible').count()) >= 1 &&
    !(await page.getByText('Can I build a questionnaire with it?').isVisible()),
  'questions are found',
);
await page.goto(at + '/contact');
await page.getByRole('button', { name: 'Send message' }).click();
check(await page.getByText('Enter your name').isVisible(), 'the form says what is missing');
if (process.env.WITH_API) {
  await page.getByLabel('Your name').fill('Demo Visitor');
  await page.getByLabel('Work e-mail').fill('visitor@example.invalid');
  await page.getByLabel('Your message').fill('300 parents in India, please.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page
    .locator('[data-say].good')
    .waitFor({ timeout: 8000 })
    .then(
      () => check(true, 'an enquiry arrives'),
      async () => check(false, 'an enquiry arrives', await page.locator('[data-say]').textContent()),
    );
}
const lost = await page.goto(at + '/platform/no-such-page');
check(
  lost.status() === 404 && (await page.getByRole('link', { name: 'Features' }).isVisible()),
  'a wrong address answers 404 and helps on',
);

const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
await phone.goto(at);
await phone.locator('.top-menu summary').click();
await phone.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Security' }).click();
await phone.waitForURL('**/data-security');
check(true, 'the menu works on a phone');
const calm = await browser.newPage({ reducedMotion: 'reduce' });
await calm.goto(at);
await calm.waitForTimeout(800);
check(
  (await calm.evaluate(() => document.getAnimations().length)) === 0 && !(await calm.locator('.auto').count()),
  'nothing moves for people who asked for less motion',
);
const bare = await browser.newContext({ javaScriptEnabled: false });
const plain = await bare.newPage();
await plain.goto(at);
check(
  await plain.getByRole('heading', { name: 'What is Samp360 DIY?', level: 2 }).isVisible(),
  'pages can be read without JavaScript',
);
await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
