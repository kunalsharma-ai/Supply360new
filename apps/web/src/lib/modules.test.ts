import { describe, expect, it } from 'vitest';
import { MODULES } from './modules.js';

describe('module registry', () => {
  it('lists all 35 spec modules once, plus 36 (sample requests) and 37 (survey questions); 8 (audience filter) is part of 7 (audience finder)', () => {
    expect(MODULES.map((m) => m.n).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 37 }, (_, i) => i + 1).filter((n) => n !== 8),
    );
    expect(new Set(MODULES.map((m) => m.href)).size).toBe(36);
  });
});
