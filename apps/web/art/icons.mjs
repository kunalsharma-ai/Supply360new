/** Draws src/app/icon.svg and the PNG icons from the shapes of the logo. Run it after a change: node art/icons.mjs */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { BALL, linesPath, sPath } from '../src/components/shell/logo-shapes.ts';

const web = new URL('..', import.meta.url).pathname;
/** The globe on the white tile of the Samp family. `corner` rounds the tile, `r` is the size of the globe. */
const icon = (corner, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" /><stop offset="1" stop-color="#eef0ff" /></linearGradient>
    <linearGradient id="b" gradientUnits="userSpaceOnUse" x1="-.8" y1="-.8" x2=".8" y2=".8">${BALL.map((c, i) => `<stop offset="${(i / 3).toFixed(2)}" stop-color="${c}" />`).join('')}</linearGradient>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".3" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
    <clipPath id="c"><circle r="1" /></clipPath>
  </defs>
  <rect width="64" height="64"${corner ? ` rx="${corner}"` : ''} fill="url(#t)" />
  <g transform="translate(32 32) scale(${r})">
    <circle r="1" fill="url(#b)" />
    <g clip-path="url(#c)">
      <path d="${linesPath(0)}" fill="none" stroke="#fff" stroke-opacity=".33" stroke-width=".04" />
      <path d="${sPath(0)}" fill="#fff" />
      <ellipse cx="-.12" cy="-.66" rx=".85" ry=".45" transform="rotate(-14 -.12 -.66)" fill="url(#s)" />
    </g>
  </g>
</svg>
`;
writeFileSync(`${web}src/app/icon.svg`, icon(17, 26));
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
for (const [file, source, size] of [
  ['public/icons/192.png', icon(17, 26), 192],
  ['public/icons/512.png', icon(17, 26), 512],
  // Phones cut their own corners, so these fill the square; a maskable one also keeps the globe further in.
  ['public/icons/maskable.png', icon(0, 21), 512],
  ['src/app/apple-icon.png', icon(0, 25), 180],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${source}`);
  await page.screenshot({ path: web + file, omitBackground: true });
  await page.close();
}
await browser.close();
