// Makes the picture that a shared link shows (1200x630), one for each page, out of the head of that page.
// Run it against a started website after changing a heading or adding a page: node scripts/social.mjs [address]
import { mkdir, readFile } from 'node:fs/promises';
import { SITE_PAGES } from '@s360/contracts';
import { chromium } from 'playwright';
import sharp from 'sharp';

const at = process.argv[2] ?? 'http://localhost:3100';
const out = new URL('../public/social/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
const css = `
  .top, .crumbs, .row, .by, .lead, .hero-screen, .band:not(.head), .foot { display: none !important }
  .head, .hero { box-sizing: border-box; height: 630px; padding: 150px 0 40px !important; background: var(--deep) !important }
  .wrap { width: 1080px !important } .head-row, .hero-row { height: 440px; grid-template-columns: 660px 380px !important; gap: 40px !important }
  h1 { font-size: 66px !important } .dots { height: 380px !important }
  .logo { position: absolute; z-index: 9; top: 56px; left: 60px; height: 62px !important; width: auto; color: #fff }`;
const todo = SITE_PAGES.filter((p) => p.path !== '/film');
await Promise.all(
  Array.from({ length: 4 }, async () => {
    const page = await context.newPage();
    for (let p = todo.shift(); p; p = todo.shift()) {
      await page.goto(at + p.path);
      await page.addStyleTag({ content: css });
      await page.evaluate(() => {
        document.body.append(document.querySelector('.foot .logo'));
        scrollTo(0, 0);
      });
      await page.waitForTimeout(700);
      const png = await page.screenshot();
      await sharp(png)
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(new URL(`${p.path === '/' ? 'home' : p.path.slice(1).replaceAll('/', '-')}.jpg`, out).pathname);
    }
  }),
);
await browser.close();
await sharp(await readFile(new URL('../../../packages/brand/film/samp360-film-poster.webp', import.meta.url)))
  .resize(1200, 630)
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(new URL('film.jpg', out).pathname);
