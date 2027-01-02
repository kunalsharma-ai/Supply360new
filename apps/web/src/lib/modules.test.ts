import { describe, expect, it } from 'vitest';
import { MENU, MODULES, PAGE_TABS } from './modules.js';

describe('module registry', () => {
  it('lists all 35 spec modules once, plus 36 (sample requests), 37 (survey questions) 38 (help), 39 (greetings), 40 (website), 41 (prices) and 42 (your account); 8 (audience filter) is part of 7 (audience finder)', () => {
    expect(MODULES.map((m) => m.n).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 42 }, (_, i) => i + 1).filter((n) => n !== 8),
    );
    expect(new Set(MODULES.map((m) => m.href)).size).toBe(41);
  });
  it('keeps the menu to seven entries, and every other module is reached from one of them or the top bar', () => {
    expect(MENU).toHaveLength(7);
    expect(MODULES.filter((m) => !m.under)).toHaveLength(7);
    expect(MENU.filter((m) => m.under)).toEqual([]);
    const menu = new Set<string>([...MENU.map((m) => m.key), 'topbar']);
    expect(MODULES.filter((m) => m.under && !menu.has(m.under))).toEqual([]);
  });
  it('has a module behind every page tab', () => {
    const hrefs = new Set(MODULES.map((m) => m.href));
    expect(PAGE_TABS.flatMap((g) => g.tabs).filter((t) => !hrefs.has(t.href))).toEqual([]);
  });
});
