import { expect, it } from 'vitest';
import { linesPath, sPath } from './logo-shapes.ts';

it('shows the S in front, hides it behind, and is back after a full turn', () => {
  expect(sPath(0)).toMatch(/^M[-\d. L]+Z$/);
  expect(sPath(Math.PI)).toBe('');
  expect(sPath(Math.PI * 2)).toBe(sPath(0));
  // Nothing sticks out of the globe while it turns.
  for (let a = 0; a < 6.3; a += 0.1)
    for (const v of sPath(a).match(/-?\d+\.\d+/g) ?? []) expect(Math.abs(Number(v))).toBeLessThanOrEqual(1);
  expect(linesPath(1)).not.toContain('NaN');
});
