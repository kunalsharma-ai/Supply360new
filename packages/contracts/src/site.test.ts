import { describe, expect, it } from 'vitest';
import { checkSite, DEFAULT_SITE, readPage, SITE_PAGES, SiteSettings } from './site.js';

describe('the pages of the website', () => {
  it('gives every page a title, description and focus of its own, in lengths that search results show', () => {
    for (const k of ['path', 'title', 'description', 'focus', 'name'] as const)
      expect(new Set(SITE_PAGES.map((p) => p[k].toLowerCase())).size, k).toBe(SITE_PAGES.length);
    for (const p of SITE_PAGES) {
      expect(p.title.length, p.title).toBeLessThanOrEqual(62);
      expect(p.description.length, p.path).toBeGreaterThanOrEqual(90);
      expect(p.description.length, p.path).toBeLessThanOrEqual(160);
      expect(p.path, p.path).toMatch(/^\/[a-z0-9/-]*$/);
    }
  });
});

describe('what an admin may change', () => {
  const ok = (s: object) => SiteSettings.safeParse({ ...DEFAULT_SITE, ...s }).success;
  it('takes changes for pages that exist, and redirects that lead somewhere', () => {
    expect(ok({ pages: { '/faq': { title: 'Ask us', robots: 'noindex' } } })).toBe(true);
    expect(ok({ pages: { '/nope': { title: 'x' } } })).toBe(false);
    expect(ok({ redirects: [{ from: '/old', to: '/faq' }] })).toBe(true);
    expect(ok({ redirects: [{ from: '/faq', to: '/' }] })).toBe(false);
    expect(
      ok({
        redirects: [
          { from: '/a', to: '/b' },
          { from: '/b', to: '/faq' },
        ],
      }),
    ).toBe(false);
    expect(ok({ redirects: [{ from: '/a', to: 'javascript:alert(1)' }] })).toBe(false);
  });
  it('takes the code of a verification, not a whole tag', () => {
    expect(ok({ tracking: { google: '<meta name="google-site-verification" content="x">' } })).toBe(false);
    expect(ok({ tracking: { ga4: 'G-AB12CD34EF', gtm: 'GTM-AB12CD3' } })).toBe(true);
    expect(ok({ tracking: { ga4: "G-1');alert(1" } })).toBe(false);
  });
});

const html = (title: string, more = '', links = '') =>
  `<html lang="en"><head><title>${title}</title><meta name="description" content="${title} ${'d'.repeat(90)}"><link rel="canonical" href="https://x.example${title}">${['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card'].map((k) => `<meta property="${k}" content="x">`).join('')}</head><body><h1>x</h1><p>${'word '.repeat(220)}</p>${more}${links}</body></html>`;
describe('the SEO check', () => {
  it('finds what is wrong with a page', () => {
    const bad = readPage('/x', '<html><body><h1>a</h1><h1>b</h1><h4>c</h4><img src="a.png"></body></html>');
    const all = bad.findings.map((f) => f.text).join('\n');
    for (const t of [
      'no title',
      'no description',
      'canonical',
      '2 main headings',
      'H1 to H4',
      '1 pictures',
      'language',
    ])
      expect(all).toContain(t);
    expect(readPage('/a', html('/a')).findings).toEqual([]);
  });
  it('follows links, and finds dead ones, twins and lonely pages', async () => {
    const pages: Record<string, string> = {
      '/robots.txt': 'User-agent: *\nAllow: /\nSitemap: https://x.example/sitemap.xml',
      '/sitemap.xml': '<loc>https://x.example/</loc><loc>https://x.example/a</loc><loc>https://x.example/b</loc>',
      '/': html('/', '', '<a href="/a">a</a><a href="/gone">g</a>'),
      '/a': html('/a'),
      '/b': html('/a'),
    };
    const r = await checkSite('https://x.example', async (p) => ({
      status: pages[p] ? 200 : 404,
      body: pages[p] ?? '',
    }));
    expect(r.pages).toBe(3);
    const all = r.findings.map((f) => `${f.path} ${f.text}`);
    expect(all).toContain('/ Its link to /gone leads nowhere (404)');
    expect(all.some((t) => /Same title as/.test(t))).toBe(true);
    expect(all).toContain('/b No other page links to it');
  });
});
