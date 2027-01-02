import { existsSync, readdirSync } from 'node:fs';
import { isSitePath, SITE_PAGES } from '@s360/contracts';
import { expect, it } from 'vitest';

const repo = new URL('../../../../', import.meta.url);

/** Every page of the app, with an id where a page has one. */
function appPages(dir = new URL('apps/web/src/app/', repo), path = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (!d.isDirectory() || d.name.startsWith('[...')) return [];
    const here = d.name.startsWith('(') ? path : `${path}/${d.name.replace(/^\[.*\]$/, '1')}`;
    const at = new URL(`${d.name}/`, dir);
    return [...(existsSync(new URL('page.tsx', at)) ? [here] : []), ...appPages(at, here)];
  });
}

it('leads every page of the website to the website, and every page of the app to the app', () => {
  expect(SITE_PAGES.map((p) => p.path).filter((p) => !isSitePath(p))).toEqual([]);
  const app = appPages();
  expect(app).toContain('/projects/1');
  expect(app).toContain('/security');
  expect(app).toContain('/dashboard');
  const files = ['/_next/static/x.js', '/flags/in.svg', '/icons/192.png', '/help/home.webp', '/icon.svg'];
  expect([...app, ...files, '/api/v1/i/demo/x', '/api/v1/r/x'].filter(isSitePath)).toEqual([]);
});
