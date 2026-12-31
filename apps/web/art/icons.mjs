/** Makes the PNG icons from src/app/icon.svg. Run it after a change to the logo: node art/icons.mjs */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const web = new URL('..', import.meta.url).pathname;
const svg = readFileSync(`${web}src/app/icon.svg`, 'utf8');
// Phones cut their own corners, so those icons fill the square; a maskable one also keeps the drawing further in.
const square = svg.replace('rx="15"', '');
const inner = square.replace('scale(.88)', 'scale(.7)');
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
for (const [file, source, size] of [
  ['public/icons/192.png', svg, 192],
  ['public/icons/512.png', svg, 512],
  ['public/icons/maskable.png', inner, 512],
  ['src/app/apple-icon.png', square, 180],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${source}`);
  await page.screenshot({ path: web + file, omitBackground: true });
  await page.close();
}
await browser.close();
