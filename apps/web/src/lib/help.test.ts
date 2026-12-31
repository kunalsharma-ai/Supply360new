import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUIDES, searchHelp, TOPICS } from './help';
import { moduleForPath } from './modules';

describe('help', () => {
  it('links only to pages that exist', () => {
    const links = [
      ...GUIDES.map((g) => g.href),
      ...TOPICS.flatMap((t) => t.faqs.flatMap((f) => (f.href ? [f.href] : []))),
    ];
    for (const l of links) {
      const path = l.split('?')[0]!;
      expect(moduleForPath(path), l).toBeTruthy();
      expect(existsSync(new URL(`../app/(app)${path}/page.tsx`, import.meta.url)), l).toBe(true);
    }
  });
  it('has the pictures of its guides', () => {
    for (const g of GUIDES)
      if (g.shot) expect(existsSync(new URL(`../../public/help/${g.shot}.webp`, import.meta.url)), g.shot).toBe(true);
  });
  it('gives every answer its own id', () => {
    const ids = TOPICS.flatMap((t) => t.faqs.map((f) => f.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('finds by any word, the question first', () => {
    expect(searchHelp('forgot password').faqs[0]?.id).toBe('forgot');
    expect(searchHelp('LAUNCH').guides[0]?.id).toBe('launch');
    expect(searchHelp('zzzz')).toEqual({ faqs: [], guides: [] });
    expect(searchHelp('  ')).toEqual({ faqs: [], guides: [] });
    expect(searchHelp('quality flag', true).faqs).toEqual([]);
  });
});
