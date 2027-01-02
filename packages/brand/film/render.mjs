// Draws the film and its sound into film/samp360-film.webm and .mp4 (1080p), -small.mp4 (phones) and
// -poster.webp.
// node film/render.mjs [second …]  With seconds: only single pictures, into /tmp/film.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { cpus } from 'node:os';
import { chromium } from 'playwright';

const here = new URL('.', import.meta.url);
const FPS = 30;
const tmp = '/tmp/film/';
const TYPES = { ts: 'text/javascript', html: 'text/html', webp: 'image/webp', woff2: 'font/woff2' };
const server = createServer((q, r) => {
  const p = q.url === '/' ? '/film.html' : q.url;
  const file =
    p === '/font/jost.woff2'
      ? '../../../apps/web/src/fonts/jost-latin-wght-normal.woff2'
      : p.startsWith('/src/')
        ? `..${p}`
        : `.${p}`;
  try {
    let body = readFileSync(new URL(file, here));
    const ext = p.split('.').pop();
    if (ext === 'ts') body = stripTypeScriptTypes(body.toString()).replaceAll("'./world.ts'", "'/src/world.ts'");
    r.writeHead(200, { 'content-type': TYPES[ext] }).end(body);
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.draw);
  return page;
};
const snap = async (page, t, path) => {
  await page.evaluate((x) => window.draw(x), t);
  await page.screenshot({ path, type: 'jpeg', quality: 94 });
};
mkdirSync(tmp, { recursive: true });
const only = process.argv.slice(2).map(Number);
if (only.length) {
  const page = await open();
  for (const t of only) await snap(page, t, `${tmp}t${String(t).padStart(5, '0')}.jpg`);
} else {
  const frames = `${tmp}frames/`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames);
  const pages = await Promise.all(cpus().map(open));
  const total = Math.round((await pages[0].evaluate(() => window.LONG)) * FPS);
  let next = 0;
  await Promise.all(
    pages.map(async (page) => {
      while (next < total) {
        const i = next++;
        await snap(page, i / FPS, `${frames}${String(i).padStart(5, '0')}.jpg`);
      }
    }),
  );
  execFileSync('python3', [new URL('sound.py', here).pathname, `${tmp}sound.wav`, String(total / FPS)]);
  const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
  const name = new URL('samp360-film', here).pathname;
  const source = [
    '-framerate',
    String(FPS),
    '-i',
    `${frames}%05d.jpg`,
    '-i',
    `${tmp}sound.wav`,
    '-pix_fmt',
    'yuv420p',
    '-shortest',
  ];
  const h264 = [
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-tune',
    'animation',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
  ];
  // AV1 for most browsers, at half the size; H.264 for the rest; a small one for phones.
  ff(
    ...source,
    '-c:v',
    'libsvtav1',
    '-preset',
    '8',
    '-crf',
    '56',
    '-g',
    '150',
    '-c:a',
    'libopus',
    '-b:a',
    '96k',
    `${name}.webm`,
  );
  ff(...source, ...h264, '-crf', '32', `${name}.mp4`);
  ff(...source, '-vf', 'scale=960:-2', ...h264, '-crf', '31', `${name}-small.mp4`);
  // From the finished film, so the poster is a picture that is really in it.
  ff('-ss', '9.2', '-i', `${name}.mp4`, '-frames:v', '1', '-quality', '86', `${name}-poster.webp`);
  // Twelve silent seconds for the website while nobody has pressed Play.
  ff(
    '-ss',
    '21',
    '-t',
    '12',
    '-i',
    `${name}.mp4`,
    '-an',
    '-vf',
    'scale=960:-2',
    '-c:v',
    'libx264',
    '-crf',
    '30',
    '-preset',
    'slow',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    `${name}-teaser.mp4`,
  );
  writeFileSync(`${tmp}done`, String(total));
}
await browser.close();
server.close();
