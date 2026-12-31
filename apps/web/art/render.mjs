// Renders every picture of scenes.js to ../public/art. See README.md.
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const sharp = createRequire(import.meta.resolve('next'))('sharp');
const dir = (p) => new URL(p, import.meta.url);
const b = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const p = await b.newPage();
p.on('pageerror', (e) => console.error(e.message));
await p.addScriptTag({ path: dir('./bundle.js').pathname });
await p.waitForFunction('window.ready');
for (const n of process.argv[2]?.split(',') ?? (await p.evaluate('names'))) {
  const d = await p.evaluate((x) => draw(x), n); // eslint-disable-line no-undef
  await sharp(Buffer.from(d.split(',')[1], 'base64'))
    .resize(1000)
    .webp({ quality: 84, alphaQuality: 90 })
    .toFile(dir(`../public/art/${n}.webp`).pathname);
  console.log(n);
}
await b.close();
